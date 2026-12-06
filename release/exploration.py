"""Build, verify and sync the exploration feature. Existing site files are hash guarded."""
import sys,io,json,re,zipfile,base64
from pathlib import Path
from atlas_versions import versioned,RELEASE
from hashlib import sha256
from urllib.request import Request,urlopen
root=Path(__file__).resolve().parent
app=root.parent/'tools/amap-check'
site=root.parents[1]/'BusDisplaySimulator/tools/route-planner'
work=root/'work'/RELEASE
vendored_assets=('vendor/html2canvas-1.4.1.min.js','vendor/html2canvas-LICENSE.txt')
def sha(b):return sha256(b).hexdigest()
def get(n):
 with urlopen(Request('https://metroace.cn/tools/route-planner/'+n+'?release='+RELEASE,headers={'Cache-Control':'no-cache'}),timeout=20) as r:return r.read()
def build():
 if (work/'manifest.json').exists():
  raise SystemExit('Choose a new RELEASE to preserve the previous batch.')
 files={}
 sources=sorted(app.glob('*.css'))+sorted(app.glob('*.mjs'))+[app/name for name in vendored_assets]+[app/'index.html']
 for p in sources:
  name=p.relative_to(app).as_posix().replace('.mjs','.js')
  if name in vendored_assets:
   files[name]=p.read_bytes()
   continue
  body=p.read_text('utf8').replace(".mjs'",".js'").replace('./atlas.mjs"','./atlas.js"').replace('./brand/metroace-avatar.jpg','/assets/metroace-avatar.jpg').replace('./brand/showcase-theme.js','/src/showcase-theme.js?v=1')
  body=versioned(body)
  assert not re.search(r'\b[0-9a-fA-F]{32}\b',body),name
  files[name]=body.encode()
 files={n:b for n,b in files.items() if not (site/n).exists() or (site/n).read_bytes()!=b}
 assert files,'No changes to release'
 before={n:sha((site/n).read_bytes()) for n in files if (site/n).exists()}
 for n,d in before.items():assert sha(get(n))==d,('Unexpected production contents',n)
 work.mkdir(parents=True,exist_ok=True)
 for n,b in files.items():
  p=work/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
 out=io.BytesIO()
 with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
  for n,b in files.items():z.writestr(n,b)
 data=out.getvalue();(work/'delta.zip').write_bytes(data)
 script=(root/'publish.template').read_text('utf8').replace('@NAMES@',repr(list(files))).replace('@BEFORE@',repr(before)).replace('@HASH@',sha(data)).replace('@ARCHIVE@',base64.b64encode(data).decode())
 # The signed-off script is uploaded as a file. Only a short digest check and bash invocation go in the cloud console.
 assert len(script.encode())<524288, len(script.encode())
 (work/('publish-'+RELEASE+'.sh')).write_bytes(script.encode());(work/'manifest.json').write_text(json.dumps({'before':before,'after':{n:sha(b) for n,b in files.items()}}))
 print('Verified production baselines. Package',list(files),'script bytes', len(script.encode()))
def verify():
 for n,d in json.loads((work/'manifest.json').read_text())['after'].items():assert sha(get(n))==d,n
 print('Verified every deployed exploration file over HTTPS.')
def sync():
 m=json.loads((work/'manifest.json').read_text())
 if all((site/n).is_file() and sha((site/n).read_bytes())==d for n,d in m['after'].items()):
  print('Local public site mirror already matches this batch.');return
 for n,d in m['after'].items():
  p=site/n;b=(work/n).read_bytes();assert sha(b)==d and (not p.exists() or sha(p.read_bytes()) in (m['before'].get(n),d)),n
 for n in m['after']:
  p=site/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes((work/n).read_bytes())
 print('Synchronized local public site mirror.')
if __name__=='__main__':
 {'build':build,'verify':verify,'sync':sync}[sys.argv[1]]()
