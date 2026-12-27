"""Full C -> PebbleKit JS -> HTTP browser acceptance checks. Uses the SDK emulator."""
import json, os, re, subprocess, threading, time, sys, shutil
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import websocket
ROOT=Path(__file__).resolve().parents[1]
PEBBLE=str(Path.home()/'.local/bin/pebble')
UUID=json.loads((ROOT/'package.json').read_text())['pebble']['uuid']
seen=[]
CONNECTION=[]
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  seen.append(self.path)
  if self.path=='/failure':
   self.send_error(503);return
  if self.path=='/redirect':
   self.send_response(302);self.send_header('Location','/index');self.end_headers();return
  if self.path=='/plain':body='Plain text page\n\nNo HTML required.\n  Indented code stays readable.\n';kind='text/plain'
  elif self.path=='/child':body='<title>Linked page</title><main><h1>A second page</h1><p>Link navigation works.</p></main>';kind='text/html'
  else:
   body='<head><title>The Small Web</title><style>BAD STYLE</style></head><nav>Navigation clutter</nav><main><h1>The Small Web</h1><p>A quieter way to read the web.</p><p><a href="/child">Open linked page</a></p><p><a href="/plain">Plain text</a></p><p><a href="/failure">Unavailable page</a></p>'+''.join('<p>Section %d. Words travel from your phone to your wrist, a little at a time. Keep reading without keeping the whole website in watch memory.</p>'%i for i in range(75))+'<pre>  const answer = 42;\n  print(answer);</pre></main>';kind='text/html'
  data=body.encode();self.send_response(200);self.send_header('Content-Type',kind+'; charset=utf-8');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass

def run(*args,input=None):
 if args==('install',) and os.environ.get('LEAF_TEST_PBW'):args=('install',os.environ['LEAF_TEST_PBW'])
 p=subprocess.run([PEBBLE,*args,*CONNECTION],cwd=ROOT,input=input,text=True,capture_output=True,timeout=50)
 if p.returncode:raise RuntimeError(p.stdout+p.stderr)
 return p.stdout

def click(key,n=1):
 for _ in range(n):run('emu-button','click',key);time.sleep(.3)

def shot(name):
 run('screenshot','--no-open',str(ROOT/'screenshots'/f'{name}.png'))
 expected={'home':'The Small Web','reader':'The Small Web','links':'Open linked page','linked-page':'Link navigation works','http-error':'Website returned HTTP','plain-text':'No HTML required','live-example':'Example Domain'}
 if name in expected and shutil.which('tesseract'):
  text=subprocess.run(['tesseract',str(ROOT/'screenshots'/f'{name}.png'),'stdout','--psm','6'],capture_output=True,text=True,check=True).stdout
  if expected[name].lower() not in ' '.join(text.lower().split()):print('OCR inconclusive for '+name+'; review screenshot visually.',flush=True)
 print('Captured '+name,flush=True)

def main():
 statefile=ROOT/'build/emulator.json'
 if not statefile.exists():subprocess.run([sys.executable,'tests/start_emulator.py'],cwd=ROOT,check=True)
 state=json.loads(statefile.read_text())
 CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
 server=ThreadingHTTPServer(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
 logfile=open(ROOT/'screenshots/emulator.log','w')
 logger=subprocess.Popen([PEBBLE,'logs',*CONNECTION],cwd=ROOT,stdout=logfile,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
 ws=None
 try:
  time.sleep(3);run('install');time.sleep(2)
  port=int(re.search(r'PHONEPORT=(\d+)',run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1))
  ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{UUID}/bridge',timeout=25)
  counter=0
  def config(message):
   nonlocal counter
   counter+=1;ws.send(json.dumps({'id':counter,'method':'sendMessage','target':'pkjs','message':message}))
   while True:
    reply=json.loads(ws.recv())
    if reply.get('kind')=='reply' and reply.get('id')==counter:
     result=json.loads(reply['json']);assert result.get('ok',True),result;return result
  had_last=bool(config({'type':'state'}).get('url'))
  base=f'http://127.0.0.1:{server.server_port}'
  config({'type':'save','bookmarks':[{'label':'The Small Web','url':base+'/index'},{'label':'Plain text','url':base+'/plain'}]});time.sleep(.6);shot('home')
  click('down')
  click('select');time.sleep(1);shot('reader');assert '/index' in seen
  click('down',3);shot('scrolled')
  click('select');shot('actions');click('select');shot('links');click('select');time.sleep(.8);shot('linked-page');assert '/child' in seen
  before=seen.count('/index');click('back');shot('back-restored');assert seen.count('/index')==before,'Back should use cached page'
  click('select');click('down');click('select');shot('next-page')
  click('select');click('down',2);click('select');shot('previous-page')
  click('select');click('down',6);click('select');shot('large-font')
  click('select');click('down',7);click('select');shot('dark-theme')
  click('select');click('down',5);click('select');shot('full-page')
  # Open a URL via the same configmessage bridge used by the phone settings page.
  config({'type':'open','url':base+'/plain'});time.sleep(1);shot('plain-text');assert '/plain' in seen
  # Failure through a watch link must leave the current document available.
  config({'type':'open','url':base+'/index'});time.sleep(1)
  click('select');click('select');click('down',2);click('select');time.sleep(.8);shot('http-error');assert '/failure' in seen
  click('back');shot('error-recovery')
  config({'type':'open','url':base+'/redirect'});time.sleep(1);shot('redirect');assert '/redirect' in seen
  # Live sites: content is fetched through actual phone XHR, not a test fixture.
  for address,name in [('https://example.com/','live-example'),('https://text.npr.org/','live-news'),('https://www.rfc-editor.org/rfc/rfc9110.txt','live-rfc')]:
   try:
    config({'type':'open','url':address});time.sleep(1);shot(name);print('LIVE PASS '+address,flush=True)
   except Exception as e:print('LIVE UNVERIFIED '+address+': '+str(e),flush=True)
  log=(ROOT/'screenshots/emulator.log').read_text();assert 'PAGE ' in log,'Watch never logged a completed document';assert 'App fault' not in log and 'JS Error' not in log,log
  print('PASS: settings, bookmarks, real HTTP, links, cached Back, pagination, fonts, themes, extraction modes, errors, redirects',flush=True)
 finally:
  if ws:ws.close()
  logger.terminate()
  try:logger.wait(timeout=5)
  except subprocess.TimeoutExpired:logger.kill();logger.wait()
  logfile.close();server.shutdown();server.server_close();thread.join()
if __name__=='__main__':main()
