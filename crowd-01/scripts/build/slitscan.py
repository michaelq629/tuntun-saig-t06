"""Hand-count aid for entrance counting (build time): stack the pixel strip under the entrance line from every frame
of a clip, top to bottom in time. Each person crossing the line shows up as one trace, which a person counts by eye
to get a reference number for tests/gate.mjs (about 15-18 crossings for the courtyard-gate clip).
Usage: python slitscan.py <video.mp4> <out.jpg> [y=0.68] [x0=0.30] [x1=0.72]   (needs ffmpeg and Pillow)"""
import glob, os, subprocess, sys, tempfile
from PIL import Image

video, out = sys.argv[1], sys.argv[2]
y, x0, x1 = (float(v) for v in (sys.argv[3:6] + ['0.68', '0.30', '0.72'][len(sys.argv[3:6]):]))
with tempfile.TemporaryDirectory() as d:
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', video, '-vf', 'fps=12', '-q:v', '3', os.path.join(d, 'f_%04d.jpg')], check=True)
    frames = sorted(glob.glob(os.path.join(d, 'f_*.jpg')))
    w, h = Image.open(frames[0]).size
    a, b, row = int(x0 * w), int(x1 * w), int(y * h)
    sheet = Image.new('RGB', (b - a, 6 * len(frames)))
    for i, f in enumerate(frames):
        sheet.paste(Image.open(f).crop((a, row - 3, b, row + 3)), (0, 6 * i))
    sheet.resize(((b - a) * 2, 6 * len(frames))).save(out, quality=85)
print(f'{len(frames)} frames → {out}')
