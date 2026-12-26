"""Renders the film on Kaggle's free graphics cards instead of this computer.

  python tools/kaggle.py test     one picture per shot, to check look and speed
  python tools/kaggle.py full     the whole film
  python tools/kaggle.py status
  python tools/kaggle.py pull     downloads the frames into .render/kaggle_film. The page now has twice as many frames (see finish.sh), so they need that step before they fit

Needs the kaggle tool (pip install kaggle) and its login. The job is private and named "Lift film".
"""
import sys, os, io, json, base64, zipfile, subprocess, shutil, glob
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); JOB = os.path.join(ROOT, '.render/job'); GOT = os.path.join(ROOT, '.render/got'); CLI = os.path.join(os.path.dirname(sys.executable), 'kaggle')
user = json.loads(open(os.path.expanduser('~/.kaggle/credentials.json')).read())['username'].lower(); REF = f'{user}/lift-film'
RUN = r'''
import base64, hashlib, io, os, re, subprocess, sys, time, urllib.request, zipfile, glob, json, shutil
from pathlib import Path
T = Path("/kaggle/temp/film"); T.mkdir(parents=True, exist_ok=True); zipfile.ZipFile(io.BytesIO(base64.b64decode(PACK))).extractall(T); W = Path("/kaggle/working")
gpus = subprocess.run("nvidia-smi -L", shell=True, capture_output=True, text=True).stdout.strip().splitlines(); print("\n".join(gpus) or "NO GPU", flush=True)
if not gpus: raise SystemExit("No graphics card in this session")
NAME, URL = "blender-5.3.0-linux-x64", "https://download.blender.org/release/Blender5.3/"; BL = Path("/kaggle/temp")/NAME/"blender"; tar = Path("/kaggle/temp")/(NAME+".tar.xz")
want = re.search(r"(\w{64})\s+\*?"+re.escape(tar.name), urllib.request.urlopen(URL+"blender-5.3.0.sha256", timeout=60).read().decode()).group(1)
apt = subprocess.Popen("apt-get -qq update; apt-get -qq install -y libxi6 libxxf86vm1 libxfixes3 libxrender1 libxkbcommon0 libsm6 libgl1 libegl1 > /dev/null", shell=True)
subprocess.run(["wget", "-q", "-O", str(tar), URL+tar.name], check=True)
if hashlib.sha256(tar.read_bytes()).hexdigest() != want: raise SystemExit("The Blender download is damaged")
subprocess.run(["tar", "xf", str(tar), "-C", "/kaggle/temp"], check=True); tar.unlink(); apt.wait()
COUNT = eval(re.search(r"^COUNT = (dict\(.*\))$", (T/"film.py").read_text(), re.M).group(1)); OUT = T/"frames"; OUT.mkdir(exist_ok=True); t0 = time.time()
def shot(name, g, extra): return subprocess.Popen([str(BL), "-b", "--factory-startup", "-P", str(T/"film.py"), "--", "--shot", name, "--out", str(OUT), "--fonts", str(T/"fonts"), "--w", "1920", "--h", "1080", "--spp", "64", *extra], env={**os.environ, "CUDA_VISIBLE_DEVICES": str(g)}, stdout=open(T/f"{name}_{g}.log", "a"), stderr=subprocess.STDOUT)
def tell(name): print(*[l.strip() for f in sorted(glob.glob(str(T/f"{name}_*.log"))) for l in open(f) if re.match(r"GPU|FRAME.* (\d*0|\d+) \d|.*Error", l)][:6], sep="\n", flush=True)
n = len(gpus)
if TEST:
    todo = {"doors": 31, "parts": 23, "tower": 14, "home": 14, "hospital": 18, "goods": 18, "escalator": 11, "shaft": 20}; q = list(todo); live = {}
    while q or live:
        for g in range(n):
            if g in live and live[g][1].poll() is not None: tell(live.pop(g)[0])
            if g not in live and q: s = q.pop(0); live[g] = (s, shot(s, g, ["--frames", str(todo[s])]))
        time.sleep(1)
else:
    for s in sorted(COUNT, key=COUNT.get, reverse=True):
        for attempt in range(2):
            jobs = [shot(s, g, ["--all", "--part", f"{g}/{n}"]) for g in range(n)]; [j.wait() for j in jobs]; k = len(list(OUT.glob(s+"_*.png")))
            if k == COUNT[s]: break
        print(f"{s}: {k}/{COUNT[s]} frames, {(time.time()-t0)/60:.1f} min so far", flush=True)
        if k < COUNT[s]: tell(s)
from concurrent.futures import ThreadPoolExecutor
F = W/"film"; list(ThreadPoolExecutor(4).map(lambda s: subprocess.run([sys.executable, str(T/"grade.py"), s], env={**os.environ, "FRAMES": str(OUT), "FILM": str(F)}), COUNT))
with zipfile.ZipFile(W/"film.zip", "w", zipfile.ZIP_STORED) as z: [z.write(p, p.relative_to(F)) for p in sorted(F.rglob("*")) if p.is_file()]
shutil.rmtree(F); print("FINISHED", len(list(OUT.glob("*.png"))), "frames,", round((time.time()-t0)/60, 1), "min,", round((W/"film.zip").stat().st_size/1e6, 1), "MB")
'''
def push(test):
    shutil.rmtree(JOB, ignore_errors=True); os.makedirs(JOB); b = io.BytesIO()
    with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED) as z:
        for f in ('film.py', 'grade.py'): z.write(os.path.join(ROOT, 'tools', f), f)
        for f in glob.glob(os.path.join(ROOT, '.render/fonts/*.ttf')): z.write(f, 'fonts/'+os.path.basename(f))
    open(os.path.join(JOB, 'job.py'), 'w').write(f'TEST = {test}\nPACK = "{base64.b64encode(b.getvalue()).decode()}"\n'+RUN)
    json.dump(dict(id=REF, title='Lift film', code_file='job.py', language='python', kernel_type='script', is_private=True, enable_gpu=True, enable_tpu=False, enable_internet=True, dataset_sources=[], kernel_sources=[], competition_sources=[], model_sources=[], machine_shape='NvidiaTeslaT4'), open(os.path.join(JOB, 'kernel-metadata.json'), 'w'))
    subprocess.run([CLI, 'kernels', 'push', '-p', JOB], check=True)
def pull():
    shutil.rmtree(GOT, ignore_errors=True); os.makedirs(GOT); subprocess.run([CLI, 'kernels', 'output', REF, '-p', GOT], check=True, stdout=subprocess.DEVNULL); z = zipfile.ZipFile(os.path.join(GOT, 'film.zip')); dest = os.path.join(ROOT, '.render/kaggle_film') if '--here' not in sys.argv else GOT
    bad = [n for n in z.namelist() if n.startswith('/') or '..' in n]; assert not bad, bad
    if dest != GOT: shutil.rmtree(dest, ignore_errors=True)
    z.extractall(dest); print(len(z.namelist()), 'files in', dest)
what = sys.argv[1] if len(sys.argv) > 1 else ''
if what in ('test', 'full'): push(what == 'test')
elif what == 'status': subprocess.run([CLI, 'kernels', 'status', REF])
elif what == 'pull': pull()
else: print(__doc__)
