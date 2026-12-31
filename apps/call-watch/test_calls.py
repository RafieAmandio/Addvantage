"""python3 test_calls.py: the stop logic, with no network."""
import calls
from calls import MIN, TF, clean, closes_candle, read, rescale, step

H4 = TF["4H"]


def call(side="short", **k):
    return {"id": 1, "symbol": "ZECUSDT", "side": side, "entry_low": None, "entry_high": None, "soft_tf": "4H", "soft_level": 840.0,
            "soft_closes": 1, "hard": None, "targets": [], "count": 0, "warned": False, "status": "open", "cursor": 0, **k}


def kinds(c, *bars):
    return [k for b in bars if c["status"] != "done" for k, _, _ in step(c, b)]


last = H4 - MIN  # the minute whose close is the 4H close
# a wick above is a warning, once per candle, and not a stop when the candle closes back below
c = call()
assert kinds(c, (0, 845, 830, 835), (MIN, 846, 830, 835), (last, 841, 830, 839)) == ["wick"] and c["status"] == "open"
# closing exactly on the level is not above it
assert kinds(call(), (last, 840, 830, 840)) == []
# a close above stops it
c = call()
assert kinds(c, (last, 845, 830, 841)) == ["soft"] and c["status"] == "done"
# two closes in a row, reset by a good one
c = call("long", soft_level=67.0, soft_closes=2)
assert kinds(c, (last, 68, 66, 66.5), (last + H4, 69, 66, 68), (last + 2 * H4, 68, 66, 66.5), (last + 3 * H4, 68, 66, 66)) == ["count", "count", "soft"]
# hard stop is a touch, and beats the target in the same minute
assert kinds(call(hard=860.0, targets=[800.0]), (0, 860, 790, 820)) == ["hard"]
# target hit once, stop still watched
c = call(targets=[800.0])
assert kinds(c, (0, 820, 799, 805), (MIN, 806, 798, 800), (last, 845, 800, 842)) == ["target", "soft"]
# a limit order fills first; the fill minute can't also be the target; an unfilled one is cancelled, not stopped
c = call("long", entry_low=61.5, entry_high=61.5, soft_level=57.5, targets=[65.0], status="waiting")
assert kinds(c, (0, 66, 62, 63), (MIN, 66, 61, 64), (2 * MIN, 65, 62, 64)) == ["filled", "target"]
assert kinds(call(entry_low=850.0, entry_high=850.0, status="waiting"), (last, 845, 830, 841)) == ["void"]
# the result is measured from the fill, and points the right way for a short
c = call(entry_low=0.0035, entry_high=0.0036, soft_tf="1H", soft_level=0.0036, status="waiting")
ev = [e for b in ((0, 0.0035, 0.0034, 0.0035), (59 * MIN, 0.0037, 0.0035, 0.003637)) for e in step(c, b)]
assert [k for k, *_ in ev] == ["filled", "soft"] and "-3.91%" in calls.alert_text(c, *ev[-1])
assert calls.name({"symbol": "PUMPFUNUSDT", "side": "short"}) == "PUMP short"
# weekly candles close Monday 00:00 UTC (28 Dec 2026 is a Monday)
assert closes_candle(1798416000000, "1W") and not closes_candle(1798416000000 + TF["1D"], "1W")
# shortened prices
assert rescale(84.8, 81000) == 84800 and rescale(0.46, 0.0048) == 0.0046 and rescale(840, 793) == 840
it = dict(action="new", call_id=None, symbol="BTC", side="short", entry_low=83, entry_high=81.1, soft_tf=None, soft_level=None, soft_closes=1, hard=80.0, targets=[], unsure=None)
c = clean(it, ("BTCUSDT", 81000.0), 0)
assert (c["entry_low"], c["entry_high"], c["hard"]) == (81100, 83000, 80000) and "wrong side" in c["unsure"]
# an update with no readable stop keeps the old stop
calls.market, calls.ask = lambda s: ("ZECUSDT", 793.0), lambda p, i: [{**it, "action": "update", "call_id": 1, "kind": "crypto", "chart": None, "entry_low": None, "entry_high": None, "hard": None, "soft_tf": "1H"}]
u = read({"calls": {"1": call()}}, [{"id": 1, "at": 0, "text": "move SL to 1H below", "photo": None}])[0]
assert (u["soft_tf"], u["soft_level"]) == ("4H", 840.0) and "keeps the old one" in u["unsure"]
# a split call: watched at once, the later stop updates the same call, a failed read is retried, Undo brings the old version back
said = []
calls.tell = lambda s, text, *a, **k: said.append(text)
calls.tg, calls.save_state = lambda *a, **k: {}, lambda s: None
calls.os.environ["TELEGRAM_ADMIN_CHAT_ID"] = "1"
new = {**it, "kind": "crypto", "symbol": "ZEC", "side": "short", "entry_low": 820, "entry_high": 830, "hard": None}
s = {"calls": {}, "cards": {}, "testers": {}, "next": 1, "posts": [{"id": 1, "at": 60000, "text": "short ZEC 820-830", "photo": None}, {"id": 2, "at": 120000, "text": "SL 4H > 840", "photo": None}]}
answers = [[new], RuntimeError("AI down"), [{**new, "action": "update", "call_id": 1, "soft_tf": "4H", "soft_level": 840}]]
def fake(p, i):
    a = answers.pop(0)
    if isinstance(a, Exception): raise a
    return a
calls.ask = fake
calls.catch_up(s)
assert s["calls"]["1"]["status"] == "waiting" and s["calls"]["1"]["cursor"] == 60000 and not s["posts"][1].get("read")
s["posts"][1]["retry_at"] = 0
calls.catch_up(s)
assert list(s["calls"]) == ["1"] and s["calls"]["1"]["soft_level"] == 840 and s["calls"]["1"]["cursor"] == 60000
tap = lambda who, data: calls.on_tap(s, {"id": "q", "from": {"id": who, "first_name": "T"}, "data": data})
tap(9, "undo:1")
assert s["calls"]["1"]["soft_level"] == 840  # a stranger can't undo
tap(1, "undo:1")
assert s["calls"]["1"]["soft_level"] is None and "undone" in said[-1]
# a close can be undone, a new entry replays from the post
calls.apply(s, {**s["calls"]["1"], "action": "close", "call_id": 1, "price": 800, "unsure": None}, s["posts"][1])
assert s["calls"]["1"]["status"] == "done"
tap(1, "undo:1")
assert s["calls"]["1"]["status"] == "waiting"
s["calls"]["1"].update(cursor=999 * MIN, status="open")
calls.apply(s, {**s["calls"]["1"], "action": "update", "call_id": 1, "entry_high": 835, "price": 800, "unsure": None}, s["posts"][1])
assert s["calls"]["1"]["cursor"] == 60000 and s["calls"]["1"]["status"] == "waiting"
# a remark is passed on and changes nothing
was = dict(s["calls"]["1"])
calls.apply(s, {**was, "action": "comment", "call_id": 1, "price": 800, "unsure": None}, {"id": 3, "text": "ZEC looks bad"})
assert s["calls"]["1"] == was and "ZEC looks bad" in said[-1]
# a rate limit is not "no such coin"
import importlib; real = importlib.reload(calls)
def limited(*a, **k): raise RuntimeError("bybit tickers: Too many visits")
real.bybit = limited
try: real.market("ZEC"); assert False
except RuntimeError: pass
print("ok")
