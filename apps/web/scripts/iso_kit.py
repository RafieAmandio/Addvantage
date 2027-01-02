"""TradeVantage isometric kit: every object lives in one 3D space seen by one exact isometric camera, so all straight edges
fall on the same ruler (vertical, or 30 degrees left and right) and every circle becomes the same ellipse. Nothing is drawn by eye.

World: x runs down-right on screen, z runs down-left, y is up. Shapes are signed distance functions; each part has a colour.
Needs numpy, scipy, pillow."""
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

C30 = np.sqrt(3) / 2
PAL = {  # top, left face, right face
    "yellow": ("#FFE45C", "#FFD400", "#E2BB00"),
    "white": ("#FFFFFF", "#F1F0EC", "#DEDDD8"),
    "dark": ("#4A4C51", "#333539", "#202124"),
    "ink": ("#26272A", "#1B1C1E", "#141517"),
}
INK = (17, 18, 20)
rgb = lambda h: np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], np.float32)

# --- 2D outlines (u right, v up)
def rrect(u0, u1, v0, v1, r=0.0):
    """Rounded rectangle; r is one radius or (bottom-left, bottom-right, top-right, top-left)."""
    r = np.broadcast_to(r, 4)
    def f(u, v):
        cu, cv, hu, hv = (u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2, (v1 - v0) / 2
        u, v = u - cu, v - cv
        R = np.where(v > 0, np.where(u > 0, r[2], r[3]), np.where(u > 0, r[1], r[0])).astype(np.float32)
        qx, qy = np.abs(u) - hu + R, np.abs(v) - hv + R
        return np.minimum(np.maximum(qx, qy), 0) + np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) - R
    return f
def disc(cu, cv, r): return lambda u, v: np.hypot(u - cu, v - cv) - r
def poly(pts):
    P = np.array(pts, np.float32)
    def f(u, v):
        d = np.full(u.shape, 1e9, np.float32); s = np.ones(u.shape, np.float32)
        for i in range(len(P)):
            a, b = P[i], P[i - 1]; ex, ey = b - a; wx, wy = u - a[0], v - a[1]
            t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1); d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
            c1, c2, c3 = v >= a[1], v < b[1], ex * wy > ey * wx; s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
        return s * np.sqrt(d)
    return f
def cut(a, *bs): return lambda u, v: np.maximum.reduce([a(u, v)] + [-b(u, v) for b in bs])
def join(*fs): return lambda u, v: np.minimum.reduce([f(u, v) for f in fs])

# --- solids
def ext(axis, f, a, b):
    """Push a 2D outline along x, y or z from a to b. Outline axes: x -> (z, y), y -> (x, z), z -> (x, y)."""
    i, (iu, iv) = {"x": (0, (2, 1)), "y": (1, (0, 2)), "z": (2, (0, 1))}[axis]
    def g(p):
        d = f(p[:, iu], p[:, iv]); w = np.abs(p[:, i] - (a + b) / 2) - (b - a) / 2
        return np.minimum(np.maximum(d, w), 0) + np.hypot(np.maximum(d, 0), np.maximum(w, 0))
    return g
def box(x0, x1, y0, y1, z0, z1, r=0.0): return ext("y", rrect(x0, x1, z0, z1, r), y0, y1)
def cyl(x, z, r, y0, y1): return ext("y", disc(x, z, r), y0, y1)
def cone(x, z, r0, r1, y0, y1):
    k = (r1 - r0) / (y1 - y0); q = 1 / np.sqrt(1 + k * k)
    return lambda p: np.maximum((np.hypot(p[:, 0] - x, p[:, 2] - z) - (r0 + k * (p[:, 1] - y0))) * q, np.abs(p[:, 1] - (y0 + y1) / 2) - (y1 - y0) / 2)
def rod(a, b, r):
    a, b = np.array(a, np.float32), np.array(b, np.float32); ba = b - a
    def g(p): pa = p - a; t = np.clip(pa @ ba / (ba @ ba), 0, 1); return np.linalg.norm(pa - t[:, None] * ba, axis=1) - r
    return g
def ball(c, r): return lambda p: np.linalg.norm(p - np.array(c, np.float32), axis=1) - r
def lathe(prof, k=0.6):
    """prof(y) -> radius, turned around the y axis."""
    return lambda p: (np.hypot(p[:, 0], p[:, 2]) - prof(p[:, 1])) * k

class Part:
    def __init__(s, f, color, line=True, round=False): s.f, s.color, s.line, s.round = f, color, line, round
def move(parts, x=0, y=0, z=0, face="left", color=None):
    """Place parts. face='right' mirrors them across the ruler, so a chair looks down-right instead of down-left."""
    o = np.array([x, y, z], np.float32)
    def w(f): return (lambda p: f((p - o)[:, ::-1])) if face == "right" else (lambda p: f(p - o))
    return [Part(w(q.f), color if color and q.color == "yellow" else q.color, q.line, q.round) for q in parts]

project = lambda p: ((p[..., 0] - p[..., 2]) * C30, (p[..., 0] + p[..., 2]) / 2 - p[..., 1])

def render(parts, unit, W=480, H=320, origin=None, SS=4, shadow=True, line=1.5, overlay=None, under=None, edit=None, fit=None, margin=(24, 24), extra=()):
    """unit: screen px for one world unit. origin: where world (0,0,0) lands; None centres the drawing. Returns an RGB image at 2x."""
    if origin is None:
        # Measure the whole object on a canvas far bigger than the picture, then shrink it until it fits with its margins. Nothing can be cut.
        m = render(parts, 40, 800, 800, (400, 400), SS=1, edit="mask"); ys, xs = np.where(m); assert xs.min() > 0 and ys.min() > 0 and xs.max() < 799 and ys.max() < 799
        ex = [project(np.array(e, float)) for e in extra]; lo = lambda a, k: min([a.min() - 400] + [e[k] * 40 for e in ex]) / 40; hi = lambda a, k: max([a.max() + 1 - 400] + [e[k] * 40 for e in ex]) / 40
        x0, x1, y0, y1 = lo(xs, 0), hi(xs, 0), lo(ys, 1), hi(ys, 1); mx, my = margin
        unit = min(unit, (W - 2 * mx) / (x1 - x0), (H - 2 * my) / (y1 - y0))
        oy = H - my - y1 * unit if fit == "floor" or fit == "left" else H / 2 - (y0 + y1) / 2 * unit
        origin = (mx - x0 * unit if fit == "left" else W / 2 - (x0 + x1) / 2 * unit, oy)
    w, h = W * SS, H * SS; u = unit * SS; ox, oy = origin[0] * SS, origin[1] * SS
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); sx = (xx + 0.5 - ox) / u; sy = (yy + 0.5 - oy) / u
    a, b = sx / C30, 2 * sy; base = np.stack([(a + b) / 2, np.zeros_like(a), (b - a) / 2], -1).reshape(-1, 3); d = np.float32(1 / np.sqrt(3)); T0 = 9.0
    N = len(base); t = np.zeros(N, np.float32); live = np.arange(N); hit = np.zeros(N, bool); eps = 0.35 / u
    dist = lambda p: np.minimum.reduce([q.f(p) for q in parts])
    for _ in range(140):
        p = base[live] + (T0 - t[live])[:, None] * d; r = dist(p).astype(np.float32); t[live] += r * 0.97; done = r < eps; hit[live[done]] = True
        live = live[~done & (t[live] < 18)]
        if not len(live): break
    if edit == "mask": return hit.reshape(h, w)
    ix = np.where(hit)[0]; P = base[ix] + (T0 - t[ix])[:, None] * d; ids = np.stack([q.f(P) for q in parts], 1).argmin(1); n = np.zeros_like(P); e = 1.2 / u
    for k, q in enumerate(parts):
        m = ids == k
        if m.any():
            for ax in range(3): o = np.zeros(3, np.float32); o[ax] = e; n[m, ax] = q.f(P[m] + o) - q.f(P[m] - o)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
    col = np.full((N, 3), 255, np.float32); tone = np.where(n[:, 1] > 0.62, 0, np.where(n[:, 2] >= n[:, 0], 1, 2))
    for k, q in enumerate(parts):
        m = ids == k; tt = np.where(tone[m] == 0, 0, 1) if q.round else tone[m]; col[ix[m]] = np.array([rgb(c) for c in PAL[q.color]])[tt]
    if shadow:
        L = np.array([-0.55, 1.0, 0.12], np.float32); L /= np.linalg.norm(L); s = np.where((n[:, 1] > 0.9) & np.isin(ids, [k for k, q in enumerate(parts) if q.color == "white"]))[0]
        q0 = P[s] + n[s] * 0.01; tt = np.full(len(s), 0.02, np.float32); act = np.arange(len(s)); blk = np.zeros(len(s), bool)
        for _ in range(200):
            r = dist(q0[act] + tt[act][:, None] * L); blk[act[r < 0.002]] = True; tt[act] += np.maximum(r, 0.006); act = act[(r >= 0.002) & (tt[act] < 4)]
            if not len(act): break
        col[ix[s[blk]]] = rgb("#E3E2DD")
    I = np.full(N, -1); I[ix] = ids; I = I.reshape(h, w); D = np.full(N, 99, np.float32); D[ix] = t[ix]; D = D.reshape(h, w); NN = np.zeros((N, 3), np.float32); NN[ix] = n; NN = NN.reshape(h, w, 3)
    TP = np.zeros(N, bool); TP[ix] = tone == 0; TP = TP.reshape(h, w); RD = np.isin(I, [k for k, q in enumerate(parts) if q.round])
    ed = np.zeros((h, w), bool); nol = np.isin(I, [k for k, q in enumerate(parts) if not q.line])
    for ax in (0, 1):
        sl = [slice(None)] * 2; sl2 = list(sl); sl[ax] = slice(1, None); sl2[ax] = slice(None, -1); sl, sl2 = tuple(sl), tuple(sl2)
        k = (I[sl] != I[sl2]) | ((NN[sl] * NN[sl2]).sum(-1) < 0.92) | (np.abs(D[sl] - D[sl2]) > 0.06 + 6 / u) | (RD[sl] & RD[sl2] & (TP[sl] != TP[sl2]))
        k &= ~((I[sl] < 0) & (I[sl2] < 0)) & ~(nol[sl] | nol[sl2]); ed[sl] |= k
    r = line * SS / 2; g = int(np.ceil(r)); yk, xk = np.mgrid[-g : g + 1, -g : g + 1]; ed = nd.binary_dilation(ed, yk**2 + xk**2 <= r * r)
    img = col.reshape(h, w, 3)
    at = lambda q: tuple((np.array(project(np.array(q, float))) * u + (ox, oy)).tolist())
    ctx = dict(img=img, edge=ed, ids=I, at=at, u=u, SS=SS, xx=xx, yy=yy, line=line)
    if edit: edit(ctx)
    img, ed = ctx["img"], ctx["edge"]; img[ed] = INK
    im = Image.fromarray(img.astype(np.uint8))
    if overlay: overlay(ImageDraw.Draw(im), ctx)
    if under:
        bg = Image.new("RGB", im.size, "white"); under(ImageDraw.Draw(bg), ctx); m = Image.fromarray((((I >= 0) | ed) * 255).astype(np.uint8)); bg.paste(im, (0, 0), m); im = bg
    return im.resize((W * 2, H * 2), Image.LANCZOS)

def ruler(im, step=40):
    """The check: 30 degree and vertical guides over a picture. Every straight edge must run along one of them."""
    im = im.convert("RGB"); g = im.copy(); d = ImageDraw.Draw(g); W, H = im.size; k = 1 / np.sqrt(3)
    for c in range(-int(W * k) - step, H + int(W * k) + step, step):
        d.line([(0, c), (W, c + W * k)], fill="#FF3B6B"); d.line([(0, c), (W, c - W * k)], fill="#2F7BFF")
    for x in range(0, W, step * 2): d.line([(x, 0), (x, H)], fill="#19B36B")
    return Image.blend(im, g, 0.55)

# --- things used in more than one picture
def armchair(color="yellow"):
    """The one chair. 1.5 wide, looks down-left, feet on y=0."""
    arm = rrect(-0.74, 0.70, 0.30, 1.02, (0.05, 0.10, 0.30, 0.08))
    legs = [Part(cone(x, z, 0.035, 0.06, 0, 0.34), "ink", round=True) for x in (-0.60, 0.60) for z in (-0.48, 0.55)]
    return legs + [
        Part(ext("z", rrect(-0.53, 0.53, 0.42, 1.62, (0, 0, 0.24, 0.24)), -0.74, -0.40), color),
        Part(ext("x", rrect(-0.42, 0.64, 0.30, 0.76, (0, 0.08, 0.14, 0)), -0.53, 0.53), color),
        Part(ext("x", arm, -0.76, -0.53), color),
        Part(ext("x", arm, 0.53, 0.76), color),
    ]
def stand(r=1.22, n=2, h=0.13, step=0.17, x=0, z=0):
    """Round plinth, top step at y=0."""
    return [Part(cyl(x, z, r + k * step, -(k + 1) * h, -k * h), "white", round=True) for k in range(n)]
