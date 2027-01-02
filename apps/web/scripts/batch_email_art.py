"""The Batch email pictures, drawn on the isometric kit. python3 batch_email_art.py [name ...]; add --ruler to lay the guides over them."""
import math, os, sys
from iso_kit import *

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../public/email/batch/")
U = 72  # one scale for every picture with a stand, so the chair keeps its size; taller things shrink to fit
def plate(im, n=128):
    im = im.convert("RGB").quantize(n, method=Image.Quantize.MAXCOVERAGE, dither=0); p = im.getpalette(); i = max(im.getcolors(300))[1]; p[i * 3 : i * 3 + 3] = (255, 255, 255); im.putpalette(p); return im
def save(im, name):
    if "--ruler" in sys.argv: im = ruler(im); im.save(name + "-ruler.png"); return
    plate(im).save(OUT + name + ".png", optimize=True)
hero = lambda parts, name, **k: save(render(parts, k.pop("unit", U), fit="floor", **k), name)
def quad(d, ctx, pts, fill=None, w=None):
    """Draw a flat shape that lies in the 3D space."""
    q = [ctx["at"](p) for p in pts]
    if fill: d.polygon(q, fill=fill)
    if w: d.line(q, fill=INK, width=int(w * ctx["SS"]), joint="curve")

def door_frame():
    return [Part(ext("z", cut(rrect(-0.72, 0.72, 0, 2.15), rrect(-0.56, 0.56, -1, 1.99)), -0.13, 0.13), "white")]
def joined():
    panels = [Part(ext("z", rrect(a, a + 0.38, b, c), 0.0, 0.055), "dark") for a in (-0.43, 0.05) for b, c in ((0.18, 0.92), (1.08, 1.82))]
    hero(stand() + door_frame() + [Part(ext("z", rrect(-0.55, 0.55, 0.05, 1.98), -0.03, 0.03), "ink"), Part(ext("z", rrect(-0.55, 0.55, 0.0, 0.05), -0.02, 0.02), "yellow"), Part(ball((0.44, 1.0, 0.12), 0.055), "yellow")] + panels, "joined")
def opened():
    """The golden ticket from the emails, standing up."""
    W, B, H, cut_x, star = 1.16, 0.0, 1.5, 0.56, (-0.30, 0.75)
    t = cut(rrect(-W, W, B, H, 0.12), disc(cut_x, H, 0.13), disc(cut_x, B, 0.13))
    pts = [(star[0] + r * math.sin(k * math.pi / 5), star[1] + r * math.cos(k * math.pi / 5)) for k in range(10) for r in [0.42 if k % 2 == 0 else 0.19]]
    def perforation(d, c): [quad(d, c, [(cut_x, y, 0.09), (cut_x, y + 0.085, 0.09)], w=2) for y in np.arange(0.20, 1.28, 0.155)]
    hero(stand() + [Part(ext("z", t, -0.09, 0.09), "yellow"), Part(ext("z", poly(pts), 0.09, 0.11), "ink")], "open", overlay=perforation)
def unfinished():
    """Painted up to the middle of the chair; the rest is still a pale drawing."""
    def half(c):
        mid = c["at"]((0, 0, 0))[0]; on = (c["ids"] >= 6) & (c["xx"] > mid); c["img"][on] = 255; pale = c["edge"] & (c["xx"] > mid) & nd.binary_dilation(on, iterations=4) & (c["ids"] != 1) & (c["ids"] != 0)
        c["edge"] = c["edge"] & ~pale; c["img"][pale] = rgb("#B4B3AD")
    hero(stand() + armchair(), "unfinished", edit=half)
def received():
    M, T = 1.30, 2.46  # neck height, underside of the top cap
    R = lambda y: 0.07 + 0.45 * np.clip(np.abs(y - M) / 1.1, 0, 1) ** 0.62
    glass = lambda p: np.maximum(lathe(R, 0.5)(p), np.abs(p[:, 1] - M) - 1.16)
    inner = lathe(lambda y: R(y) - 0.045, 0.5); rad = lambda p: np.hypot(p[:, 0], p[:, 2])
    sand = [Part(lambda p: np.maximum(inner(p), np.maximum(p[:, 1] - 1.78, M - p[:, 1])), "yellow", round=True), Part(lambda p: np.maximum(inner(p), np.maximum((p[:, 1] - 0.84 + 0.5 * rad(p)) * 0.85, 0.17 - p[:, 1])), "yellow", round=True), Part(cyl(0, 0, 0.022, 0.7, M + 0.04), "yellow", line=False)]
    post = [Part(cyl(0.58 * math.cos(a), 0.58 * math.sin(a), 0.045, 0.16, T), "ink", round=True) for a in (math.pi * 1.25, math.pi * 0.75, -math.pi * 0.25)]
    caps = [Part(cyl(0, 0, 0.70, 0, 0.16), "dark", round=True), Part(cyl(0, 0, 0.70, T, T + 0.16), "dark", round=True)]
    parts = stand() + caps + post + sand
    def line(d, c):  # the glass is clear: only its true outline from this camera is drawn
        h, w = c["ids"].shape; m = render([Part(glass, "white")], c["u"], w, h, c["at"]((0, 0, 0)), SS=1, edit="mask")
        e = nd.binary_dilation(m ^ nd.binary_erosion(m), iterations=max(1, int(c["line"] * c["SS"] / 2))); yy = np.mgrid[0:h, 0:w][0]
        e &= ~np.isin(c["ids"], [2, 3, 5, 6]) & (yy < c["at"]((0, 0.16, 0))[1]); d.bitmap((0, 0), Image.fromarray((e * 255).astype(np.uint8)), fill=INK)
    hero(parts, "received", overlay=line)
def full():
    save(render([q for k in range(4) for q in move(armchair(), z=-(k - 1.5) * 2.2, face="right", color="dark")], 62), "full")
def reminder():
    k = [Part(cyl(1.62, -0.55, 0.24, -0.26, -0.18), "ink", round=True), Part(cyl(1.62, -0.55, 0.04, -0.2, 1.6), "ink", round=True), Part(ext("z", disc(1.62, 1.72, 0.46), -0.62, -0.48), "white")]
    def face(d, c):
        o = lambda a, r: (1.62 + r * math.sin(a), 1.72 + r * math.cos(a), -0.48)
        for i in range(12): quad(d, c, [o(i * math.pi / 6, 0.34), o(i * math.pi / 6, 0.40)], w=1.5)
        quad(d, c, [o(-math.pi / 3, 0.22), o(0, 0), o(math.pi / 3, 0.31)], w=2.4)
    hero(stand() + armchair() + k, "reminder", overlay=face)
def last_day():
    x, z = -1.0, -0.35
    lamp = [Part(cyl(x, z, 0.2, 0, 0.06), "ink", round=True), Part(cyl(x, z, 0.035, 0, 2.42), "ink", round=True), Part(rod((x, 2.42, z), (x + 0.66, 2.42, z), 0.035), "ink", round=True), Part(cone(x + 0.66, z, 0.30, 0.12, 2.04, 2.40), "dark", round=True)]
    def moon(d, c):  # the sky is flat behind the scene, so the moon faces us
        cx, cy = c["at"]((1.25, 2.05, -1.25)); R = 0.34 * c["u"]; d.ellipse([cx - R, cy - R, cx + R, cy + R], fill=INK); k = 0.42 * R; d.ellipse([cx - R + k, cy - R - k * 0.5, cx + R + k, cy + R - k * 0.5], fill="white")
    hero(stand() + armchair() + lamp, "last-day", under=moon)
def paid():
    top, d0 = 0.98, -0.95
    desk = [Part(box(-1.5, 1.0, top - 0.1, top, d0 - 0.72, d0, 0.08), "white"), Part(box(-1.42, -1.30, 0, top - 0.1, d0 - 0.66, d0 - 0.06), "white"), Part(box(0.80, 0.92, 0, top - 0.1, d0 - 0.66, d0 - 0.06), "white")]
    scr = [q for x in (-0.86, 0.26) for q in (Part(box(x - 0.17, x + 0.17, top, top + 0.04, d0 - 0.50, d0 - 0.24), "dark"), Part(box(x - 0.04, x + 0.04, top, top + 0.25, d0 - 0.42, d0 - 0.38), "dark"), Part(ext("z", rrect(x - 0.53, x + 0.53, top + 0.2, top + 0.92, 0.05), d0 - 0.40, d0 - 0.33), "ink"))]
    def bars(d, c):
        for x in (-0.86, 0.26):
            for i, (y, b) in enumerate(((0.36, 0.1), (0.44, 0.13), (0.40, 0.09), (0.52, 0.14), (0.60, 0.11), (0.68, 0.14))):
                u, v = x - 0.38 + i * 0.152, top + y; z = d0 - 0.33; up = i != 2
                quad(d, c, [(u, v - b / 2 - 0.05, z), (u, v + b / 2 + 0.05, z)], w=0) ; p = [c["at"](q) for q in ((u, v - b / 2 - 0.05, z), (u, v + b / 2 + 0.05, z))]; col = "#FFD400" if i == 5 else "#FFFFFF"
                d.line(p, fill=col, width=int(1.1 * c["SS"])); quad(d, c, [(u - 0.045, v - b / 2, z), (u + 0.045, v - b / 2, z), (u + 0.045, v + b / 2, z), (u - 0.045, v + b / 2, z)], fill=col)
    hero(stand(1.95, 1, 0.16) + desk + scr + move(armchair(), x=0.55, z=0.42), "paid", overlay=bars)
def released():
    foot = lambda d, c: [quad(d, c, [(x0 + (x1 - x0) * t / 9 + a, 0, z0 + (z1 - z0) * t / 9 + b) for t in (k, k + 0.55)], w=1.5) for a, b in ((-1.2, 1.2),) for x0, z0, x1, z1 in ((-0.6, -0.5, 0.6, -0.5), (0.6, -0.5, 0.6, 0.6), (0.6, 0.6, -0.6, 0.6), (-0.6, 0.6, -0.6, -0.5)) for k in np.arange(0, 9, 1)]
    hero(stand(1.05, x=-1.2, z=1.2) + stand(1.05, x=1.2, z=-1.2) + move(armchair(), x=1.2, z=-1.2), "released", overlay=foot)

# --- what a seat includes
def card(parts, name, w=150, h=113, unit=60, **k): save(render(parts, unit, w, h, fit="left", margin=(1.5, 1.5), line=1.3, **k), "get-" + name)
def mentoring():
    a = 1.5; table = [Part(cyl(0, 0, 0.52, 0.66, 0.77), "white", round=True), Part(cyl(0, 0, 0.05, 0.06, 0.66), "ink", round=True), Part(cyl(0, 0, 0.30, 0, 0.06), "white", round=True)]
    parts = move(armchair(), x=-a, z=a, face="right") + move(armchair(), x=a, z=-a, color="dark") + move(table, x=0.12, z=0.12)
    save(render(parts, 72, 444, 190, margin=(1.5, 2), shadow=False), "get-mentoring")
def library():
    def book(y, c, x=0.0, z=0.0): return [Part(ext("x", rrect(-0.62 + z, 0.62 + z, y, y + 0.34, (0.17, 0, 0, 0.17)), -0.8 + x, 0.8 + x), c), Part(box(-0.74 + x, 0.801 + x, y + 0.06, y + 0.28, -0.45 + z, 0.621 + z), "white")]
    card(book(0, "dark") + book(0.35, "white", 0.02, 0.05) + book(0.70, "yellow", -0.03, -0.02), "library", unit=50)
def tools():
    bars = [(-0.56, 0.62, 0.2, 0), (-0.28, 0.74, 0.26, 0), (0.0, 0.66, 0.18, 0), (0.28, 0.84, 0.28, 0), (0.56, 1.0, 0.3, 1)]
    def ov(d, c):
        for u, v, b, y in bars:
            z = 0.06; col = "#FFD400" if y else "#FFFFFF"; d.line([c["at"]((u, v - b / 2 - 0.09, z)), c["at"]((u, v + b / 2 + 0.09, z))], fill=col, width=int(1.2 * c["SS"])); quad(d, c, [(u - 0.08, v - b / 2, z), (u + 0.08, v - b / 2, z), (u + 0.08, v + b / 2, z), (u - 0.08, v + b / 2, z)], fill=col)
    card([Part(ext("z", rrect(-0.86, 0.86, 0.3, 1.42, 0.06), -0.06, 0.06), "ink"), Part(box(-0.07, 0.07, 0.06, 0.32, -0.05, 0.05), "dark"), Part(box(-0.36, 0.36, 0, 0.06, -0.26, 0.26, 0.04), "dark"), Part(box(-0.5, 0.42, 0, 0.1, 0.62, 1.2, 0.05), "white"), Part(box(-0.5, 0.42, 0.1, 0.18, 0.62, 1.2, 0.05), "white")], "tools", unit=43, overlay=ov)
def channels():
    def bub(c, x, y, z, side):
        t = poly([(side * 0.5 - 0.16, 0.34), (side * 0.5 + 0.16, 0.34), (side * 0.5 + side * 0.16, 0.0)])
        return move([Part(ext("z", join(rrect(-0.74, 0.74, 0.3, 1.2, 0.22), t), -0.13, 0.13), c)], x, y, z)
    lock = [Part(ext("z", rrect(-0.28, 0.28, 0, 0.44, 0.06), -0.11, 0.11), "ink"), Part(ext("z", join(disc(0, 0.27, 0.06), rrect(-0.025, 0.025, 0.1, 0.27)), 0.10, 0.12), "white", line=False), Part(ext("z", cut(join(disc(0, 0.56, 0.18), rrect(-0.18, 0.18, 0.3, 0.56)), disc(0, 0.56, 0.1), rrect(-0.1, 0.1, 0.2, 0.56)), -0.045, 0.045), "dark")]
    dots = [Part(ext("z", disc(u, 0.75, 0.085), 0.12, 0.145), "ink", line=False) for u in (-0.32, 0, 0.32)]
    card(bub("dark", 0.62, 0.22, -0.62, 1) + move(bub("yellow", 0, 0, 0, -1) + dots, 0, 0, 0) + move(lock, 0.62, 0, 0.42), "channels", unit=47)
def classes():
    legs = [Part(rod((0, 0.62, 0), (0.42 * math.cos(a), 0, 0.42 * math.sin(a)), 0.03), "ink", round=True) for a in (0.1, 1.5, 3.9)]
    scr = [Part(ext("z", rrect(-0.72, 0.72, 0.72, 1.66), -0.02, 0.02), "white"), Part(box(-0.78, 0.78, 1.66, 1.75, -0.05, 0.05), "white"), Part(box(-0.78, 0.78, 0.66, 0.72, -0.04, 0.04), "white"), Part(ext("z", poly([(-0.2, 0.92), (0.3, 1.2), (-0.2, 1.48)]), 0.02, 0.03), "yellow"), Part(cyl(0, 0, 0.035, 0.5, 0.7), "ink", round=True)]
    stool = [Part(cyl(0, 0, 0.25, 0.42, 0.5), "dark", round=True)] + [Part(rod((0.13 * math.cos(a), 0.42, 0.13 * math.sin(a)), (0.2 * math.cos(a), 0.02, 0.2 * math.sin(a)), 0.03), "ink", round=True) for a in (0.8, 2.9, 5.0)]
    card(scr + legs + move(stool, 1.05, 0, 0.25), "classes", unit=44)

def seat():
    """You made it: confetti falls behind the chair. Two calm loops under five seconds; the first frame stands on its own."""
    TW, TH, N, F = 720, 480, 26, 36; rng = np.random.default_rng(5)
    parts = stand(1.1, 3, 0.2, 0.2) + armchair(); im = render(parts, U, fit="floor")
    base = im.resize((TW, TH), Image.LANCZOS); solid = np.asarray(im.convert("L")).astype(int) < 252
    lab, _ = nd.label(~solid); solid = ~(lab == lab[2, 2]); free = Image.fromarray(((~solid) * 255).astype(np.uint8)).resize((TW, TH), Image.LANCZOS)
    P = [dict(x=46 + (i + 0.5) / N * (TW - 92) + rng.uniform(-8, 8), y=rng.uniform(0, TH + 60), sw=rng.uniform(6, 20), ph=rng.uniform(0, 6.28), rot=rng.uniform(0, 6.28), tw=rng.choice([-1, 1]), c=("#FFD400", "#FFD400", "#1B1C1E", "#FFFFFF")[i % 4], s=rng.uniform(0.85, 1.2)) for i in range(N)]
    def frame(t):
        big = base.resize((TW * 2, TH * 2), Image.LANCZOS); d = ImageDraw.Draw(big)
        for q in P:
            y = (q["y"] + t * (TH + 60)) % (TH + 60) - 30; x = q["x"] + math.sin(t * 2 * math.pi + q["ph"]) * q["sw"]; r = q["rot"] + q["tw"] * t * 2 * math.pi; a, b = 10 * q["s"], 6 * q["s"] * (0.45 + 0.55 * abs(math.cos(t * 2 * math.pi + q["ph"])))
            d.polygon([((x + math.cos(r) * u - math.sin(r) * v) * 2, (y + math.sin(r) * u + math.cos(r) * v) * 2) for u, v in ((-a, -b), (a, -b), (a, b), (-a, b))], fill=q["c"], outline=INK, width=3)
        return Image.composite(big.resize((TW, TH), Image.LANCZOS), base, free)
    fr = [frame(i / F) for i in range(F)]
    if "--ruler" in sys.argv: return save(fr[0], "seat")
    both = Image.new("RGB", (TW, TH * 2)); both.paste(fr[0], (0, 0)); both.paste(fr[18], (0, TH)); pal = plate(both, 64)
    q = [f.quantize(palette=pal, dither=0) for f in fr]; q.append(q[0]); q[0].save(OUT + "seat.gif", save_all=True, append_images=q[1:], duration=70, loop=1, optimize=True, disposal=1)

ALL = dict(joined=joined, open=opened, unfinished=unfinished, received=received, seat=seat, full=full, reminder=reminder, lastday=last_day, paid=paid, released=released, mentoring=mentoring, library=library, tools=tools, channels=channels, classes=classes)
if __name__ == "__main__":
    for n in [a for a in sys.argv[1:] if a[0] != "-"] or ALL: ALL[n]()
