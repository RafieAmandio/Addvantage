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
# forex shuts mid-candle on Friday: that candle closed at the last price before the gap
assert kinds(call(soft_level=1.30), (H4 - 90 * MIN, 1.32, 1.29, 1.31), (H4 + 60 * MIN, 1.29, 1.28, 1.285)) == ["wick", "soft"]
# weekly candles close Monday 00:00 UTC (28 Dec 2026 is a Monday)
assert closes_candle(1798416000000, "1W") and not closes_candle(1798416000000 + TF["1D"], "1W")
# shortened prices
assert rescale(84.8, 81000) == 84800 and rescale(0.46, 0.0048) == 0.0046 and rescale(840, 793) == 840
it = dict(chart_price=None, in_position=False, action="new", call_id=None, symbol="BTC", side="short", entry_low=83, entry_high=81.1, soft_tf=None, soft_level=None, soft_closes=1, hard=80.0, targets=[], unsure=None)
c = clean(it, ("BTCUSDT", 81000.0), 0)
assert (c["entry_low"], c["entry_high"], c["hard"]) == (81100, 83000, 80000) and "wrong side" in c["unsure"]
# an update with no readable stop keeps the old stop
calls.market, calls.price_of, calls.ask = lambda s, k: ("ZECUSDT", 793.0), lambda s: 793.0, lambda p, i: [{**it, "action": "update", "call_id": 1, "kind": "crypto", "chart": None, "entry_low": None, "entry_high": None, "hard": None, "soft_tf": "1H"}]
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
calls.apply(s, {**s["calls"]["1"], "action": "update", "call_id": 1, "in_position": False, "entry_high": 835, "price": 800, "unsure": None}, s["posts"][1])
assert s["calls"]["1"]["cursor"] == 60000 and s["calls"]["1"]["status"] == "waiting"
# a remark is passed on and changes nothing
was = dict(s["calls"]["1"])
calls.apply(s, {**was, "action": "comment", "call_id": 1, "price": 800, "unsure": None}, {"id": 3, "text": "ZEC looks bad"})
assert {**s["calls"]["1"], "heard": 0, "basis": 0} == {**was, "heard": 0, "basis": 0} and "ZEC looks bad" in said[-1]
# a profit card means he is already in: no waiting for a fill, result from his own entry
calls.apply(s, {**new, "label": "ZEC", "in_position": True, "entry_low": 800, "entry_high": 800, "chart": None, "price": 780, "posted": 0, "unsure": None}, {"id": 4, "text": ""})
c = list(s["calls"].values())[-1]
assert (c["status"], c["fill"]) == ("open", 800) and "+2.50%" in calls.gain(c, 780)
# the same trade told twice is not a second call; a stop he adds while retelling lands on the first
two = {"calls": {"1": {**call("long", soft_level=None, soft_tf=None, entry_low=78450.0, entry_high=78450.0), "symbol": "ZECUSDT"}}, "cards": {}, "testers": {}}
tell = lambda **k: (setattr(calls, "ask", lambda p, i: [{**it, "kind": "crypto", "chart": None, "side": "long", "entry_low": 78400, "entry_high": 78400, "hard": None, **k}]), read(two, [{"id": 1, "at": 0, "text": "x", "photo": None}]))[1]
calls.market = lambda s, k: ("ZECUSDT", 78700.0)
assert tell() == []
u = tell(hard=76200)
assert [(i["action"], i["call_id"], i["hard"], i["entry_low"]) for i in u] == [("update", 1, 76200, 78450.0)]
assert [i["action"] for i in tell(entry_low=70000, entry_high=70000)] == ["new"]
# an old chart whose target is already behind the price is not a new call; a recap does not close the call it retells
calls.market = lambda s, k: ("ZECUSDT", 79500.0)
assert tell(entry_low=70000, entry_high=70000, targets=[79304]) == [] and tell(entry_low=82000, entry_high=82000, hard=80000) == []
base = {**it, "kind": "crypto", "chart": None, "side": "long", "hard": None}
calls.ask = lambda p, i: [{**base, "action": "close", "call_id": 1}, {**base, "entry_low": 78400, "entry_high": 78400}]
calls.price_of = lambda s: 79500.0
assert read(two, [{"id": 1, "at": 0, "text": "x", "photo": None}]) == []
# a position card with another average is the open call with size added, not a second one
u = tell(entry_low=70000, entry_high=70000, in_position=True)
assert [(i["action"], i["call_id"], i["entry_low"]) for i in u] == [("update", 1, 70000)]
# his futures chart is 60 points above our feed: levels stay in his prices, candles are shifted to them
calls.market = lambda s, k: ("bx:NQ", 26260.0)
u = read({"calls": {}}, [{"id": 1, "at": 0, "text": "x", "photo": None}]) if setattr(calls, "ask", lambda p, i: [{**base, "kind": "other", "chart_price": 26320.0, "side": "short", "entry_low": 26900, "entry_high": 26900}]) is None else 0
assert (u[0]["basis"], u[0]["price"]) == (60, 26320)
c = call("short", soft_level=None, soft_tf=None, hard=28697.0, basis=60)
assert kinds(c, (0, 28630, 28600, 28610)) == [] and kinds(c, (MIN, 28640, 28600, 28610)) == ["hard"]
# a limit nobody mentions for two weeks is dropped, a trade with a stop is not
day = TF["1D"]
assert kinds(call("long", entry_low=5.0, entry_high=5.0, status="waiting", soft_level=None, soft_tf=None, heard=0), (13 * day, 7, 6, 6), (15 * day, 7, 6, 6)) == ["stale"]
assert kinds(call(heard=0), (15 * day, 800, 790, 795)) == []
# AUDNZD from its two dollar pairs, and AUDCHF where one side is upside down
assert abs(calls.cross("AUDNZD", 0.66, 0.55) - 1.2) < 1e-9 and abs(calls.cross("AUDCHF", 0.70, 0.80) - 0.56) < 1e-9
# levels that belong to another coin (8.15 is INJ) are never stretched to fit BTC
calls.tell, calls.market = lambda s, text, *a, **k: said.append(text), lambda s, k: ("BTCUSDT", 79000.0)
calls.ask = lambda p, i: [{**base, "entry_low": 8.15, "entry_high": 8.45}]
assert read({"calls": {}}, [{"id": 1, "at": 0, "text": "my bids were 8.45-8.15", "photo": None}]) == [] and "does not fit" in said[-1]
# "out of shorts": named by coin and side, without the call's number
calls.price_of = lambda s: 7190.0
es = {"calls": {"3": call(id=3, symbol="bx:ES", label="ES"), "4": call(side="long", id=4, symbol="bx:ES", label="ES"), "5": call(id=5, symbol="bx:ES", label="ES")}}
calls.ask = lambda p, i: [{**base, "action": "close", "call_id": None, "symbol": "ES1!", "side": "short"}]
assert [i["call_id"] for i in read(es, [{"id": 1, "at": 0, "text": "out of shorts", "photo": None}])] == [3, 5]
# a rate limit is not "no such coin"
import importlib; real = importlib.reload(calls)
def limited(*a, **k): raise RuntimeError("bybit tickers: Too many visits")
real.bybit = limited
assert [real.ticker(k) for k in ("$ZECUSDT.P", "ES1!", "eurusd", "XAUUSD")] == ["ZEC", "ES", "EURUSD", "XAU"]
try: real.market("ZEC"); assert False
except RuntimeError: pass
print("ok")
