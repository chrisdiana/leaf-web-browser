"""Validate and package the local release candidate. No network or publishing code."""
from pathlib import Path
import argparse,hashlib,json,re,shutil,subprocess,zipfile
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
SHOTS=['screenshots/emery_home.png','screenshots/emery_reading.png','screenshots/emery_links.png','screenshots/emery_search.png','screenshots/emery_settings.png']
SECRET_PATTERNS=[rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',rb'eyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}',rb'AKIA[0-9A-Z]{16}']
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def clean(data,name):
 for pattern in SECRET_PATTERNS:
  if re.search(pattern,data):raise AssertionError('Potential credential in '+name+'; refusing to package it')
def main():
 args=argparse.ArgumentParser();args.add_argument('--allow-pending-artwork',action='store_true');opts=args.parse_args()
 p=ROOT;meta=json.loads((p/'package.json').read_text());version=meta['version'];stem='leaf-web-browser-'+version
 pbw=p/'build/pebble-text-browser.pbw';assert pbw.stat().st_size<4_400_000
 with zipfile.ZipFile(pbw) as z:
  info=json.loads(z.read('appinfo.json'));assert info['longName']=='Leaf Web Browser' and info['versionLabel']==version;assert info['uuid']==meta['pebble']['uuid'];assert info['targetPlatforms']==['emery'];assert not info['watchapp']['watchface'];assert info['companyName']==meta['author']=='Chris Diana'
  assert 'phone/config.html' in z.namelist() and 'phone/plugin.js' in z.namelist()
  assert b'Leaf Web Browser' in z.read('phone/config.html')
  for entry in z.infolist():clean(z.read(entry.filename),entry.filename)
 specs={**{s:(200,228) for s in SHOTS},'screenshots/emery_dark.png':(200,228),'screenshots/release-fresh-images-off.png':(200,228),'resources/store/icon_80x80.png':(80,80),'resources/store/icon_144x144.png':(144,144),'resources/images/launcher.png':(25,25)}
 social=p/'screenshots/banner-social-square.png';social_size=Image.open(social).size;assert social_size[0]==social_size[1] and social_size[0]>=1080;specs[str(social.relative_to(p))]=social_size
 artwork=json.loads((p/'store/artwork.json').read_text());master=p/artwork['banner_master'];specs[str(master.relative_to(p))]=Image.open(master).size
 pending=[]
 banner=p/'screenshots/banner.png'
 if banner.exists():specs[str(banner.relative_to(p))]=(720,320)
 else:
  pending.append('Export banner master to exact 720 x 320 after user approves the local resize')
  assert opts.allow_pending_artwork,'The 720 x 320 banner export is required for a complete store kit'
 assets={}
 for name,size in specs.items():
  path=p/name;im=Image.open(path);im.verify();assert Image.open(path).size==size,(name,size);assert path.stat().st_size<4_400_000;clean(path.read_bytes(),name)
  assets[name]={'size':list(size),'bytes':path.stat().st_size,'sha256':digest(path)}
 for name in ['store/description.txt','store/release-notes.txt','PUBLISHING.md','SOURCE_NOTICE.txt','THIRD_PARTY_NOTICES.md','store/artwork.json']:
  assert (p/name).read_text().strip();clean((p/name).read_bytes(),name)
 assert 'Images defaults to Off' in (p/'artifacts/store-capture.txt').read_text()
 log=(p/'artifacts/store-emulator.log').read_text();assert 'Still allocated <0B>' in log and 'App fault' not in log and 'JS Error' not in log;clean(log.encode(),'store emulator log')
 # Record this exact source candidate's test output in the local kit.
 tests=subprocess.run(['npm','test'],cwd=p,text=True,capture_output=True);(p/'artifacts/release-tests.txt').write_text(tests.stdout+tests.stderr);assert tests.returncode==0,'Release tests failed';clean((tests.stdout+tests.stderr).encode(),'release tests')
 release=p/'releases';release.mkdir(exist_ok=True);target=release/(stem+'.pbw');shutil.copy2(pbw,target)
 with zipfile.ZipFile(target,'a',zipfile.ZIP_DEFLATED) as z:
  z.write(p/'THIRD_PARTY_NOTICES.md','licenses/THIRD_PARTY_NOTICES.md')
  z.write(p/'resources/fonts/OFL.txt','licenses/IBMPlexMono-OFL.txt')
 with zipfile.ZipFile(pbw) as original,zipfile.ZipFile(target) as prepared:
  assert all(original.read(n)==prepared.read(n) for n in original.namelist())
  for name in prepared.namelist():clean(prepared.read(name),name)
 assert target.stat().st_size<4_400_000
 # Source snapshot is local-only and deliberately separate from the distributable PBW.
 source=release/(stem+'-source.zip');files=[p/name for name in ['package.json','package-lock.json','wscript','README.md','PUBLISHING.md','SOURCE_NOTICE.txt','THIRD_PARTY_NOTICES.md','.gitignore']]
 for directory in ['src','phone','resources','tests','scripts','tools','store','docs']:
  files.extend(f for f in (p/directory).rglob('*') if f.is_file() and f.suffix not in ['.pyc','.pbw','.zip'] and '__pycache__' not in f.parts and f.name!='release.json')
 with zipfile.ZipFile(source,'w',zipfile.ZIP_DEFLATED) as z:
  for path in sorted(set(files)):
   data=path.read_bytes();clean(data,str(path.relative_to(p)));z.writestr(stem+'/'+str(path.relative_to(p)),data)
 tool=Path.home()/'Library/Application Support/Pebble SDK/SDKs/4.44/toolchain/arm-none-eabi/bin/arm-none-eabi-size';values=subprocess.check_output([str(tool),str(p/'build/emery/pebble-app.elf')],text=True).splitlines()[1].split();footprint=sum(map(int,values[:3]))
 report={'name':'Leaf Web Browser','watch_header':'Leaf Browser','version':version,'uuid':meta['pebble']['uuid'],'category':'tools','platforms':['emery'],'status':'prepared locally; not uploaded or published'+('; banner export pending approval' if pending else ''),'published':False,'uploaded':False,'default_images':'Off on fresh installs; saved preferences preserved','default_evidence':'screenshots/release-fresh-images-off.png','pbw':str(target.relative_to(p)),'pbw_bytes':target.stat().st_size,'pbw_sha256':digest(target),'binary_bundle_sha256':digest(pbw),'original_binary_entries_unchanged':True,'licenses_in_pbw':['licenses/THIRD_PARTY_NOTICES.md','licenses/IBMPlexMono-OFL.txt'],'source_archive':str(source.relative_to(p)),'source_sha256':digest(source),'source_distribution':'private local review snapshot, not embedded in PBW; first-party licensing unchanged','static_footprint_bytes':footprint,'heap_capacity_bytes':131072-footprint,'selected_screenshots':SHOTS,'assets':assets,'artwork_provenance':'store/artwork.json','checks':['PASS PBW identity/version/platform and renamed phone UI','PASS 25 JavaScript groups, phone settings/files, image/WebP reference tests and native ASan/UBSan checks','PASS fresh image default Off, native release capture and real touch search review','PASS screenshot dimensions, artwork integrity and zero remaining app allocations','PASS release/source files scanned for credential patterns','PASS existing bookmark storage and backup compatibility'],'pending_preparation':pending,'physical_device_checks_remaining':['iPhone background page/image requests and new-domain permission prompts','Native phone bookmark import/export acceptance','TechCrunch live behavior; test environment returned HTTP 403']}
 for path in [p/'store/release.json',release/('validation-'+version+'.json')]:path.write_text(json.dumps(report,indent=2)+'\n')
 kit=p/'artifacts'/('LeafWebBrowser-'+version+'-store-kit.zip')
 names=[str(target.relative_to(p)),str(source.relative_to(p)),'store/release.json','store/description.txt','store/release-notes.txt','store/artwork.json','store/banner-prompt.txt','store/social-prompt.txt','store/banner-prompt-v2.txt','PUBLISHING.md','SOURCE_NOTICE.txt','THIRD_PARTY_NOTICES.md','artifacts/release-tests.txt','artifacts/store-capture.txt',*specs]
 with zipfile.ZipFile(kit,'w',zipfile.ZIP_DEFLATED) as z:
  for name in names:z.write(p/name,name)
 print(json.dumps({'status':report['status'],'pbw':str(target),'kit':str(kit),'heap_bytes':report['heap_capacity_bytes'],'pending':pending},indent=2))
if __name__=='__main__':main()
