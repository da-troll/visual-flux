#!/usr/bin/env python3
"""Refuse a demo take that shows a wrong tempo (Eve, round 3: the box films under load).

check-take.py <url> <raw capture.webm>...
Reads the top bar of the raw capture twice a second: which track is playing (its title) and what the tempo
readout shows (Finding, empty, or a number), each by nearest template from take-templates.mjs. Any number more
than 2 BPM off the playing track's tempo refuses the take. A positive control runs first: a frame with a wrong
number pasted in must be refused, or the check reports CHECK NOT RUN. Exit 0 = TAKE OK, 1 = REFUSED, 2 = not run.
"""
import json, shutil, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image

TEMPO = {'artemis': 124, 'comet': 84, 'cortina': 100, 'extra-time': 172, 'kickoff': 132}
HERE = Path(__file__).resolve().parent
REG = json.loads((HERE / 'take-regions.json').read_text())
MAX_DIST = 20.0   # mean abs grey difference above this = unreadable (a 1080p take upscaled reads 4 to 12)
TITLE_MARGIN = 0.6  # a title must also beat the runner-up template clearly
MAX_UNREADABLE = 0.1

def crop(im, r):
    x, y, w, h = r
    return np.asarray(im.crop((x, y, x + w, y + h)).convert('L'), dtype=np.float32)

def nearest(a, temps, margin=1.0):
    d = sorted((float(np.abs(a - t).mean()), k) for k, t in temps.items())
    if len(d) > 1 and d[0][0] > margin * d[1][0]:
        return d[0][1], float('inf')  # too close to call
    return d[0][1], d[0][0]

def judge(track, shown):
    return not (track in TEMPO and isinstance(shown, int) and abs(shown - TEMPO[track]) > 2)

def main():
    if len(sys.argv) < 3:
        print(__doc__); return 2
    tmp = Path(tempfile.mkdtemp(prefix='take-'))
    try:
        return check(sys.argv[1], sys.argv[2:], tmp)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)  # frames are 4K PNGs and /tmp is RAM

def check(url, raws, tmp):
    subprocess.run(['node', str(HERE / 'take-templates.mjs'), url, str(tmp)], check=True)
    bpm = {}
    for p in tmp.glob('bpm_*.png'):
        k = p.stem[4:]
        bpm[int(k) if k.isdigit() else k] = np.asarray(Image.open(p).convert('L'), dtype=np.float32)
    trk = {p.stem[6:]: np.asarray(Image.open(p).convert('L'), dtype=np.float32) for p in tmp.glob('track_*.png')}
    rows, unreadable = [], 0
    for i, raw in enumerate(raws):
        fd = tmp / f'f{i}'; fd.mkdir()
        subprocess.run(['ffmpeg', '-v', 'error', '-i', raw, '-vf', 'fps=2', str(fd / '%05d.png')], check=True)
        for f in sorted(fd.glob('*.png')):
            im = Image.open(f)
            if im.size != (3840, 2160): im = im.resize((3840, 2160))
            t, td = nearest(crop(im, REG['TITLE']), trk, TITLE_MARGIN)
            v, vd = nearest(crop(im, REG['READOUT']), bpm)
            ok_read = vd <= MAX_DIST and td <= MAX_DIST
            unreadable += not ok_read
            rows.append((f'{Path(raw).name}@{(int(f.stem) - 1) / 2:.1f}s', t if td <= MAX_DIST else None, v if vd <= MAX_DIST else None, im, round(vd, 1)))
    # Positive control: paste a wrong number (playing tempo + 5) into a frame with a known track; it must be refused.
    known = next((r for r in rows if r[1] in TEMPO), None)
    if not known:
        print('CHECK NOT RUN: no frame shows a known track'); return 2
    im = known[3].copy(); x, y, w, h = REG['READOUT']
    im.paste(Image.fromarray(bpm[TEMPO[known[1]] + 5].astype(np.uint8)), (x, y))
    v, vd = nearest(crop(im, REG['READOUT']), bpm)
    if vd > MAX_DIST or judge(known[1], v):
        print(f'CHECK NOT RUN: positive control not refused (read {v} at {vd:.1f})'); return 2
    numbers = [r for r in rows if isinstance(r[2], int)]
    bad = [r for r in rows if r[1] and not judge(r[1], r[2])]
    for r in rows: print(f'{r[0]} {r[1] or "?"} {r[2] if r[2] is not None else "?"} (d {r[4]})')
    print(f'control: {TEMPO[known[1]] + 5} pasted on {known[1]} refused')
    if not numbers:
        print('CHECK NOT RUN: no tempo number seen in the take'); return 2
    if unreadable > MAX_UNREADABLE * len(rows):
        print(f'REFUSED: {unreadable} of {len(rows)} frames unreadable'); return 1
    if bad:
        print('REFUSED: ' + ', '.join(f'{r[0]} {r[1]} shows {r[2]} (is {TEMPO[r[1]]})' for r in bad)); return 1
    print(f'TAKE OK: {len(rows)} frames, {len(numbers)} with a number, every one within 2 BPM; {unreadable} unreadable')
    return 0

if __name__ == '__main__':
    sys.exit(main())
