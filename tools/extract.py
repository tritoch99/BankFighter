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
    'penguin': ['guard', 'walk', 'block', 'crouch', 'cblock', 'jump',
                'slide', 'squawk', 'punch', 'cpunch', 'jpunch',
                'kick', 'sweep', 'jkick', 'down'],
    'battles': ['guard', 'walk', 'block', 'crouch', 'cblock', 'jump',
                'punch', 'cpunch', 'jpunch', 'kick', 'sweep', 'jkick',
                'hit', 'down', 'charge1', 'charge2'],
}

# Hit / knockdown poses come from a labelled screenshot, so they're cropped by hand:
# (character, frame, box x0, y0, x1, y1) in mascots/sheets/knockdowns.png
KNOCKDOWNS = [
    ('arbie', 'hit', 28, 18, 120, 157),
    ('arbie', 'fall', 148, 12, 332, 126),
    ('arbie', 'down', 330, 84, 521, 161),
    ('green', 'hit', 36, 212, 133, 352),
    ('green', 'fall', 160, 210, 336, 326),
    ('green', 'down', 338, 272, 519, 350),
]

# Second labelled sheet that fills in the remaining poses (mascots/sheets/gapfill.webp)
GAPFILL = [
    ('arbie', 'air', 16, 40, 342, 264),
    ('arbie', 'victory', 348, 24, 522, 354),
    ('arbie', 'dazed', 546, 46, 737, 356),
    ('battles', 'fall', 734, 96, 968, 320),
    ('battles', 'victory', 972, 12, 1170, 354),
    ('battles', 'dazed', 1182, 60, 1358, 354),
    ('green', 'dazed', 66, 398, 276, 716),
    ('penguin', 'hit', 388, 438, 616, 716),
    ('penguin', 'hitlow', 724, 508, 1046, 702),
    ('penguin', 'dazed', 1116, 438, 1325, 716),
]

# Sheets cut by box: poses sit close together (MS's finisher briefcase floats on its own,
# Scotta's sheet has labels touching the poses), so each frame is every blob whose centre
# falls inside its box, clipped to the box: (sheet, frame, x0, y0, x1, y1)
MS = [
    ('ms_sheet1', 'crouch', 255, 315, 445, 500),
    ('ms_sheet1', 'uprise', 450, 110, 710, 498),
    ('ms_sheet1', 'upeak', 715, 25, 965, 420),
    ('ms_sheet1', 'guard', 965, 232, 1124, 503),
    ('ms_sheet1', 'hit', 40, 505, 218, 760),
    ('ms_sheet1', 'fall', 252, 505, 520, 724),
    ('ms_sheet1', 'down', 575, 664, 880, 765),
    ('ms_sheet1', 'dazed', 965, 505, 1110, 760),
    ('ms_sheet1', 'victory', 1180, 490, 1330, 762),
    ('ms_sheet2', 'summon', 46, 18, 211, 260),
    ('ms_sheet2', 'case_flash', 211, 30, 346, 190),
    ('ms_sheet2', 'caseready', 350, 18, 522, 262),
    ('ms_sheet2', 'punch', 30, 262, 245, 505),
    ('ms_sheet2', 'cpunch', 250, 285, 505, 505),
    ('ms_sheet2', 'swing', 515, 180, 885, 505),
    ('ms_sheet2', 'burst', 886, 230, 1172, 505),
    ('ms_sheet3', 'walk', 240, 15, 395, 262),
    ('ms_sheet3', 'kneeup', 240, 262, 400, 505),
    ('ms_sheet3', 'kick', 690, 262, 905, 505),
    ('ms_sheet3', 'sweep', 905, 300, 1120, 505),
    ('ms_sheet3', 'jkick', 1130, 255, 1365, 505),
    ('ms_sheet3', 'jump', 1170, 10, 1345, 262),
    ('ms_sheet2', 'block', 1125, 500, 1300, 762),
]


SCOTTA = [('scotta_sheet', n, x0, y0, x1, y1) for n, x0, y0, x1, y1 in [
    ('guard', 40, 0, 250, 262), ('walk', 270, 0, 450, 262), ('block', 480, 0, 690, 262),
    ('crouch', 710, 0, 940, 262), ('cblock', 950, 0, 1140, 262), ('jump', 1150, 0, 1360, 252),
    ('punch', 30, 262, 250, 505), ('cpunch', 250, 262, 485, 505), ('jpunch', 485, 255, 700, 505),
    ('kick', 700, 255, 920, 505), ('sweep', 920, 262, 1145, 505), ('jkick', 1150, 250, 1360, 505),
    ('claw', 15, 505, 305, 726), ('hit', 310, 505, 505, 735), ('fall', 495, 505, 735, 700),
    ('down', 735, 560, 960, 722), ('dazed', 975, 505, 1125, 732), ('victory', 1145, 495, 1355, 736),
]]


def extract_boxed(ch, items):
    os.makedirs(f'assets/{ch}', exist_ok=True)
    for sheet in sorted({m[0] for m in items}):
        rgb = np.asarray(Image.open(f'mascots/sheets/{sheet}.webp').convert('RGB')).astype(np.float32)
        bg = np.median(np.concatenate([rgb[:4].reshape(-1, 3), rgb[-4:].reshape(-1, 3)]), axis=0)
        d = np.sqrt(((rgb - bg) ** 2).sum(-1))
        alpha = np.clip((d - 26) / 34, 0, 1)
        fg = ndi.binary_opening(alpha > 0.5, iterations=1)
        lab, n = ndi.label(ndi.binary_dilation(fg, iterations=3))
        objs = ndi.find_objects(lab)
        sizes = ndi.sum(fg, lab, range(1, n + 1))
        a3 = np.maximum(alpha, 1e-3)[..., None]
        col = np.clip((rgb - (1 - a3) * bg) / a3, 0, 255)
        for _, name, x0, y0, x1, y1 in [m for m in items if m[0] == sheet]:
            ids = [k + 1 for k, o in enumerate(objs) if sizes[k] > 25
                   and x0 <= (o[1].start + o[1].stop) / 2 < x1 and y0 <= (o[0].start + o[0].stop) / 2 < y1]
            m = np.isin(lab, ids)
            clip = np.zeros_like(m); clip[y0:y1, x0:x1] = True; m &= clip
            a = (alpha * m * 255).astype(np.uint8); a[a < 20] = 0
            img = Image.fromarray(np.dstack([col.astype(np.uint8), a]), 'RGBA')
            img = img.crop(img.getbbox())
            img.save(f'assets/{ch}/{name}.png')
            print(ch, name, img.size)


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


def extract_boxes(path, boxes):
    sheet = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    for ch, name, x0, y0, x1, y1 in boxes:
        rgb = sheet[y0:y1, x0:x1]
        border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
        bg = np.median(border, axis=0)
        d = np.sqrt(((rgb - bg) ** 2).sum(-1))
        alpha = np.clip((d - 30) / 34, 0, 1)
        fg = ndi.binary_opening(alpha > 0.5, iterations=1)
        lab, n = ndi.label(ndi.binary_dilation(fg, iterations=2))
        sizes = ndi.sum(fg, lab, range(1, n + 1))
        # drop specks, and slivers of a neighbouring pose cut off at the crop edge
        objs = ndi.find_objects(lab)
        edge = lambda o: o[0].start == 0 or o[1].start == 0 or o[0].stop == lab.shape[0] or o[1].stop == lab.shape[1]
        keep = np.isin(lab, [k + 1 for k in range(n) if sizes[k] > 25 and not (edge(objs[k]) and sizes[k] < 3000)])
        a3 = np.maximum(alpha, 1e-3)[..., None]
        col = np.clip((rgb - (1 - a3) * bg) / a3, 0, 255)
        a = (alpha * keep * 255).astype(np.uint8); a[a < 20] = 0
        img = Image.fromarray(np.dstack([col.astype(np.uint8), a]), 'RGBA')
        img = img.crop(img.getbbox())
        img.save(f'assets/{ch}/{name}.png')
        print(ch, name, img.size)


if __name__ == '__main__':
    for ch, names in SHEETS.items():
        for f in os.listdir(f'assets/{ch}') if os.path.isdir(f'assets/{ch}') else []:
            os.remove(f'assets/{ch}/{f}')
        extract(ch, names)
    extract_boxes('mascots/sheets/knockdowns.png', KNOCKDOWNS)
    extract_boxes('mascots/sheets/gapfill.webp', GAPFILL)
    for ch, items in [('ms', MS), ('scotta', SCOTTA)]:
        for f in os.listdir(f'assets/{ch}') if os.path.isdir(f'assets/{ch}') else []:
            os.remove(f'assets/{ch}/{f}')
        extract_boxed(ch, items)
