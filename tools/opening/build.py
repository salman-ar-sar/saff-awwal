"""Draws the opening's lettering and works out when the pen reaches each point of it.

Writes assets/opening.png, a grey picture in two halves: on the left how much ink is at each point, on the right when it
is written. The app's shader reads both (src/opening/shader.ts). Also writes lettering.svg, for people to look at.
"""
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, uniform_filter
from skimage.graph import MCP_Geometric
from lettering import *

HERE = os.path.dirname(os.path.abspath(__file__)); APP = os.path.join(HERE, '../..')
# Each word: scale, right edge, baseline (points), start and length of its letters (ms).
# Stepped: every word starts lower and further on than the last, as calligraphers set a line in a tall space.
PLACE = [(.118, 366, 120, 120, 560), (.118, 320, 228, 640, 760), (.118, 262, 344, 1400, 640), (.118, 205, 462, 2000, 760)]
R, SS, PAD = 4, 2, 4  # pixels per point, oversampling, empty edge in points

inks = [f for w in WORDS for f in w]
def place(word, s, right, base):
    x1 = box(word)[2]
    return lambda x, y: (right + (x - x1) * s, base - y * s)
fs = [place(w, *p[:3]) for w, p in zip(WORDS, PLACE)]
pts = [f(x, y) for w, f in zip(WORDS, fs) for x, y in ((box(w)[0], box(w)[1]), (box(w)[2], box(w)[3]))]
X0 = int(min(p[0] for p in pts)) - PAD; Y0 = int(min(p[1] for p in pts)) - PAD
W = int(max(p[0] for p in pts)) + 1 + PAD - X0; H = int(max(p[1] for p in pts)) + 1 + PAD - Y0
K = R * SS; cov = np.zeros((H * K, W * K), bool); when = np.full(cov.shape, np.inf); end = 0; svg = ''
for word, f, (_, _, _, t0, dur) in zip(WORDS, fs, PLACE):
    for kind, start, length in (('b', t0, dur), ('d', t0 + dur * .66, dur * .35), ('m', t0 + dur * .74, dur * .55)):  # letters, dots, vowels
        strokes = []
        for k, g in word:
            if k != kind: continue
            im = Image.new('1', (W * K, H * K)); draw = ImageDraw.Draw(im)
            px = lambda ring: [((a - X0) * K, (b - Y0) * K) for a, b in (f(*c) for c in ring.coords)]
            for p in (g.geoms if hasattr(g, 'geoms') else [g]):
                draw.polygon(px(p.exterior), fill=1)
                for h in p.interiors: draw.polygon(px(h), fill=0)
            m = np.array(im); ys, xs = np.nonzero(m); y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1; c = m[y0:y1, x0:x1]
            yy, xx = np.nonzero(c)
            is_fa = kind == 'b' and abs((g.bounds[2] - g.bounds[0]) - (FA.bounds[2] - FA.bounds[0])) < 1
            # The pen starts at the top of a letter, at the head of the fa, and at the right end of a mark.
            i = (xx - abs(yy - c.shape[0] * .62) * .3).argmax() if is_fa else (-yy).argmax() if kind == 'b' else (xx - yy * .2).argmax()
            dist, _ = MCP_Geometric(np.where(c, 1., -1)).find_costs([(yy[i], xx[i])])
            far = dist[c & np.isfinite(dist)].max(); dist[c & ~np.isfinite(dist)] = far
            strokes.append((y0, x0, c, dist, far, -g.bounds[2])); svg += f'<path d="{path(g, f)}"/>'
        if kind != 'b': strokes.sort(key=lambda q: q[5])
        share = [q[4] ** .8 + 25 for q in strokes]; at = start
        for (yo, xo, c, dist, far, _), q in zip(strokes, share):
            u = length * q / sum(share); part = when[yo:yo + c.shape[0], xo:xo + c.shape[1]]
            part[c] = np.minimum(part[c], at + u * .97 * dist[c] / far); cov[yo:yo + c.shape[0], xo:xo + c.shape[1]] |= c
            at += u; end = max(end, at)
# Points without ink take the time of the nearest ink, so edges stay smooth when the phone scales the picture.
iy, ix = distance_transform_edt(~cov, return_distances=False, return_indices=True); when = when[iy, ix]
shrink = lambda a: a.reshape(H * R, SS, W * R, SS).mean((1, 3))
ink = shrink(cov.astype(float)); time = shrink(when) / end
grey = (np.hstack([ink, time]) * 255).round().astype(np.uint8)
out = os.path.join(APP, 'assets/opening.png'); Image.fromarray(grey, 'L').save(out, optimize=True)
open(os.path.join(HERE, 'lettering.svg'), 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{X0} {Y0} {W} {H}" fill="#4E1423" fill-rule="evenodd">{svg}</svg>\n')
open(os.path.join(APP, 'src/opening/art.generated.ts'), 'w').write(f'''// Written by tools/opening/build.py. Do not edit.
/** The lettering's size in points, and the picture's pixels to a point. */
export const ART = {{ width: {W}, height: {H}, pixels: {R} }} as const;
''')
print(W, H, round(end), grey.shape, os.path.getsize(out) // 1024, 'KB')
