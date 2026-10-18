"""Make an old sheet of parchment, like an in-game treasure map, to design the city map on in Canva.

Cream paper with soft stains and grain, browning towards ragged, scorched edges.
Writes two images:
  parchment.png        the sheet; the bottom layer, behind the city art
  parchment-edges.png  the same sheet, see-through in the middle; the top layer, over the art,
                       so the art smudges away into the paper as it nears the scorched edges
Export the whole artboard from Canva as the map.

Usage: python scripts/parchment-map.py parchment.png
  --smudge 650       how far in from the edge (px) the art fades away
  --size 4000x2800   canvas size; must match MAP_SIZE in src/lib/places.ts
  --seed 7           change for a different pattern of stains
"""
import argparse
import numpy as np
from PIL import Image, ImageFilter

ap = argparse.ArgumentParser()
ap.add_argument('out')
ap.add_argument('--size', default='4000x2800')
ap.add_argument('--seed', type=int, default=7)
ap.add_argument('--smudge', type=float, default=650)
args = ap.parse_args()

W, H = map(int, args.size.split('x'))
rng = np.random.default_rng(args.seed)


def noise(scale, w=W, h=H):
    """Smooth noise in 0..1: random values on a coarse grid, blown up and blurred."""
    small = Image.fromarray((rng.random((max(2, h // scale), max(2, w // scale))) * 255).astype(np.uint8))
    big = small.resize((w, h), Image.BICUBIC).filter(ImageFilter.GaussianBlur(scale / 3))
    n = np.asarray(big, np.float32) / 255
    return (n - n.min()) / (n.max() - n.min() + 1e-6)


def edge_distance():
    """Pixels from every canvas pixel to the nearest edge."""
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    return np.minimum.reduce([xs, ys, W - 1 - xs, H - 1 - ys])


def mix(a, b, t):
    return a + (b - a) * t[..., None]


# The sheet: cream paper, mottled with big soft stains and fine grain.
paper = np.array([240, 226, 194], np.float32)
stain = np.array([206, 176, 128], np.float32)
burnt = np.array([118, 78, 40], np.float32)
char = np.array([58, 36, 20], np.float32)

mottle = 0.55 * noise(420) + 0.3 * noise(140) + 0.15 * noise(40)
sheet = mix(np.broadcast_to(paper, (H, W, 3)), stain, np.clip((mottle - 0.35) * 1.4, 0, 1) * 0.75)
sheet += ((rng.random((H, W)) - 0.5) * 10)[..., None]  # paper grain

# Browning towards the edges of the sheet, with a ragged scorched rim.
d = edge_distance()
wobble = (noise(90) - 0.5) * 70 + (noise(18) - 0.5) * 18
reach = min(W, H) * 0.22
sheet = mix(sheet, stain * 0.92, np.clip(1 - (d + wobble * 0.6) / reach, 0, 1) ** 1.6 * 0.8)
sheet = mix(sheet, burnt, np.clip(1 - (d + wobble) / 110, 0, 1) ** 1.3)
sheet = mix(sheet, char, np.clip(1 - (d + wobble * 0.7) / 28, 0, 1))

rgb = np.clip(sheet, 0, 255).astype(np.uint8)
Image.fromarray(rgb).save(args.out)
print(f'{args.out}: {W}x{H}')

# The overlay: opaque at the rim, fading to clear over --smudge px, along a slow wobble
# so the art dissolves into the paper unevenly, as if worn away by hand.
fade = d + (noise(600) - 0.5) * args.smudge * 0.5 + (noise(160) - 0.5) * args.smudge * 0.15
t = np.clip(1 - fade / args.smudge, 0, 1)
alpha = (t * t * (3 - 2 * t) * 255).astype(np.uint8)
stem, _, ext = args.out.rpartition('.')
edges = f'{stem}-edges.png'
Image.fromarray(np.dstack([rgb, alpha]), 'RGBA').save(edges)
print(f'{edges}: {W}x{H}, smudges {args.smudge:.0f}px in')
