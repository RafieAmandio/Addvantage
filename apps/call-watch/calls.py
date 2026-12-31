#!/usr/bin/env python3
"""Call watch: Anthony's Telegram calls -> card -> stop and target alerts. PRIVATE TEST.

Reads the TradeVantage channel (the bot is an admin there) and never posts to it. Everything goes by DM to the testers.
  1. a channel post (or a message forwarded / typed to the bot by a tester) goes to Claude with its chart, which reads the call
  2. the call is watched right away and testers get a card. A misread is fixed by replying to it, Undo, or Stop watching
  3. calls are followed on Bybit 1-minute candles: fill, wick warning, soft stop (candle CLOSE), hard stop, targets
Crypto and gold only. Testers: the admin, plus anyone who sends /start and is allowed by the admin.

Claude reads when ANTHROPIC_API_KEY is set, the Codex CLI otherwise.
Env: TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID, TELEGRAM_CHANNEL_ID, CODEX_HOME, CODEX_MODEL, DATA_DIR.
Runs on the class-recap image (Codex CLI + requests). See docker-compose.yml. Check: python3 test_calls.py
"""
import base64, datetime as dt, html, json, math, os, re, subprocess, tempfile, time, traceback
from zoneinfo import ZoneInfo

import requests

E = os.environ.get
DATA = E("DATA_DIR", "/data")
STATE = os.path.join(DATA, "calls.json")
WIB = ZoneInfo("Asia/Jakarta")
MIN = 60_000
TF = {"15m": 15 * MIN, "30m": 30 * MIN, "1H": 60 * MIN, "2H": 120 * MIN, "4H": 240 * MIN,
      "12H": 720 * MIN, "1D": 1440 * MIN, "1W": 7 * 1440 * MIN}
ALIAS = {"PUMP": "PUMPFUN"}  # Bybit's name differs from the ticker he writes
GOLD = {"XAU", "XAUUSD", "GOLD", "XAUUSDT"}
GOLD_NOTE = "Bybit gold price. OANDA can differ by several dollars."


def log(*a):
    print(dt.datetime.now(WIB).strftime("%Y-%m-%d %H:%M:%S"), *a, flush=True)


# ---------- state ----------
def load_state():
    try:
        return json.load(open(STATE))
    except FileNotFoundError:
        return {"offset": 0, "next": 1, "testers": {}, "posts": [], "calls": {}, "cards": {}}


def save_state(s):
    tmp = STATE + ".tmp"
    with open(tmp, "w") as f:
        json.dump(s, f, indent=1)
    os.replace(tmp, STATE)


# ---------- telegram ----------
def tg(method, **data):
    r = requests.post(f"https://api.telegram.org/bot{E('TELEGRAM_BOT_TOKEN')}/{method}", json=data, timeout=60)
    if not r.ok:
        raise RuntimeError(f"telegram {method}: {r.status_code} {r.text[:200]}")
    return r.json()["result"]


def testers(s):
    return [int(E("TELEGRAM_ADMIN_CHAT_ID")), *map(int, s["testers"])]


def tell(s, text, buttons=None, ref=None):
    """DM every tester (Telegram HTML). `ref` ("call:3") lets a reply find its call, and hangs every update under the call's first card."""
    card = s["calls"].get(ref.partition(":")[2], {}).setdefault("card", {}) if ref else {}
    for chat in testers(s):
        extra = {"reply_markup": {"inline_keyboard": [buttons]}} if buttons else {}
        if str(chat) in card:
            extra["reply_parameters"] = {"message_id": card[str(chat)], "allow_sending_without_reply": True}
        try:
            try:
                m = tg("sendMessage", chat_id=chat, text=text, parse_mode="HTML", **extra)
            except RuntimeError as e:
                if "parse" not in str(e) and "too long" not in str(e):
                    raise
                m = tg("sendMessage", chat_id=chat, text=html.unescape(re.sub("<[^>]+>", "", text))[:4000], **extra)  # an ugly alert beats a lost one
            if ref:
                s["cards"][f"{chat}:{m['message_id']}"] = ref
                card.setdefault(str(chat), m["message_id"])
        except Exception as e:  # one blocked chat must not hide an alert from the other
            log("send failed", chat, e)


# ---------- prices ----------
def bybit(path, **params):
    for wait in (2, 5, None):
        r = requests.get(f"https://api.bybit.com/v5/market/{path}", params=params, timeout=20)
        r.raise_for_status()
        j = r.json()
        if not j["retCode"]:
            return j["result"]["list"]
        if j["retCode"] != 10006 or wait is None:  # 10006 = rate limit, shared with the other apps on this server
            raise RuntimeError(f"bybit {path} {params}: {j['retMsg']}")
        time.sleep(wait)


def market(symbol):
    """'ZEC' -> ('ZECUSDT', last price), or None when Bybit has no USDT perp for it."""
    s = symbol.upper().replace("/", "").replace("$", "")
    s = "XAU" if s in GOLD else s.removesuffix(".P").removesuffix("USDT").removesuffix("USD")
    s = ALIAS.get(s, s)
    for name in (s + "USDT", "1000" + s + "USDT") if s else ():
        try:
            rows = bybit("tickers", category="linear", symbol=name)
        except RuntimeError as e:
            if "symbol invalid" in str(e):
                continue
            raise  # a rate limit is not "no such coin": let the post be read again
        if rows:
            return name, float(rows[0]["lastPrice"])
    return None


def bars(symbol, start, now):
    """Finished 1-minute candles from `start`, oldest first: (open time ms, high, low, close)."""
    out = []
    while start + MIN <= now:
        end = min(start + 999 * MIN, now)
        rows = bybit("kline", category="linear", symbol=symbol, interval="1", start=start, end=end, limit=1000)
        out += [(int(r[0]), float(r[2]), float(r[3]), float(r[4])) for r in reversed(rows) if int(r[0]) + MIN <= now]
        start = end + MIN - end % MIN
    return out


# ---------- watching ----------
def closes_candle(end, tf):
    # Weeks close Monday 00:00 UTC; the epoch was a Thursday, so shift by four days.
    return (end - (4 * 1440 * MIN if tf == "1W" else 0)) % TF[tf] == 0


def step(c, bar):
    """Move one call through one finished 1-minute candle. Changes c, returns alerts [(kind, price, time ms)]."""
    t, high, low, close = bar
    end, long, out = t + MIN, c["side"] == "long", []
    c["cursor"] = end
    past = lambda price, level: price < level if long else price > level      # against the trade
    worst, best = (low, high) if long else (high, low)
    soft, tf = c["soft_level"], c["soft_tf"]

    just_filled = False
    if c["status"] == "open" and c.get("fill") is None:
        c["fill"] = close  # market entry: the price in the minute he posted
    if c["status"] == "waiting" and (low <= c["entry_high"] if long else high >= c["entry_low"]):
        c["status"], just_filled = "open", True
        c["fill"] = c["entry_high"] if long else c["entry_low"]
        out.append(("filled", c["entry_high"] if long else c["entry_low"], end))

    # Same minute touches stop and target: the stop counts first.
    if c["hard"] is not None and c["status"] == "open" and (worst == c["hard"] or past(worst, c["hard"])):
        c["status"] = "done"
        return out + [("hard", c["hard"], end)]

    if soft is not None:
        if closes_candle(end, tf):
            c["count"] = c["count"] + 1 if past(close, soft) else 0
            c["warned"] = False
            if c["count"] >= c["soft_closes"]:
                was_open, c["status"] = c["status"] == "open", "done"
                return out + [("soft" if was_open else "void", close, end)]
            if c["count"]:
                out.append(("count", close, end))
        elif not c["warned"] and past(worst, soft):
            c["warned"] = True
            out.append(("wick", worst, end))

    # The fill minute can't prove the target came after the fill, so it doesn't count.
    if c["status"] == "open" and not just_filled:
        for x in [x for x in c["targets"] if (best >= x if long else best <= x)]:
            c["targets"].remove(x)
            out.append(("target", x, end))
    return out


def num(x):
    if x is None:
        return "none"
    s = f"{x:,.8f}".rstrip("0").rstrip(".")
    return s


def name(c):
    coin = c["symbol"].removesuffix("USDT").removeprefix("1000")
    return {v: k for k, v in ALIAS.items()}.get(coin, coin) + " " + c["side"]


def quote(text):
    return f"<blockquote>{html.escape(text[:500])}</blockquote>" if text else ""


def soft_text(c):
    n = f"{c['soft_closes']} {c['soft_tf']} closes" if c["soft_closes"] > 1 else f"{c['soft_tf']} close"
    return f"{n} {'below' if c['side'] == 'long' else 'above'} {num(c['soft_level'])}"


def stop_text(c):
    soft = soft_text(c) if c["soft_level"] is not None else None
    hard = f"{num(c['hard'])} hard" if c["hard"] is not None else None
    return " or ".join(x for x in (soft, hard) if x) or "none given"


def card_lines(c, old=None):
    """Entry, stop and target rows. With `old`, a changed row shows what it was."""
    def entry(c):
        lo, hi = c["entry_low"], c["entry_high"]
        return "market" if lo is None else num(lo) if lo == hi else f"{num(lo)} to {num(hi)}"
    rows = [("Entry", entry), ("Stop", stop_text), ("Target", lambda c: ", ".join(map(num, c["targets"])))]
    out = []
    for label, f in rows:
        was = f(old) if old else f(c)
        if f(c) or was:
            out.append(f"{label}: " + (f"<s>{was}</s> " if was and was != f(c) else "") + f"<b>{f(c) or 'none'}</b>")
    if c["hard"] is None and c["soft_level"] is not None:
        out.append("<i>No hard stop, size smaller</i>")
    return out + ([f"<i>{GOLD_NOTE}</i>"] if c["symbol"] == "XAUUSDT" else [])


def alert_text(c, kind, price, when):
    side, n = "below" if c["side"] == "long" else "above", name(c)
    clock = lambda ms: f"{dt.datetime.fromtimestamp(ms / 1000, WIB):%H:%M}"
    result = ""
    if c.get("fill"):
        pct = (price / c["fill"] - 1) * (100 if c["side"] == "long" else -100)
        result = f"\n<b>{pct:+.2f}%</b> from {num(c['fill'])}, before leverage"
    level = num(c["soft_level"])
    if kind == "wick":
        off = 4 * 1440 * MIN if c["soft_tf"] == "1W" else 0
        closes = when + TF[c["soft_tf"]] - (when - off) % TF[c["soft_tf"]]
        far = "" if closes - when < 1440 * MIN else f"{dt.datetime.fromtimestamp(closes / 1000, WIB):%d %b} "
        return f"⚠️ <b>{n} near its stop</b>\nHit {num(price)}, {side} {level}\nStill in. {c['soft_tf']} candle closes {far}{clock(closes)}"
    return {
        "filled": f"▶️ <b>{n} filled</b> at {num(price)}\nStop: <b>{stop_text(c)}</b>",
        "count": f"⚠️ <b>{n}, {c['count']} of {c['soft_closes']} closes</b>\n{c['soft_tf']} closed at {num(price)}, {side} {level}\nStill in",
        "soft": f"🛑 <b>{n} stopped</b>\n{c['soft_tf']} closed at {num(price)}, {side} {level}{result}",
        "void": f"✖️ <b>{n} cancelled</b>\nNever filled. {c['soft_tf']} closed at {num(price)}, {side} {level}",
        "hard": f"🛑 <b>{n} stopped</b>\nHard stop {num(price)} hit{result}",
        "target": f"🎯 <b>{n} hit {num(price)}</b>{result}\nStop still on: {stop_text(c)}",
    }[kind] + f"\n<i>{dt.datetime.fromtimestamp(when / 1000, WIB):%d %b %H:%M}</i>"


def tick(s):
    now = int(time.time() * 1000)
    for c in list(s["calls"].values()):
        if c["status"] == "done" or c["cursor"] + MIN > now:
            continue
        for bar in bars(c["symbol"], c["cursor"], now):
            for kind, price, when in step(c, bar):
                log("event", c["id"], c["symbol"], kind, price)
                tell(s, alert_text(c, kind, price, when), ref=f"call:{c['id']}")
            if c["status"] == "done":
                break
        save_state(s)


# ---------- reading posts ----------
NUM = {"type": ["number", "null"]}
FIELDS = {
    "action": {"type": "string", "enum": ["new", "update", "close", "comment"]},
    "call_id": {"type": ["integer", "null"]},
    "symbol": {"type": "string"},
    "kind": {"type": "string", "enum": ["crypto", "gold", "other"]},
    "side": {"type": "string", "enum": ["long", "short"]},
    "entry_low": NUM, "entry_high": NUM,
    "soft_tf": {"type": ["string", "null"], "enum": [*TF, None]},
    "soft_level": NUM, "soft_closes": {"type": "integer"},
    "hard": NUM,
    "targets": {"type": "array", "items": {"type": "number"}},
    "chart": {"type": ["string", "null"]},
    "unsure": {"type": ["string", "null"]},
}
SCHEMA = {"type": "object", "additionalProperties": False, "required": ["items"], "properties": {"items": {
    "type": "array", "items": {"type": "object", "additionalProperties": False, "required": list(FIELDS), "properties": FIELDS}}}}

PROMPT = """You turn a trader's Telegram posts (English mixed with Indonesian) into structured trade calls. Do not run commands. Answer with the JSON only.

Return one item per trade the LAST message opens, changes, closes or comments on. Return {"items": []} for everything else: opinions, news, lessons,
questions, conditional ideas ("if it closes above X I might"), jokes, results of trades that are not in OPEN CALLS.

action: "new" = he is taking, placing or bidding a trade. "update" = he moves a stop or target of an open call. "close" = he is fully out of an open call.
"comment" = he says something about the coin or trade of an open call that someone holding it would want to know (doubt, "looks bad", thinking of getting out,
more confident) without clearly changing or closing it. When unsure between close and comment, use comment. Not for posts about another coin or general lessons.
For update, close and comment set call_id from OPEN CALLS. A message often leaves the coin out: use the recent messages, the chart pictures and OPEN CALLS to find it.
He often splits one call over several posts: coin and entry, then the stop, then the target. If the last message adds to a call he posted
minutes ago, it is an update of that call, never a new one. Repeating an open call without changing it is no item.
Your answer goes live without a human check, so return an item only when he clearly takes, changes or closes a trade, or comments on an open call.
For update return the full levels as they are AFTER the change, copying what did not change. A partial take profit alone is not a close.
symbol: plain ticker, e.g. BTC, ZEC, XAU, EURUSD, SPX, or "" if you cannot tell. kind: crypto, gold, or other (forex, indices like SPX and NQ, stocks, oil). side: a bid or limit buy is long. "reshort" is a new short.
entry_low/entry_high: the entry range, equal for one price, null for a market entry or no stated price.
Stops: a soft stop triggers only when a candle CLOSES past a level: "SL 4H < 92", "SL 1H close below 59", "stop when 4H above 840".
Put it in soft_tf + soft_level, and soft_closes = how many candles in a row (normally 1; "2x 4H candle below 67" is 2).
"hourly" is 1H, "daily" 1D, "weekly" 1W. A stop with only a price ("SL 69.4", "hard stop 76200", "fix stop") goes in hard. A call can have both. "SL BE" is hard at the entry.
Numbers: write full prices. He shortens them: BTC "84.8" or "77K" is 84800 or 77000. Typos like "0..46" exist.

Charts: always read the attached pictures, they carry what the words leave out. Take the coin and timeframe from the header or footer, and prices from
labels first (boxed prices on the axis, the exchange's entry and stop lines), then by placing a line between axis numbers. "below red", "above blue" or
"this level" is the line of that color on the chart. A long/short position box has its entry in the middle, the stop at the end of the red part and the
target at the end of the green part. A level placed by eye goes in, with "about" and the reason in unsure. Never invent a level that is in neither the
words nor the chart. A picture alone can open, change or close a trade only when it shows his own position or order. A plain price chart does not.
An exchange profit card shows his real position: coin, side and entry price. "Exit Price" on it means that trade is closed; "Current" or "Last Price" means it is still open.
When a chart of one coin comes right before or with some words, the words are about that coin.
chart: when a picture matters to the item, one short plain sentence on what it shows for this trade, else null.
unsure: one short plain sentence on what a human must check (unreadable level, coin guessed from context), else null.

OPEN CALLS:
{open}

RECENT MESSAGES (oldest first, the last one is the one to read):
{posts}
"""


def ask(prompt, images):
    return (ask_claude if E("ANTHROPIC_API_KEY") else ask_codex)(prompt, images)


def ask_claude(prompt, images):
    import anthropic

    content = []
    for n, path in enumerate(images, 1):
        with open(path, "rb") as f:
            data = base64.standard_b64encode(f.read()).decode()
        content += [{"type": "text", "text": f"Picture {n}:"}, {"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": data}}]
    r = anthropic.Anthropic(timeout=120).beta.messages.create(
        model=E("CLAUDE_MODEL") or "claude-opus-5-6", max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"], fallbacks="default",
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
        messages=[{"role": "user", "content": [*content, {"type": "text", "text": prompt}]}])
    log("claude", r.model, "in", r.usage.input_tokens, "out", r.usage.output_tokens)
    if r.stop_reason != "end_turn":
        raise RuntimeError(f"claude stopped: {r.stop_reason}")
    return json.loads(next(b.text for b in reversed(r.content) if b.type == "text"))["items"]


def ask_codex(prompt, images):
    with tempfile.TemporaryDirectory() as d:
        schema, out = os.path.join(d, "schema.json"), os.path.join(d, "out.json")
        with open(schema, "w") as f:
            json.dump(SCHEMA, f)
        # Only what Codex needs: the bot token stays out of its environment.
        env = {k: v for k, v in os.environ.items() if k in ("PATH", "HOME", "CODEX_HOME")}
        r = subprocess.run(["codex", "exec", "-s", "read-only", "--skip-git-repo-check", "--ephemeral", "-c", "model_reasoning_effort=low", "-C", d, "--output-schema", schema, "-o", out,
                            *(["-m", E("CODEX_MODEL")] if E("CODEX_MODEL") else []), "-", *[a for i in images for a in ("-i", i)]],
                           input=prompt, text=True, capture_output=True, timeout=240, env=env)
        if r.returncode or not os.path.exists(out):
            raise RuntimeError(f"codex failed: {r.stderr[-300:]}")
        return json.load(open(out))["items"]


def rescale(x, price):
    """He writes BTC 84.8 for 84,800. If a level is 5x or more off the market, move the decimal point to the nearest fit."""
    if not x or x <= 0 or 0.2 < x / price < 5:
        return x
    return float(f"{x * 10 ** round(math.log10(price / x)):.10g}")


def clean(item, mk, posted):
    symbol, price = mk
    fix = lambda x: rescale(x, price)
    c = {**item, "symbol": symbol, "posted": posted, "price": price}
    for k in ("entry_low", "entry_high", "soft_level", "hard"):
        c[k] = fix(c[k])
    c["targets"] = [fix(x) for x in c["targets"]]
    lo, hi = c["entry_low"], c["entry_high"]
    if lo is None or hi is None:
        lo = hi = lo if lo is not None else hi
    c["entry_low"], c["entry_high"] = (lo, hi) if lo is None else (min(lo, hi), max(lo, hi))
    if c["soft_level"] is None or c["soft_tf"] is None:
        if c["soft_level"] is not None:
            c["unsure"] = f"Stop {num(c['soft_level'])} has no timeframe. " + (c["unsure"] or "")
        elif c["soft_tf"]:
            c["unsure"] = f"He uses a {c['soft_tf']} close stop, but I could not read the level. " + (c["unsure"] or "")
        c["soft_level"] = c["soft_tf"] = None
    c["soft_closes"] = max(1, c["soft_closes"])
    ref = c["entry_low"] if c["action"] == "new" and c["entry_low"] else price
    for x in (c["soft_level"], c["hard"]):
        if x is not None and (x > ref if c["side"] == "long" else x < ref):
            c["unsure"] = f"Stop {num(x)} is on the wrong side of {num(ref)}. " + (c["unsure"] or "")
    return c


def picture(file_id, d, i):
    f = tg("getFile", file_id=file_id)
    r = requests.get(f"https://api.telegram.org/file/bot{E('TELEGRAM_BOT_TOKEN')}/{f['file_path']}", timeout=60)
    r.raise_for_status()
    p = os.path.join(d, f"{i}.jpg")
    with open(p, "wb") as out:
        out.write(r.content)
    return p


def read(s, posts, about=""):
    """Posts (oldest first) -> cleaned items for markets we can watch."""
    last = posts[-1]
    # A chart is often its own message right before the words.
    pics = [p for p in posts if p.get("photo") and last["at"] - p["at"] <= 15 * MIN][-3:]
    label = lambda p: f" [picture {pics.index(p) + 1}]" if p in pics else " [old picture]" if p.get("photo") else ""
    keep = ("id", "symbol", "side", "status", "entry_low", "entry_high", "soft_tf", "soft_level", "soft_closes", "hard", "targets")
    opened = [json.dumps({**{k: c[k] for k in keep}, "posted": f"{dt.datetime.fromtimestamp(c['posted'] / 1000, WIB):%d %b %H:%M}" if c.get("posted") else None}) for c in s["calls"].values() if c["status"] != "done"]
    lines = [f"[{dt.datetime.fromtimestamp(p['at'] / 1000, WIB):%d %b %H:%M}]{label(p)} {p['text']}" for p in posts]
    prompt = PROMPT.replace("{open}", "\n".join(opened) or "none").replace("{posts}", "\n".join(lines) + about)
    with tempfile.TemporaryDirectory() as d:
        items = ask(prompt, [picture(p["photo"], d, i) for i, p in enumerate(pics)])
    out = []
    for it in items:
        call = s["calls"].get(str(it["call_id"]))
        if it["action"] != "new":
            if not call or call["status"] == "done":
                log("ignored, no such open call", it)
                if it["kind"] != "other" and it["action"] != "comment":
                    tell(s, f"❔ <b>Not watched</b>\nHe {'closed' if it['action'] == 'close' else 'changed'} {html.escape(it['symbol']) or 'a call'}, but I have no open call for it.\n{quote(last['text'])}")
                continue
            it["symbol"], it["side"] = call["symbol"], call["side"]
        elif it["kind"] == "other":  # SPX is the index, never the SPX6900 coin
            log("skipped, not crypto or gold", it["symbol"])
            continue
        mk = market(it["symbol"])
        if not mk:
            tell(s, f"❔ <b>Not watched</b>\n{'No Bybit price for ' + html.escape(it['symbol']) if it['symbol'] else 'I can’t tell which coin this is'}. Type the call here to add it.\n{quote(last['text'])}")
            continue
        it = clean(it, mk, last["at"])
        if it["action"] == "update" and it["soft_level"] is None and it["hard"] is None:
            # An unreadable new stop must never wipe the old one.
            it.update({k: call[k] for k in ("soft_tf", "soft_level", "soft_closes", "hard")})
            it["unsure"] = "I could not read a new stop, so this keeps the old one. " + (it["unsure"] or "")
        out.append(it)
    return out


LEVELS = ("entry_low", "entry_high", "soft_tf", "soft_level", "soft_closes", "hard", "targets")


def apply(s, it, post):
    """Put one item to work right away and tell the testers."""
    if it["action"] == "comment":
        c = s["calls"][str(it["call_id"])]
        chart = f"\n<i>Chart: {html.escape(it['chart'])}</i>" if it.get("chart") else ""
        tell(s, f"💬 <b>Anthony on {name(c)}</b>\n{quote(post['text'])}{chart}\nNot a clear exit, still watching\nStop: <b>{stop_text(c)}</b>\nNow: {num(it['price'])}",
             [{"text": "Stop watching", "callback_data": f"end:{c['id']}"}], ref=f"call:{c['id']}")
        return
    if it["action"] == "new":
        n = s["next"]
        s["next"] += 1
        # Watch from when he posted, so a slow read misses nothing.
        c = s["calls"][str(n)] = {"id": n, "symbol": it["symbol"], "side": it["side"], **{k: it[k] for k in LEVELS}, "count": 0, "warned": False,
                                  "status": "open" if it["entry_low"] is None else "waiting", "cursor": it["posted"] - it["posted"] % MIN,
                                  "posted": it["posted"], "post": post["id"]}
        before, title, button = None, f"{'🟢' if c['side'] == 'long' else '🔴'} <b>{name(c).upper()}</b>", {"text": "Stop watching", "callback_data": f"end:{n}"}
    else:
        c = s["calls"][str(it["call_id"])]
        before = {k: v for k, v in c.items() if k != "before"}
        before["targets"] = list(c["targets"])
        if it["action"] == "close":
            c["status"], title = "done", f"🏁 <b>Anthony closed {name(c)}</b>"
        else:
            title = f"✏️ <b>{name(c)} changed</b>"
            if (c["entry_low"], c["entry_high"]) != (it["entry_low"], it["entry_high"]) and c.get("posted"):
                # A different entry is a different fill: replay from the post.
                c.update(status="open" if it["entry_low"] is None else "waiting", cursor=c["posted"] - c["posted"] % MIN, fill=None)
            c.update({k: it[k] for k in LEVELS}, count=0, warned=False)
        c["before"] = before
        button = {"text": "Undo", "callback_data": f"undo:{c['id']}"}
    lines = [title]
    if it["action"] != "close":
        lines += card_lines(c, before)
    lines.append(f"Now: {num(it['price'])}")
    if it["action"] == "close" and c.get("fill"):
        lines.append(f"<b>{(it['price'] / c['fill'] - 1) * (100 if c['side'] == 'long' else -100):+.2f}%</b> from {num(c['fill'])}, before leverage")
    if it.get("chart"):
        lines.append(f"<i>Chart: {html.escape(it['chart'])}</i>")
    if it["unsure"] and it["action"] != "close":
        lines.append(f"⚠️ Check: {html.escape(it['unsure'].strip())}")
    tell(s, "\n".join(lines) + "\n" + quote(post["text"]), [button], ref=f"call:{c['id']}")


# ---------- telegram updates ----------
def as_post(m):
    at = (m.get("forward_origin") or {}).get("date") or m["date"]
    return {"id": m["message_id"], "at": at * 1000, "text": m.get("text") or m.get("caption") or "",
            "photo": m["photo"][-1]["file_id"] if m.get("photo") else None}


def on_channel(s, m):
    if m["chat"]["id"] != int(E("TELEGRAM_CHANNEL_ID")):
        return
    p = as_post(m)
    s["posts"] = [x for x in s["posts"] if x["id"] != p["id"]][-14:] + [p]


def catch_up(s):
    """Read every channel post not read yet, oldest first. A failed read is retried for about 10 minutes, then reported."""
    for n, p in enumerate(s["posts"]):
        if p.get("read") or not (p["text"] or p["photo"]):
            continue
        if p.get("retry_at", 0) > time.time():
            return  # keep the order: a stop must not be read before its call
        try:
            ids = [c["id"] for c in s["calls"].values() if c.get("post") == p["id"] and c["status"] != "done"]
            about = f"\n\nThe last message was edited after it opened call {ids}. Return an update for what changed, or no items." if ids else ""
            for it in read(s, s["posts"][:n + 1], about):
                apply(s, it, p)
            p["read"] = True
        except Exception as e:
            log("read failed", p["id"], e)
            p["tries"] = p.get("tries", 0) + 1
            p["retry_at"] = time.time() + 60 * p["tries"]
            if p["tries"] >= 4:
                p["read"] = True
                tell(s, f"❔ <b>Couldn’t read this post</b>\nCheck it in the channel.\n{quote(p['text'])}")
        save_state(s)


def on_dm(s, m):
    chat, text = m["chat"]["id"], m.get("text") or m.get("caption") or ""
    admin = int(E("TELEGRAM_ADMIN_CHAT_ID"))
    if chat not in testers(s):
        if m["chat"]["type"] == "private" and text.startswith("/start"):
            who = m["from"].get("first_name", "?") + (f" @{m['from']['username']}" if m["from"].get("username") else "")
            tg("sendMessage", chat_id=admin, text=f"{who} (id {chat}) wants the call alerts.",
               reply_markup={"inline_keyboard": [[{"text": "Allow", "callback_data": f"allow:{chat}"}]]})
            tg("sendMessage", chat_id=chat, text="Request sent. You will get a message once you are allowed.")
        return
    if text.startswith("/start"):
        tg("sendMessage", chat_id=chat, text="Anthony’s calls show up here and are watched right away.\n\nWrong level? Reply to the card with the fix.\nAdd a call: type or forward it here.\nSee open calls: /calls")
        return
    if text.startswith("/calls"):
        live = [c for c in s["calls"].values() if c["status"] != "done"]
        for c in live:
            r = tg("sendMessage", chat_id=chat, parse_mode="HTML",
                   text="\n".join([f"{'🟢' if c['side'] == 'long' else '🔴'} <b>{name(c).upper()}</b>, {'waiting for entry' if c['status'] == 'waiting' else 'open'}", *card_lines(c)]),
                   reply_markup={"inline_keyboard": [[{"text": "Stop watching", "callback_data": f"end:{c['id']}"}]]})
            s["cards"][f"{chat}:{r['message_id']}"] = f"call:{c['id']}"
        if not live:
            tg("sendMessage", chat_id=chat, text="No calls being watched.")
        return
    p = as_post(m)
    ref = s["cards"].get(f"{chat}:{(m.get('reply_to_message') or {}).get('message_id')}", "")
    kind, _, rid = ref.partition(":")
    about = f"\n\nThe last message is a tester's note about open call {rid}, often a correction. Return an update of that call." if kind == "call" else ""
    items = read(s, [p], about)
    if not items:
        tg("sendMessage", chat_id=chat, text="I found no crypto or gold call in that.")
    for it in items:
        apply(s, it, p)


def on_tap(s, q):
    who, data = q["from"], q.get("data", "")
    verb, _, arg = data.partition(":")
    note = ""
    if who["id"] in testers(s):
        c = s["calls"].get(arg)
        if verb == "undo" and c and c.get("before"):
            # The old cursor comes back too, so nothing that happened in between is skipped.
            s["calls"][arg] = c = {**c["before"], "card": c.get("card", {})}
            tell(s, "\n".join([f"↩️ <b>{name(c)}, change undone</b>", *card_lines(c)]), ref=f"call:{arg}")
        elif verb == "undo":
            note = "Already undone"
        elif verb == "end" and s["calls"].get(arg, {}).get("status") in ("open", "waiting"):
            s["calls"][arg]["status"] = "done"
            tell(s, f"⏹ <b>{name(s['calls'][arg])}, no longer watched</b>", ref=f"call:{arg}")
        elif verb == "allow" and who["id"] == int(E("TELEGRAM_ADMIN_CHAT_ID")):
            s["testers"][arg] = True
            tg("sendMessage", chat_id=int(arg), text="You are in. New calls are watched as soon as Anthony posts them. /calls shows what is being watched.")
            note = "Allowed"
    try:
        tg("answerCallbackQuery", callback_query_id=q["id"], text=note)
    except RuntimeError as e:  # a tap that waited too long can't be answered, the action still counts
        log(e)


def handle(s, u):
    if "channel_post" in u or "edited_channel_post" in u:
        on_channel(s, u.get("channel_post") or u["edited_channel_post"])
    elif "message" in u:
        on_dm(s, u["message"])
    elif "callback_query" in u:
        on_tap(s, u["callback_query"])


def main():
    s = load_state()
    log("call watch up,", sum(c["status"] != "done" for c in s["calls"].values()), "calls watched,", len(testers(s)), "testers")
    ok_at, warned = time.time(), False
    # ponytail: one thread, so a price check can wait up to ~4 min behind a slow Codex read. Candles are replayed in order, so it is late, never missed.
    while True:
        try:
            ups = tg("getUpdates", offset=s["offset"], timeout=20, allowed_updates=["channel_post", "edited_channel_post", "message", "callback_query"])
        except Exception as e:
            log("getUpdates", e)
            ups = []
            time.sleep(5)
        for u in ups:
            s["offset"] = u["update_id"] + 1
            try:
                handle(s, u)
            except Exception as e:
                traceback.print_exc()
                if "message" in u:
                    tell(s, f"❔ <b>Couldn’t read your message</b>\n{quote(as_post(u['message'])['text'])}")
            s["cards"] = dict(list(s["cards"].items())[-500:])
            save_state(s)
        catch_up(s)
        try:
            tick(s)
            ok_at, warned = time.time(), False
        except Exception as e:
            log("tick", type(e).__name__, e)
            if time.time() - ok_at > 600 and not warned:
                warned = True
                tell(s, "🚨 <b>No prices for 10 minutes</b>\nStops are NOT being watched. Check your charts.")


if __name__ == "__main__":
    main()
