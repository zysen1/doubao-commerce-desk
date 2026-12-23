"""Generate a bottle, folding carton or drink can in a private output directory, using Blender or bpy."""
import argparse
import importlib.util
import os
from pathlib import Path
import re
import shutil
import sys

def args():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--out', type=Path, required=True)
    ap.add_argument('--template', choices=['bottle','box','can'], default='bottle')
    ap.add_argument('--depth', type=float, default=45, help='Box depth in mm')
    ap.add_argument('--color', help='sRGB hex, e.g. #94C7E5')
    ap.add_argument('--brand', default='VELA')
    ap.add_argument('--width', type=float, help='Box width or body diameter in mm')
    ap.add_argument('--height', type=float, help='Overall height in mm')
    ap.add_argument('--volume', type=int, help='Label capacity in mL. Set 0 to omit')
    ap.add_argument('--size', type=int, default=1024, help='Square PNG dimensions')
    ap.add_argument('--views', default='front,angle,detail')
    ap.add_argument('--samples', type=int, default=18, help='Cycles samples per pixel')
    ap.add_argument('--render-only', action='store_true', help='Do not save .blend/.glb')
    a = ap.parse_args()
    defaults = {
        'bottle': (77,243,600,'#94C7E5'),
        'can': (66,122,330,'#C4E6A1'),
        'box': (90,150,0,'#CBBAF0'),
    }
    for key,value in zip(('width','height','volume','color'),defaults[a.template]):
        if getattr(a,key) is None:
            setattr(a,key,value)
    if not re.fullmatch(r'#[a-fA-F0-9]{6}', a.color): ap.error('Color must be #RRGGBB')
    if len(a.brand) > 32 or not a.brand.isprintable(): ap.error('Brand may have up to 32 printable characters')
    if not (30 <= a.width <= 350 and 50 <= a.height <= 500): ap.error('Width 30–350 mm, height 50–500 mm')
    if not (10 <= a.depth <= 300): ap.error('Box depth 10–300 mm')
    if not (0 <= a.volume <= 5000): ap.error('Label volume 0–5000 mL')
    if not (128 <= a.size <= 4096 and 1 <= a.samples <= 256): ap.error('Size 128–4096, samples 1–256')
    if a.views != 'none' and (len(a.views.split(','))>5 or not set(a.views.split(',')) <= {'front','angle','detail','side','hero'}):
        ap.error('Choose front,angle,detail,side,hero or none')
    if a.render_only and a.views == 'none': ap.error('Select at least one view with --render-only')
    return a

def main():
    args()
    file = Path(__file__).resolve()
    scene = file.with_name('bottle.py')
    if importlib.util.find_spec('bpy'):
        import runpy
        runpy.run_path(str(scene),run_name='__main__')
        return
    cache = Path.home() / '.cache' / 'vela-blender' / 'env' / 'bin' / 'python'
    override = os.environ.get('VELA_PYTHON')
    blender = os.environ.get('BLENDER') or shutil.which('blender')
    app = Path('/Applications/Blender.app/Contents/MacOS/Blender')
    if blender or (app.is_file() and not override):
        cmd = [blender or str(app),'--background','--factory-startup','--python-exit-code','1','--python',str(scene),'--']
    elif override or cache.is_file():
        cmd = [override or str(cache),str(scene)]
    else:
        raise SystemExit('Blender 4.5 or bpy 4.5 is required. See blender/README.md')
    os.execvpe(cmd[0],cmd+sys.argv[1:],os.environ.copy())

if __name__=='__main__':
    main()
