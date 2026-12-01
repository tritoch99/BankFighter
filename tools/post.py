"""Post-process extracted frames and write js/frames.js.

usage: python3 tools/extract.py && python3 tools/post.py

- Arbie: builds <frame>_nohat variants (hat erased, hair drawn in) for every hatted
  frame, and a hatted version of the hatless throw frame.
- Green Guy: removes the dust cloud from the launch frame and finds the logo box in
  each frame (template match) so the game can un-mirror it when he faces left.
- Writes frame size, anchor x and the forward-most "tip" point used for hitboxes.
"""
import glob, json, os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.signal import fftconvolve

A, G = 'assets/arbie/', 'assets/green/'
load = lambda p: np.asarray(Image.open(p).convert('RGBA')).copy()
save = lambda a, p: Image.fromarray(a, 'RGBA').save(p)


def lum_sat(a):
    rgb = a[..., :3].astype(int)
    return rgb.mean(-1), rgb.max(-1) - rgb.min(-1)


def grey_dark(a, lim=135):
    lum, sat = lum_sat(a)
    return (a[..., 3] > 0) & (lum < lim) & (sat < 45)


def paste(dst, src, x, y):
    """alpha-composite src onto dst at (x, y), growing dst upward if y < 0"""
    pad = max(0, -y)
    if pad:
        dst = np.concatenate([np.zeros((pad, dst.shape[1], 4), np.uint8), dst])
        y += pad
    d = Image.fromarray(dst, 'RGBA')
    d.alpha_composite(Image.fromarray(src, 'RGBA'), (int(x), int(y)))
    return np.asarray(d).copy()


def hat_px(a):
    """bowler pixels: neutral grey body (hair is a warm near-black, skin is light)"""
    rgb = a[..., :3].astype(int)
    lum, sat = lum_sat(a)
    warm = (rgb[..., 0] - rgb[..., 2]) > 6
    return (a[..., 3] > 0) & (sat < 22) & (lum > 22) & (lum < 140) & ~warm


def find_hat(a):
    """bounding box of the bowler: top row, brim (bottom) row, left/right cols"""
    h = a.shape[0]
    hp = hat_px(a)[: h // 3]
    # the bowler is the biggest grey blob near the top (ignores raised fists etc.)
    lab, n = ndi.label(ndi.binary_closing(hp, iterations=2))
    main = max(range(1, n + 1), key=lambda k: (lab == k).sum())
    hat = lab == main
    ys = np.nonzero(hat.any(1))[0]
    y0 = int(ys.min())
    widths = []
    for y in range(y0, ys.max() + 1):
        xs = np.nonzero(hat[y])[0]
        widths.append((xs.max() - xs.min()) if len(xs) > 2 else 0)
    brim = y0 + int(np.argmax(widths))
    xs = np.nonzero(hat[y0:brim + 1].any(0))[0]
    return y0, brim + 2, int(xs.min()), int(xs.max())


def is_skin(a):
    rgb = a[..., :3].astype(int)
    return (rgb[..., 0] > 150) & (rgb[..., 0] - rgb[..., 2] > 35)


P = 'assets/penguin/'

# knocked-down poses must fall backwards: head on the LEFT for a right-facing fighter
for path in [A + 'down.png', G + 'fall.png', G + 'down.png', P + 'down.png']:
    Image.open(path).transpose(Image.FLIP_LEFT_RIGHT).save(path)

# ------------------------------------------------------------------ Arbie
guard = load(A + 'guard.png')
gy0, gbot, gx0, gx1 = find_hat(guard)
hat = guard[gy0:gbot + 1, gx0 - 1:gx1 + 2].copy()
hat[is_skin(hat)] = 0
save(hat, A + 'hat_upright.png')

# hair dome from the hatless throw frame
throw = load(A + 'throw.png')
rgb = throw[..., :3].astype(int)
hair = (throw[..., 3] > 40) & (rgb.mean(-1) < 70)
ty0 = int(np.argmax(hair.any(1)))
head_cols = np.nonzero(hair[ty0:ty0 + 6].any(0))[0]
hair_rows = 16
cap = throw[ty0:ty0 + hair_rows, head_cols.min() - 4:head_cols.max() + 5].copy()
cap[~hair[ty0:ty0 + hair_rows, head_cols.min() - 4:head_cols.max() + 5]] = 0
save(throw, A + 'throw_nohat.png')
# hat onto the hatless throw frame: brim covers the top of the hair
cx = (head_cols.min() + head_cols.max()) / 2
save(paste(throw, hat, cx - hat.shape[1] / 2 + 1, ty0 + 9 - hat.shape[0]), A + 'throw.png')

for name in ['guard', 'walk', 'block', 'crouch', 'cblock', 'jump', 'punch', 'cpunch', 'jpunch', 'kick', 'sweep', 'jkick']:
    a = load(A + name + '.png')
    y0, bot, x0, x1 = find_hat(a)
    k = (x1 - x0) / (gx1 - gx0)          # this frame's scale relative to the main sheet
    capk = np.asarray(Image.fromarray(cap, 'RGBA').resize(
        (max(1, round(cap.shape[1] * k)), max(1, round(cap.shape[0] * k))), Image.LANCZOS)).copy()
    b = a.copy()
    region = np.zeros(a.shape[:2], bool)
    region[max(0, y0 - 2):bot + 1, max(0, x0 - 2):x1 + 3] = True
    b[region & ~is_skin(a)] = 0
    # brim tips curl down past the brim row, and the outline sits a pixel outside the box
    tips = np.zeros(a.shape[:2], bool)
    tips[max(0, y0 - 4):bot + 3, max(0, x0 - 5):x0 + 8] = True
    tips[max(0, y0 - 4):bot + 6, x1 - 10:x1 + 8] = True
    tips[max(0, y0 - 4):y0 + 2, max(0, x0 - 5):x1 + 8] = True
    rgb = a[..., :3].astype(int)
    neutral_dark = (rgb.mean(-1) < 150) & ((rgb[..., 0] - rgb[..., 2]) < 8)
    b[tips & neutral_dark & ~is_skin(a)] = 0
    hx = (x0 + x1) / 2
    b = paste(b, capk, hx - capk.shape[1] / 2, bot + round(6 * k) - capk.shape[0])
    save(b, A + name + '_nohat.png')

# (the hit frame has no hatless variant: the bowed, tilted hat is too small to remove
# cleanly, so the game falls back to the hatless guard frame while the hat is out)

# falling / lying frames: the hat is already off his head, so just drop the loose hat
for name in ['fall', 'down']:
    a = load(A + name + '.png')
    lab, n = ndi.label(ndi.binary_dilation(a[..., 3] > 40, iterations=1))
    sizes = ndi.sum(a[..., 3] > 40, lab, range(1, n + 1))
    body = int(np.argmax(sizes)) + 1
    hp = hat_px(a)
    b = a.copy()
    for k in range(1, n + 1):
        blob = lab == k
        if k != body and hp[blob].mean() > 0.35:
            b[blob] = 0
    if name == 'down':  # this hat rests against his head (below-left after the flip)
        h, w = a.shape[:2]
        corner = np.zeros((h, w), bool); corner[int(h * 0.5):, : int(w * 0.32)] = True
        blob = ndi.binary_closing(hp & corner, iterations=2)
        lab2, n2 = ndi.label(blob)
        if n2:
            blob = lab2 == max(range(1, n2 + 1), key=lambda k: (lab2 == k).sum())
            b[ndi.binary_dilation(blob, iterations=2) & ~is_skin(a)] = 0
    save(b, A + name + '_nohat.png')

# ------------------------------------------------------------------ Green Guy
launch = load(G + 'launch.png')
rgb = launch[..., :3].astype(float)
beige = np.sqrt(((rgb - np.array([212, 198, 172])) ** 2).sum(-1)) < 60
lum, sat = lum_sat(launch)
dust = (beige | ((sat < 35) & (lum > 150))) & (np.arange(launch.shape[0])[:, None] > launch.shape[0] * 0.55)
launch[dust] = 0
# drop specks left behind
lab, n = ndi.label(launch[..., 3] > 40)
sizes = ndi.sum(launch[..., 3] > 40, lab, range(1, n + 1))
for k, sz in enumerate(sizes):
    if sz < 60:
        launch[lab == k + 1] = 0
im = Image.fromarray(launch, 'RGBA'); im.crop(im.getbbox()).save(G + 'launch.png')

# ------------------------------------------------------------------ Penguin
slide = load(P + 'slide.png')
lum, sat = lum_sat(slide)
w = slide.shape[1]
dust = (sat < 32) & (lum > 105) & (np.arange(w)[None, :] < w * 0.4)
slide[dust] = 0
lab, n = ndi.label(slide[..., 3] > 40)
sizes = ndi.sum(slide[..., 3] > 40, lab, range(1, n + 1))
for k, sz in enumerate(sizes):
    if sz < 40:
        slide[lab == k + 1] = 0
im = Image.fromarray(slide, 'RGBA'); im.crop(im.getbbox()).save(P + 'slide.png')

LOGO_REF = ('guard', [72, 86, 33, 28])


def grey(a):
    g = a[..., :3].astype(float).mean(-1)
    g[a[..., 3] < 40] = 0
    return g


ref = load(G + LOGO_REF[0] + '.png')
lx, ly, lw, lh = LOGO_REF[1]
tmpl = grey(ref)[ly:ly + lh, lx:lx + lw]
tmpl = (tmpl - tmpl.mean()) / (tmpl.std() + 1e-6)


def match_logo(a):
    img = grey(a)
    if img.shape[0] < lh or img.shape[1] < lw:
        return None
    num = fftconvolve(img, tmpl[::-1, ::-1], mode='valid')
    ones = np.ones_like(tmpl)
    s1 = fftconvolve(img, ones, mode='valid'); s2 = fftconvolve(img ** 2, ones, mode='valid')
    n = tmpl.size
    std = np.sqrt(np.maximum(s2 / n - (s1 / n) ** 2, 1e-6))
    ncc = num / (n * std)
    y, x = np.unravel_index(np.argmax(ncc), ncc.shape)
    return (float(ncc[y, x]), [int(x), int(y), lw, lh])


# ------------------------------------------------------------------ metadata
AIR = {'jump', 'jpunch', 'jkick', 'torpedo', 'launch'}
meta = {}
for ch, d in [('arbie', A), ('green', G), ('penguin', P)]:
    meta[ch] = {}
    for p in sorted(glob.glob(d + '*.png')):
        n = os.path.basename(p)[:-4]
        a = load(p); al = a[..., 3] > 40; h, w = al.shape
        e = dict(w=w, h=h)
        if n.startswith('hat'):
            e['ax'] = w / 2; meta[ch][n] = e; continue
        base = n.replace('_nohat', '')
        # anchor: median x of the torso band (robust to an extended arm/leg)
        band = al[int(h * 0.25):int(h * 0.8)]
        e['ax'] = round(float(np.median(np.nonzero(band)[1])), 1)
        ys, xs = np.nonzero(al)
        far = xs >= xs.max() - 3
        e['tip'] = [int(xs.max()) - 4, int(h - np.median(ys[far]))]
        if ch == 'green':
            m = match_logo(a)
            if m and m[0] > 0.55:
                e['logo'] = m[1]
        meta[ch][n] = e
        if base in AIR:
            e['air'] = True

with open('js/frames.js', 'w') as f:
    f.write('// Generated by tools/post.py from mascots/sheets. Do not edit by hand.\n')
    f.write('// ax = anchor x (torso centre), tip = forward-most point [x, height above bottom].\n')
    f.write('const FRAMES = ' + json.dumps(meta, indent=1) + ';\n')
for ch in meta:
    for n, e in meta[ch].items():
        print(ch, n, e)
