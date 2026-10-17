"""Flatten a Canva SVG export into plain paths, one <g> per colour.

Canva draws each stroke as a huge coloured rect clipped by the stroke's outline,
nested several clips deep. This keeps just the outlines, drops the white page,
and groups them by colour so each colour can be styled or toggled as a layer.

Usage: python scripts/flatten-canva-svg.py ~/Downloads/casino.svg public/map/casino.svg
"""
import re, sys, xml.etree.ElementTree as ET
NS = '{http://www.w3.org/2000/svg}'
src, out = sys.argv[1], sys.argv[2]
tree = ET.parse(src); root = tree.getroot()
clips = {}
for cp in root.iter(NS + 'clipPath'):
    kids = list(cp)
    clips[cp.get('id')] = kids
NUM = re.compile(r'-?\d*\.?\d+(?:e-?\d+)?')

def clip_shape(cid):
    kids = clips[cid]
    if len(kids) != 1: return ('multi', kids)
    k = kids[0]
    if k.tag == NS + 'rect':
        x, y, w, h = (float(k.get(a, 0)) for a in 'x y width height'.split())
        return ('box', (x, y, x + w, y + h))
    d = k.get('d', '')
    cmds = re.findall(r'[A-Za-z]', d)
    nums = list(map(float, NUM.findall(d)))
    if set(cmds) <= set('MLZ') and len(nums) <= 12:
        xs, ys = nums[0::2], nums[1::2]
        if all(x in (min(xs), max(xs)) for x in xs) and all(y in (min(ys), max(ys)) for y in ys):
            return ('box', (min(xs), min(ys), max(xs), max(ys)))
    return ('path', k)

def translate(m):
    if not m: return (0.0, 0.0)
    v = list(map(float, NUM.findall(m)))
    assert v[:4] == [1, 0, 0, 1], m
    return (v[4], v[5])

stats = {'leaves': 0, 'complex': {}}
paths = []
def walk(el, tx, ty, chain):
    t = el.get('transform')
    if t:
        dx, dy = translate(t); tx += dx; ty += dy
    c = el.get('clip-path')
    if c:
        chain = chain + [(c[5:-1], tx, ty)]
    if el.tag in (NS + 'rect', NS + 'path') and el.get('fill') not in (None, '#ffffff'):
        stats['leaves'] += 1
        comp = [(clip_shape(i), x, y) for i, x, y in chain]
        cx = [c for c in comp if c[0][0] == 'path']
        stats['complex'][len(cx)] = stats['complex'].get(len(cx), 0) + 1
        boxes = [(b[1][0] + x, b[1][1] + y, b[1][2] + x, b[1][3] + y) for b, x, y in comp if b[0] == 'box']
        box = (max(b[0] for b in boxes), max(b[1] for b in boxes), min(b[2] for b in boxes), min(b[3] for b in boxes)) if boxes else None
        for (_, k), x, y in cx[-1:]:  # Canva repeats the same outline at each nesting level
            paths.append((el.get('fill'), k.get('d'), x, y, k.get('clip-rule') or k.get('fill-rule'), box))
        return
    for ch in el:
        if ch.tag != NS + 'defs': walk(ch, tx, ty, chain)

walk(root, 0.0, 0.0, [])

def shift(d, x, y):
    toks = re.findall(r'[A-Za-z]|' + NUM.pattern, d)
    o, i, cmd = [], 0, None
    is_x = True
    for tk in toks:
        if tk.isalpha():
            cmd = tk; o.append(tk); is_x = True; continue
        v = float(tk)
        if cmd.isupper() and cmd != 'Z':
            v += x if is_x else y
        is_x = not is_x
        o.append(f'{v:.2f}'.rstrip('0').rstrip('.'))
    return ' '.join(o)

vb = root.get('viewBox')
layers = {}
for fill, d, x, y, rule, box in paths:
    attrs = ' fill-rule="evenodd"' if rule == 'evenodd' else ''
    layers.setdefault(fill, []).append(f'<path{attrs} d="{shift(d, x, y)}"/>')
lines = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}">']
for fill, ps in layers.items():
    lines += [f'<g fill="{fill}">', *ps, '</g>']
lines.append('</svg>')
open(out, 'w', encoding='utf-8', newline='\n').write('\n'.join(lines))
print(f'{len(paths)} paths in {len(layers)} colours: ' + ', '.join(f'{f} x{len(p)}' for f, p in layers.items()))
