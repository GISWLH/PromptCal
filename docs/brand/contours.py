# Topographic contour lines for the header: a soft "hill" under the paper + fbm noise.
import json, sys
import numpy as np
from scipy.ndimage import gaussian_filter
from skimage.measure import find_contours, approximate_polygon

W, H = int(sys.argv[1]), int(sys.argv[2])
cx, cy = float(sys.argv[3]), float(sys.argv[4])
out = sys.argv[5]
levels = int(sys.argv[6]) if len(sys.argv) > 6 else 16
seed = int(sys.argv[7]) if len(sys.argv) > 7 else 7
s = 2  # work at half resolution
w, h = W // s, H // s
rng = np.random.default_rng(seed)
yy, xx = np.mgrid[0:h, 0:w].astype(float)
field = np.zeros((h, w))
for sigma, amp in [(48, 1.0), (24, 0.45), (12, 0.18)]:
    n = gaussian_filter(rng.standard_normal((h, w)), sigma, mode='wrap')
    field += amp * n / n.std()
d = np.hypot((xx - cx / s) / 1.0, (yy - cy / s) / 0.8)
field = field * 0.38 + 3.2 * np.exp(-(d / (min(w, h) * 0.75)) ** 1.6)
lo, hi = np.percentile(field, 4), np.percentile(field, 99.5)
paths = []
for i, lv in enumerate(np.linspace(lo, hi, levels)):
    for c in find_contours(field, lv):
        if len(c) < 12:
            continue
        per = float(np.sum(np.hypot(*np.diff(c, axis=0).T))) * s
        closed = bool(np.allclose(c[0], c[-1]))
        if closed and per < 260:
            continue
        c = approximate_polygon(c, tolerance=0.35)
        pts = [[round(float(p[1]) * s, 1), round(float(p[0]) * s, 1)] for p in c]
        paths.append({'level': i, 'pts': pts, 'closed': bool(np.allclose(c[0], c[-1]))})
json.dump({'W': W, 'H': H, 'levels': levels, 'paths': paths}, open(out, 'w'))
print(len(paths), 'paths')
