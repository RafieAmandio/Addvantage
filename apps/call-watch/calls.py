#!/usr/bin/env python3
"""Call watch: Anthony's Telegram calls -> confirmed card -> stop and target alerts. PRIVATE TEST.

Reads the TradeVantage channel (the bot is an admin there) and never posts to it. Everything goes by DM to the testers.
  1. a channel post (or a message forwarded / typed to the bot by a tester) goes to the Codex CLI, which drafts a card
  2. a tester taps Confirm, taps Skip, or replies to the card with a correction. Nothing is watched before Confirm
  3. confirmed calls are followed on Bybit 1-minute candles: fill, wick warning, soft stop (candle CLOSE), hard stop, targets
Crypto and gold only. Testers: the admin, plus anyone who sends /start and is allowed by the admin.

Env: TELEGRAM_BOT_TOKEN, TELEGRAM_ADMIN_CHAT_ID, TELEGRAM_CHANNEL_ID, CODEX_HOME, CODEX_MODEL, DATA_DIR.
Runs on the class-recap image (Codex CLI + requests). See docker-compose.yml. Check: python3 test_calls.py
"""
import datetime as dt, json, math, os, subprocess, tempfile, time, traceback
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
GOLD_NOTE = "Gold uses Bybit's price and candle times. An OANDA chart can differ by several dollars."


def log(*a):
    print(dt.datetime.now(WIB).strftime("%Y-%m-%d %H:%M:%S"), *a, flush=True)


# ---------- state ----------
def load_state():
    try:
        return json.load(open(STATE))
    except FileNotFoundError:
        return {"offset": 0, "next": 1, "testers": {}, "posts": [], "drafts": {}, "calls": {}, "cards": {}}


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
    """DM every tester. `ref` ("draft:3", "call:3") lets a reply to the message find what it is about."""
    for chat in testers(s):
        try:
            extra = {"reply_markup": {"inline_keyboard": [buttons]}} if buttons else {}
            m = tg("sendMessage", chat_id=chat, text=text[:4000], **extra)
            if ref:
                s["cards"][f"{chat}:{m['message_id']}"] = ref
        except Exception as e:  # one blocked chat must not hide an alert from the other
            log("send failed", chat, e)


def retire(s, ref, note):
    """Take the buttons off every copy of a card, so the second tester sees it is settled."""
    for key, r in list(s["cards"].items()):
        if r == ref:
            chat, mid = key.split(":")
            try:
                tg("editMessageReplyMarkup", chat_id=int(chat), message_id=int(mid), reply_markup={"inline_keyboard": [[{"text": note, "callback_data": "noop"}]]})
            except Exception as e:
                log("edit failed", e)


# ---------- prices ----------
def bybit(path, **params):
    r = requests.get(f"https://api.bybit.com/v5/market/{path}", params=params, timeout=20)
    r.raise_for_status()
    j = r.json()
    if j["retCode"]:
        raise RuntimeError(f"bybit {path} {params}: {j['retMsg']}")
    return j["result"]["list"]


def market(symbol):
    """'ZEC' -> ('ZECUSDT', last price), or None when Bybit has no USDT perp for it."""
    s = symbol.upper().replace("/", "").replace("$", "")
    s = "XAU" if s in GOLD else s.removesuffix(".P").removesuffix("USDT").removesuffix("USD")
    s = ALIAS.get(s, s)
    for name in (s + "USDT", "1000" + s + "USDT") if s else ():
        try:
            rows = bybit("tickers", category="linear", symbol=name)
        except RuntimeError:  # "symbol invalid"
            continue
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
    if c["status"] == "waiting" and (low <= c["entry_high"] if long else high >= c["entry_low"]):
        c["status"], just_filled = "open", True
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
    return f"{c['symbol'].removesuffix('USDT')} {c['side']}"


def soft_text(c):
    n = f"{c['soft_closes']} {c['soft_tf']} closes" if c["soft_closes"] > 1 else f"{c['soft_tf']} close"
    return f"{n} {'below' if c['side'] == 'long' else 'above'} {num(c['soft_level'])}"


def stop_lines(c):
    out = []
    if c["soft_level"] is not None:
        out.append(f"Soft stop: {soft_text(c)}")
    out.append(f"Hard stop: {num(c['hard'])}" if c["hard"] is not None
               else "No hard stop, so the loss can go past the level. Size smaller." if out else "No stop given")
    return out


def describe(c):
    e = "market" if c["entry_low"] is None else num(c["entry_low"]) if c["entry_low"] == c["entry_high"] else f"{num(c['entry_low'])} to {num(c['entry_high'])}"
    lines = [f"Entry: {e}", *stop_lines(c), "Target: " + (", ".join(map(num, c["targets"])) or "none")]
    return "\n".join(lines + ([GOLD_NOTE] if c["symbol"] == "XAUUSDT" else []))


def alert_text(c, kind, price, when):
    side = "below" if c["side"] == "long" else "above"
    body = {
        "filled": f"Entry reached at {num(price)}.\n" + "\n".join(stop_lines(c)),
        "wick": f"Price went {side} {num(c['soft_level'])} (reached {num(price)}), but the {c['soft_tf']} candle has not closed.\nNot stopped yet.",
        "count": f"{c['soft_tf']} closed {side} {num(c['soft_level'])} at {num(price)}. That is {c['count']} of {c['soft_closes']}.\nNot stopped yet.",
        "soft": f"STOPPED. {c['soft_tf']} closed at {num(price)}, {side} {num(c['soft_level'])}.",
        "void": f"CANCELLED before entry. {c['soft_tf']} closed at {num(price)}, {side} {num(c['soft_level'])}.",
        "hard": f"STOPPED. Hard stop {num(price)} hit.",
        "target": f"TARGET {num(price)} hit. Still watching the stop.",
    }[kind]
    return f"{name(c)} (#{c['id']})\n{body}\n{dt.datetime.fromtimestamp(when / 1000, WIB):%d %b %H:%M} WIB"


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
    "action": {"type": "string", "enum": ["new", "update", "close"]},
    "call_id": {"type": ["integer", "null"]},
    "symbol": {"type": "string"},
    "kind": {"type": "string", "enum": ["crypto", "gold", "other"]},
    "side": {"type": "string", "enum": ["long", "short"]},
    "entry_low": NUM, "entry_high": NUM,
    "soft_tf": {"type": ["string", "null"], "enum": [*TF, None]},
    "soft_level": NUM, "soft_closes": {"type": "integer"},
    "hard": NUM,
    "targets": {"type": "array", "items": {"type": "number"}},
    "unsure": {"type": ["string", "null"]},
}
SCHEMA = {"type": "object", "additionalProperties": False, "required": ["items"], "properties": {"items": {
    "type": "array", "items": {"type": "object", "additionalProperties": False, "required": list(FIELDS), "properties": FIELDS}}}}

PROMPT = """You turn a trader's Telegram posts (English mixed with Indonesian) into structured trade calls. Do not run commands. Answer with the JSON only.

Return one item per trade the LAST message opens, changes or closes. Return {"items": []} for everything else: opinions, news, lessons,
questions, conditional ideas ("if it closes above X I might"), jokes, results of trades that are not in OPEN CALLS.

action: "new" = he is taking, placing or bidding a trade. "update" = he moves a stop or target of an open call. "close" = he is fully out of an open call.
For update and close set call_id from OPEN CALLS. A message often leaves the coin out: use the recent messages, the chart pictures and OPEN CALLS to find it.
He often splits one call over several posts: coin and entry, then the stop, then the target. If the last message adds to a "just posted" call, it is an
update of that call, never a new one.
For update return the full levels as they are AFTER the change, copying what did not change. A partial take profit alone is not a close.
symbol: plain ticker, e.g. BTC, ZEC, XAU, EURUSD, SPX, or "" if you cannot tell. kind: crypto, gold, or other (forex, indices like SPX and NQ, stocks, oil). side: a bid or limit buy is long. "reshort" is a new short.
entry_low/entry_high: the entry range, equal for one price, null for a market entry or no stated price.
Stops: a soft stop triggers only when a candle CLOSES past a level: "SL 4H < 92", "SL 1H close below 59", "stop when 4H above 840".
Put it in soft_tf + soft_level, and soft_closes = how many candles in a row (normally 1; "2x 4H candle below 67" is 2).
"hourly" is 1H, "daily" 1D, "weekly" 1W. A stop with only a price ("SL 69.4", "hard stop 76200", "fix stop") goes in hard. A call can have both. "SL BE" is hard at the entry.
Numbers: write full prices. He shortens them: BTC "84.8" or "77K" is 84800 or 77000. Typos like "0..46" exist.
Never invent a level. If a stop is only shown as a line on the chart and you cannot read its price for certain, leave it null.
unsure: one short plain sentence on what a human must check (unreadable level, coin guessed from context), else null.

OPEN CALLS:
{open}

RECENT MESSAGES (oldest first, the last one is the one to read):
{posts}
"""


def ask(prompt, images):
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
    pics = [p["photo"] for p in posts if p.get("photo") and last["at"] - p["at"] <= 15 * MIN][-2:]
    keep = ("id", "symbol", "side", "status", "entry_low", "entry_high", "soft_tf", "soft_level", "soft_closes", "hard", "targets")
    opened = [json.dumps({k: c[k] for k in keep}) for c in s["calls"].values() if c["status"] != "done"]
    # An unanswered card shares its number with the call it would become, so "SL 4H > 162" posted a minute later finds it.
    drafts = {k: d["item"] for k, d in s.get("drafts", {}).items() if d["item"]["action"] == "new"}
    opened += [json.dumps({**{k: i[k] for k in keep if k not in ("id", "status")}, "id": int(n), "status": "just posted"}) for n, i in drafts.items()]
    lines = [f"[{dt.datetime.fromtimestamp(p['at'] / 1000, WIB):%d %b %H:%M}]{' [picture]' if p.get('photo') else ''} {p['text']}" for p in posts]
    prompt = PROMPT.replace("{open}", "\n".join(opened) or "none").replace("{posts}", "\n".join(lines) + about)
    with tempfile.TemporaryDirectory() as d:
        items = ask(prompt, [picture(f, d, i) for i, f in enumerate(pics)])
    out = []
    for it in items:
        draft = drafts.get(str(it["call_id"])) if it["action"] == "update" else None
        call = draft or s["calls"].get(str(it["call_id"]))
        if it["action"] != "new":
            if not call or call.get("status") == "done":
                log("ignored, no such open call", it)
                if it["kind"] != "other":
                    tell(s, f"Not watched: he {'closed' if it['action'] == 'close' else 'changed'} {it['symbol'] or 'a call'}, but I have no open call for it.\n\nHis post: {last['text'][:500]}")
                continue
            it["symbol"], it["side"] = call["symbol"], call["side"]
        elif it["kind"] == "other":  # SPX is the index, never the SPX6900 coin
            log("skipped, not crypto or gold", it["symbol"])
            continue
        mk = market(it["symbol"])
        if not mk:
            tell(s, f"Not watched: I {'have no Bybit price for ' + it['symbol'] if it['symbol'] else 'cannot tell which coin this is'}.\nTo add it, type the call here with the coin name.\n\nHis post: {last['text'][:500]}")
            continue
        it = clean(it, mk, last["at"])
        if it["action"] == "update" and it["soft_level"] is None and it["hard"] is None:
            # An unreadable new stop must never wipe the old one.
            it.update({k: call[k] for k in ("soft_tf", "soft_level", "soft_closes", "hard")})
            it["unsure"] = "I could not read a new stop, so this keeps the old one. " + (it["unsure"] or "")
        if draft:
            it.update(action="new", replaces=str(it["call_id"]), call_id=None, posted=draft["posted"])
        out.append(it)
    return out


def propose(s, item, post):
    old = item.pop("replaces", None)
    if old in s["drafts"]:
        post = {**post, "text": s["drafts"].pop(old)["post"]["text"] + "\n" + post["text"]}
        retire(s, f"draft:{old}", "Updated below")
    did = str(s["next"])
    s["next"] += 1
    s["drafts"][did] = {"item": item, "post": post}
    title = {"new": "New call?", "update": f"Change #{item['call_id']}?", "close": f"Close #{item['call_id']}?"}[item["action"]]
    text = f"{title}\n{name(item)}"
    if item["action"] != "close":
        text += "\n" + describe(item)
    text += f"\nPrice now: {num(item['price'])}"
    if item["unsure"]:
        text += f"\n\nCheck: {item['unsure'].strip()}"
    text += f"\n\nHis post: {post['text'][:500]}\n\nWrong? Reply with the fix."
    tell(s, text, [{"text": "Confirm", "callback_data": f"ok:{did}"}, {"text": "Skip", "callback_data": f"no:{did}"}], ref=f"draft:{did}")


def settle(s, did, ok, who):
    d = s["drafts"].pop(did, None)
    if not d:
        return "Already settled"
    it = d["item"]
    retire(s, f"draft:{did}", f"{'Confirmed' if ok else 'Skipped'} by {who}")
    if not ok:
        return "Skipped"
    levels = {k: it[k] for k in ("entry_low", "entry_high", "soft_tf", "soft_level", "soft_closes", "hard", "targets")}
    if it["action"] == "new":
        # Watch from when he posted, not from the tap, so a late Confirm misses nothing.
        start = it["posted"] - it["posted"] % MIN
        s["calls"][did] = {"id": int(did), "symbol": it["symbol"], "side": it["side"], **levels, "count": 0, "warned": False,
                           "status": "open" if it["entry_low"] is None else "waiting", "cursor": start}
        return f"Watching #{did}"
    c = s["calls"].get(str(it["call_id"]))
    if not c or c["status"] == "done":
        tell(s, f"#{it['call_id']} already ended, nothing changed.")
        return "Already ended"
    if it["action"] == "close":
        c["status"] = "done"
        tell(s, f"{name(c)} (#{c['id']})\nCLOSED by Anthony.")
        return "Closed"
    c.update(levels, count=0, warned=False)
    tell(s, f"{name(c)} (#{c['id']}) updated\n{describe(c)}", ref=f"call:{c['id']}")
    return "Updated"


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
    # An edited post replaces its unanswered card.
    for did, d in list(s["drafts"].items()):
        if d["post"]["id"] == p["id"] and d["post"].get("channel"):
            s["drafts"].pop(did)
            retire(s, f"draft:{did}", "Post was edited")


def catch_up(s):
    """Read every channel post not read yet, oldest first. A failed read is retried for about 10 minutes, then reported."""
    for n, p in enumerate(s["posts"]):
        if p.get("read") or not p["text"]:
            continue
        if p.get("retry_at", 0) > time.time():
            return  # keep the order: a stop must not be read before its call
        try:
            for it in read(s, s["posts"][:n + 1]):
                propose(s, it, {**p, "channel": True})
            p["read"] = True
        except Exception as e:
            log("read failed", p["id"], e)
            p["tries"] = p.get("tries", 0) + 1
            p["retry_at"] = time.time() + 60 * p["tries"]
            if p["tries"] >= 4:
                p["read"] = True
                tell(s, f"I could not read this post, please check it by hand:\n{p['text'][:500]}")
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
        tg("sendMessage", chat_id=chat, text="You get a card for every new call. Tap Confirm to start watching it.\nForward or type a call here to add it by hand.\n/calls shows what is being watched.")
        return
    if text.startswith("/calls"):
        live = [c for c in s["calls"].values() if c["status"] != "done"]
        for c in live:
            r = tg("sendMessage", chat_id=chat, text=f"{name(c)} (#{c['id']}), {'waiting for entry' if c['status'] == 'waiting' else 'open'}\n{describe(c)}",
                   reply_markup={"inline_keyboard": [[{"text": "Stop watching", "callback_data": f"end:{c['id']}"}]]})
            s["cards"][f"{chat}:{r['message_id']}"] = f"call:{c['id']}"
        if not live:
            tg("sendMessage", chat_id=chat, text="No calls being watched.")
        return
    p = as_post(m)
    ref = s["cards"].get(f"{chat}:{(m.get('reply_to_message') or {}).get('message_id')}", "")
    kind, _, rid = ref.partition(":")
    about, posts, old = "", [p], None
    if kind == "draft":
        old = s["drafts"].get(rid)
        if not old:
            tg("sendMessage", chat_id=chat, text="That card is already settled. Reply to the call instead, or use /calls.")
            return
        about = f"\n\nThe last message corrects this draft. Return the corrected draft, same action and call_id: {json.dumps(old['item'])}"
        posts = [old["post"], p]
    elif kind == "call":
        about = f"\n\nThe last message is about open call {rid}."
    items = read(s, posts, about) if p["text"] else []
    if not items:
        tg("sendMessage", chat_id=chat, text="I found no crypto or gold call in that.")
        return
    if old:
        s["drafts"].pop(rid)
        retire(s, ref, "Replaced below")
    for it in items:
        if old:
            it["posted"] = old["item"]["posted"]
        propose(s, it, old["post"] if old else p)


def on_tap(s, q):
    who, data = q["from"], q.get("data", "")
    verb, _, arg = data.partition(":")
    note = ""
    if who["id"] in testers(s):
        if verb in ("ok", "no"):
            note = settle(s, arg, verb == "ok", who.get("first_name", "tester"))
        elif verb == "end" and s["calls"].get(arg, {}).get("status") in ("open", "waiting"):
            s["calls"][arg]["status"] = "done"
            tell(s, f"{name(s['calls'][arg])} (#{arg})\nNo longer watched, ended by {who.get('first_name', 'tester')}.")
        elif verb == "allow" and who["id"] == int(E("TELEGRAM_ADMIN_CHAT_ID")):
            s["testers"][arg] = True
            tg("sendMessage", chat_id=int(arg), text="You are in. You get a card for every new call. Tap Confirm to start watching it. /calls shows what is being watched.")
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
                    tell(s, f"I could not read this message:\n{as_post(u['message'])['text'][:500]}")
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
                tell(s, "No price data for 10 minutes. Stops are NOT being watched right now, check your charts.")


if __name__ == "__main__":
    main()
