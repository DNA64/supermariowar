"""Make the console-sized Super Cat Wars game files from the official download.

Usage: prepare-data.py "Super Cat Wars 2.1.1/data" output-folder [--albums]
Needs: Pillow and ffmpeg (with libvorbis)

- Skins become BMP files, because the core cannot read PNG skins.
- Only the Classic, Special Map and world map music is kept, at a lower bitrate.
  With --albums, only the other albums are made (add-ons for the web builder).
- The longest sound effects are reduced to 22 kHz mono.
"""
import os,sys,shutil,subprocess,hashlib
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
src,dst=sys.argv[1:3]
albums='--albums' in sys.argv
MUSIC=['music/game/Classic','music/game/Special Map OST','music/world']
jobs=[];st={}
def ogg(a,b): subprocess.run(['ffmpeg','-v','error','-y','-i',a,'-vn','-map_metadata','-1','-ar','44100','-ac','2','-c:a','libvorbis','-q:a','0','-fflags','+bitexact','-flags:a','+bitexact',b],check=True)
def wav(a,b): subprocess.run(['ffmpeg','-v','error','-y','-i',a,'-map_metadata','-1','-ar','22050','-ac','1','-c:a','pcm_s16le','-fflags','+bitexact','-flags:a','+bitexact',b],check=True)
def skin(a,b):
    i=Image.open(a)
    if i.mode in('RGBA','LA') or 'transparency' in i.info:
        i=i.convert('RGBA');k=Image.new('RGBA',i.size,(255,0,255,255));k.alpha_composite(i);i=k
    i.convert('RGB').save(b)
for r,_,fs in os.walk(src):
    for f in fs:
        a=os.path.join(r,f);rel=os.path.relpath(a,src).replace(os.sep,'/');e=os.path.splitext(f)[1].lower();b=os.path.join(dst,rel)
        if f.startswith(('.','~')) or e in('.zip','.spc','.xm','.pttune','.db'): continue
        album=rel.startswith('music/') and rel.count('/')>1 and not rel.startswith(tuple(MUSIC))
        if album!=albums: continue
        if rel.startswith(('screenshots/','gfx/leveleditor/')) and e=='.png' and rel.startswith('screenshots/'): continue
        os.makedirs(os.path.dirname(b),exist_ok=True)
        if e=='.ogg': jobs.append((ogg,a,b))
        elif e=='.wav' and os.path.getsize(a)>1500000: jobs.append((wav,a,b))
        elif e=='.png' and ('/modeskins/' in rel or rel.startswith('gfx/skins/')): jobs.append((skin,a,b[:-4]+'.bmp'))
        else: shutil.copyfile(a,b)
with ThreadPoolExecutor(2) as x: list(x.map(lambda j:j[0](*j[1:]),jobs))
if not albums: open(os.path.join(dst,'Super Cat Wars.game'),'w').close()
