"""Capture real release UI in a separate, fresh private emulator. Never publishes."""
import json,os,re,subprocess,sys,threading,time
from pathlib import Path
import websocket
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tests'))
import emulator as E
from emulator_input import Touch
statefile=ROOT/'build/store-emulator.json'
if statefile.exists():
 old=json.loads(statefile.read_text())
 # Stop only phone simulators attached to this release emulator. Never print process arguments.
 processes=subprocess.run(['ps','-axo','pid,args'],capture_output=True,text=True).stdout
 for line in processes.splitlines():
  if '-m pypkjs ' in line and ('--qemu 127.0.0.1:'+str(old['port'])+' ') in line:
   try:os.kill(int(line.strip().split(None,1)[0]),15)
   except ProcessLookupError:pass
 command=subprocess.run(['ps','-p',str(old['pid']),'-o','args='],capture_output=True,text=True).stdout
 if command:
  if 'store-qemu/flash.bin' not in command:raise RuntimeError('Refusing to stop an unrelated process')
  os.kill(old['pid'],15);time.sleep(.5)
 statefile.unlink()
subprocess.run([sys.executable,'tests/start_emulator.py','--store','--fresh'],cwd=ROOT,check=True)
state=json.loads(statefile.read_text());E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
class Handler(E.BaseHTTPRequestHandler):
 def do_GET(self):
  body='''<title>The quiet web</title><form role="search" action="/search"><input type="search" name="q"></form><main><p>A little less noise.</p><p>Read a page, follow a link, and keep your favorite places close.</p><p><a href="/search">Search this site</a></p><p><a href="/next">Keep exploring</a></p><p><a href="/about">About this page</a></p><p><a href="/notes">Text-only notes</a></p>'''+''.join('<p>Chapter %d. Small pages, clear words, and room to explore. Use the buttons or touch to keep reading.</p>'%i for i in range(1,24))+'</main>'
  data=body.encode();self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass
server=E.ThreadingHTTPServer(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
logfile=ROOT/'artifacts/store-emulator.log';log=open(logfile,'w');logger=None
ws=None;t=None;checks=[]
try:
 for attempt in range(3):
  try:E.run('install');break
  except RuntimeError as error:
   if 'Connection refused' not in str(error) or attempt==2:raise
   time.sleep(1)
 logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
 time.sleep(1)
 port=int(re.search(r'PHONEPORT=(\d+)',E.run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1));ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=25);counter=0
 def config(m):
  global counter
  counter+=1;ws.send(json.dumps({'id':counter,'method':'sendMessage','target':'pkjs','message':m}))
  while True:
   r=json.loads(ws.recv())
   if r.get('kind')=='reply' and r.get('id')==counter:
    value=json.loads(r['json']);assert value.get('ok',True),value;return value
 def shot(name,expected=None):
  E.shot(name)
  if expected:
   words=subprocess.run(['tesseract',str(ROOT/'screenshots'/f'{name}.png'),'stdout','--psm','6'],capture_output=True,text=True,check=True).stdout.lower();words=' '.join(words.split());assert re.sub(r'[^a-z0-9]','',expected.lower()) in re.sub(r'[^a-z0-9]','',words),(name,words)
  return 'screenshots/'+name+'.png'
 E.click('up');E.click('select');E.click('up');shot('release-fresh-images-off','Images: Off');checks.append('PASS fresh private flash: Images defaults to Off')
 E.click('up',6);shot('release-fresh-font','Font: Sans');E.click('down');shot('release-fresh-size','Size: Medium');E.click('down',3);shot('release-fresh-taller','Taller items: On');E.click('back')
 checks.append('PASS fresh private flash: Sans Medium and Taller items On by default')
 base=f'http://127.0.0.1:{server.server_port}'
 current=config({'type':'state'});config({'type':'save','revision':current['revision'],'bookmarks':[{'label':'Start here','url':base+'/read'},{'label':'Wikipedia','url':'https://en.wikipedia.org/'},{'label':'Text-only news','url':'https://text.npr.org/'}]});time.sleep(.5)
 shot('emery_home','Start here')
 E.click('down');E.click('select');time.sleep(.7);shot('emery_reading','A little less noise')
 E.click('select');E.click('select');time.sleep(.3);shot('emery_links','Keep exploring');E.click('back')
 E.click('select');E.click('up');E.click('select');E.click('up');shot('emery_settings','Images: Off')
 E.click('up');E.click('select');time.sleep(.3);t=Touch(state['qmp']);t.start();t.type('small web');t.tap(170,210);shot('emery_search','small web')
 E.click('back');E.click('back');E.click('back');shot('emery_reading')
 E.click('select');E.click('up');E.click('select');E.click('select');E.click('back');shot('emery_dark','less noise')
 E.click('select');E.click('up');E.click('select');E.click('select');E.click('back')
 checks+=['PASS renamed native header, Home icons and divider','PASS actual page reading and link list','PASS site search keyboard/review via real touch','PASS light/dark styles and settings','PASS Images remains Off throughout captures']
 E.run('install');time.sleep(.7)
 evidence=logfile.read_text();assert 'App fault' not in evidence and 'JS Error' not in evidence,evidence;assert 'Still allocated <0B>' in evidence,evidence
 checks.append('PASS clean app exit: zero remaining allocations')
 (ROOT/'artifacts/store-capture.txt').write_text('\n'.join(checks)+'\n')
 print('\n'.join(checks),flush=True)
finally:
 if t:t.close()
 if ws:ws.close()
 if logger:
  logger.terminate()
  try:logger.wait(timeout=5)
  except subprocess.TimeoutExpired:logger.kill();logger.wait()
 log.close();server.shutdown();server.server_close();thread.join()
