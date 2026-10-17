"""Turn hand-drawn strokes into clean, even lines.

Takes the output of flatten-canva-svg.py, where every pen stroke is a thin filled
outline whose width wobbles. For each stroke it finds the two tips, walks both sides
of the outline to get the centre line, straightens the jitter, and redraws it as a
real stroke of one width (per colour), so line weight can be changed afterwards.

Usage: python scripts/even-strokes.py public/map/casino.svg public/map/casino-clean.svg
  --tolerance 0.8   how far (in SVG units) a point may stray before it's kept as a corner
  --width 1.6       force one stroke width for every colour (default: each colour's median)
"""
import argparse, re
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument('src'); ap.add_argument('out')
ap.add_argument('--tolerance', type=float, default=0.8)
ap.add_argument('--width', type=float)
args = ap.parse_args()

svg = open(args.src, encoding='utf-8').read()
view_box = re.search(r'viewBox="([^"]+)"', svg).group(1)
NUM = re.compile(r'-?\d*\.?\d+(?:e-?\d+)?')


def polyline(d):
    """Absolute M/L/C/Z path to a dense point list."""
    pts, cur = [], None
    for cmd, body in re.findall(r'([MLCZ])([^MLCZ]*)', d):
        v = list(map(float, NUM.findall(body)))
        if cmd in 'ML':
            for i in range(0, len(v), 2):
                cur = np.array(v[i:i + 2]); pts.append(cur)
        elif cmd == 'C':
            for i in range(0, len(v), 6):
                p1, p2, p3 = (np.array(v[i + k:i + k + 2]) for k in (0, 2, 4))
                for t in np.linspace(0, 1, 9)[1:]:
                    pts.append((1 - t) ** 3 * cur + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3 * p3)
                cur = p3
    return np.array(pts)


def resample(p, n, closed=False):
    if closed: p = np.vstack([p, p[:1]])
    seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    t = np.linspace(0, seg[-1], n, endpoint=not closed)
    return np.c_[np.interp(t, seg, p[:, 0]), np.interp(t, seg, p[:, 1])], seg[-1]


def centreline(outline):
    """Split a thin closed outline at its two U-turns and average the two sides."""
    n = 400
    loop, perimeter = resample(outline, n, closed=True)
    # Rough stroke width: area / half the perimeter.
    x, y = loop[:, 0], loop[:, 1]
    width = abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2 / (perimeter / 2)
    # Pair every outline point with the nearest point across the stroke (not just its neighbours along the outline).
    # Mid-stroke that partner is about half the outline away; at a tip the two sides meet, so it's close by.
    # A sharp corner doesn't fool this, because its partner is still across the stroke.
    idx = np.arange(n)
    along = np.minimum((idx[:, None] - idx[None, :]) % n, (idx[None, :] - idx[:, None]) % n)
    dist = np.linalg.norm(loop[:, None] - loop[None, :], axis=2)
    step = perimeter / n
    dist[along * step < width * 3] = np.inf
    partner = np.argmin(dist, axis=1)
    gap = along[idx, partner].astype(float)
    a = int(np.argmin(gap))
    from_a = along[a]
    b = int(np.argmin(np.where(from_a > n // 4, gap, np.inf)))
    side1 = np.roll(loop, -a, axis=0)[: (b - a) % n + 1]
    side2 = np.roll(loop, -b, axis=0)[: (a - b) % n + 1][::-1]
    m = max(len(side1), len(side2))
    s1, _ = resample(side1, m)
    s2, _ = resample(side2, m)
    mid = (s1 + s2) / 2
    w = float(np.median(np.linalg.norm(s1 - s2, axis=1)))
    return mid, w


def simplify(p, eps):
    """Ramer-Douglas-Peucker: keep only the points that matter for the shape."""
    if len(p) < 3: return p
    a, b = p[0], p[-1]
    ab = b - a
    if np.allclose(ab, 0):
        d = np.linalg.norm(p - a, axis=1)
    else:
        d = np.abs(ab[0] * (p[:, 1] - a[1]) - ab[1] * (p[:, 0] - a[0])) / np.linalg.norm(ab)
    i = int(np.argmax(d))
    if d[i] <= eps: return np.array([a, b])
    return np.vstack([simplify(p[: i + 1], eps)[:-1], simplify(p[i:], eps)])


def smooth(p, passes=2):
    """Light moving average that keeps both ends fixed, to take out hand jitter before simplifying."""
    for _ in range(passes):
        if len(p) < 3: break
        p = np.vstack([p[:1], (p[:-2] + p[1:-1] * 2 + p[2:]) / 4, p[-1:]])
    return p


layers = []
for colour, body in re.findall(r'<g[^>]*\bfill="([^"]+)"[^>]*>(.*?)</g>', svg, re.S):
    lines, widths = [], []
    for d in re.findall(r' d="([^"]+)"', body):
        pts = polyline(d)
        if len(pts) < 4: continue
        mid, w = centreline(pts)
        lines.append(simplify(smooth(mid), args.tolerance))
        widths.append(w)
    layers.append((colour, lines, args.width or float(np.median(widths))))

fmt = lambda v: f'{v:.2f}'.rstrip('0').rstrip('.')
out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view_box}">']
for colour, lines, w in layers:
    out.append(f'<g fill="none" stroke="{colour}" stroke-width="{fmt(w)}" stroke-linecap="round" stroke-linejoin="round">')
    for p in lines:
        out.append('<path d="M' + ' L'.join(f'{fmt(x)} {fmt(y)}' for x, y in p) + '"/>')
    out.append('</g>')
out.append('</svg>')
open(args.out, 'w', encoding='utf-8', newline='\n').write('\n'.join(out))
print(', '.join(f'{c}: {len(l)} lines, width {fmt(w)}' for c, l, w in layers))
