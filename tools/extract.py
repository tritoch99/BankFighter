"""Cut individual sprite frames out of a flat-background sprite sheet.

usage: python3 tools/extract.py
Reads mascots/sheets/<char>_sheet.webp, writes assets/<char>/<frame>.png (raw cut-outs).
Frame names are assigned in reading order (top-to-bottom rows, left-to-right).
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SHEETS = {
    'arbie': ['guard', 'walk', 'block', 'crouch', 'cblock', 'jump',
              'hatgrab', 'throw', 'hat', 'punch', 'cpunch', 'jpunch',
              'kick', 'sweep', 'jkick'],
    'green': ['guard', 'walk', 'block', 'crouch', 'cblock', 'jump',
              'launch', 'torpedo', 'punch', 'cpunch', 'jpunch',
              'kick', 'sweep', 'jkick'],
}


def extract(ch, names):
    rgb = np.asarray(Image.open(f'mascots/sheets/{ch}_sheet.webp').convert('RGB')).astype(np.float32)
    bg = np.median(np.concatenate([rgb[:4].reshape(-1, 3), rgb[-4:].reshape(-1, 3)]), axis=0)
    d = np.sqrt(((rgb - bg) ** 2).sum(-1))
    alpha = np.clip((d - 26) / 34, 0, 1)
    fg = ndi.binary_opening(alpha > 0.5, iterations=1)
    lab, n = ndi.label(ndi.binary_dilation(fg, iterations=3))
    objs = ndi.find_objects(lab)
    sizes = ndi.sum(fg, lab, range(1, n + 1))
    bodies = [i for i in range(n) if sizes[i] > 6000]

    def gap(i, j):  # bbox gap between components
        a, b = objs[i], objs[j]
        dy = max(0, max(a[0].start, b[0].start) - min(a[0].stop, b[0].stop))
        dx = max(0, max(a[1].start, b[1].start) - min(a[1].stop, b[1].stop))
        return max(dx, dy)

    groups = {b: [b] for b in bodies}
    for i in range(n):
        if i in groups or sizes[i] < 30:
            continue
        near = min(bodies, key=lambda b: gap(i, b))
        if sizes[i] > 1500 and gap(i, near) > 25:
            groups[i] = [i]            # stand-alone frame (e.g. the thrown hat)
        elif gap(i, near) < 45:
            groups[near].append(i)
    frames = []
    for key, members in groups.items():
        ys = [objs[m][0] for m in members]; xs = [objs[m][1] for m in members]
        y0, y1 = min(s.start for s in ys), max(s.stop for s in ys)
        x0, x1 = min(s.start for s in xs), max(s.stop for s in xs)
        frames.append((y0, y1, x0, x1, members))
    # reading order: cluster rows by vertical centre
    frames.sort(key=lambda f: (f[0] + f[1]) / 2)
    rows, cur = [], [frames[0]]
    for f in frames[1:]:
        if (f[0] + f[1]) / 2 - (cur[-1][0] + cur[-1][1]) / 2 > 120:
            rows.append(cur); cur = [f]
        else:
            cur.append(f)
    rows.append(cur)
    ordered = [f for r in rows for f in sorted(r, key=lambda f: f[2])]
    assert len(ordered) == len(names), f'{ch}: found {len(ordered)} frames, expected {len(names)}'

    # un-blend the background colour out of anti-aliased edge pixels
    a3 = np.maximum(alpha, 1e-3)[..., None]
    col = np.clip((rgb - (1 - a3) * bg) / a3, 0, 255)
    os.makedirs(f'assets/{ch}', exist_ok=True)
    for name, (y0, y1, x0, x1, members) in zip(names, ordered):
        m = np.isin(lab[y0:y1, x0:x1], [k + 1 for k in members]) & (alpha[y0:y1, x0:x1] > 0)
        a = (alpha[y0:y1, x0:x1] * m * 255).astype(np.uint8)
        a[a < 20] = 0
        img = Image.fromarray(np.dstack([col[y0:y1, x0:x1].astype(np.uint8), a]), 'RGBA')
        img = img.crop(img.getbbox())
        img.save(f'assets/{ch}/{name}.png')
        print(ch, name, img.size)


if __name__ == '__main__':
    for ch, names in SHEETS.items():
        for f in os.listdir(f'assets/{ch}') if os.path.isdir(f'assets/{ch}') else []:
            os.remove(f'assets/{ch}/{f}')
        extract(ch, names)
