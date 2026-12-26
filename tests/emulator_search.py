"""Site search discovery, touch typing, review, submission and cancellation on the real watch UI."""
import json, os, re, subprocess, threading, time
import websocket
import emulator as E
from emulator_input import Touch
state=json.loads((E.ROOT/'build/emulator.json').read_text())
E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
log=open(E.ROOT/'screenshots/search.log','w')
logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=E.ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
seen=[]
class Handler(E.BaseHTTPRequestHandler):
 def do_GET(self):
  seen.append(self.path)
  if self.path.startswith('/find?'):body='<title>Search results</title><main><p>Search results ready.</p><p><a href="/article">Read result</a></p></main>'
  elif self.path=='/article':body='<title>Result article</title><main>Article opened from search.</main>'
  else:body='<title>Test website</title><form action="/find" role="search"><input type="hidden" name="scope" value="all"><input type="search" name="q"></form><main>Search this website.</main>'
  data=body.encode();self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass
server=E.ThreadingHTTPServer(('127.0.0.1',0),Handler)
thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
ws=None;t=None
try:
 E.run('install');time.sleep(1)
 port=int(re.search(r'PHONEPORT=(\d+)',E.run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1))
 ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=25)
 counter=0
 def config(m):
  global counter
  counter+=1;ws.send(json.dumps({'id':counter,'method':'sendMessage','target':'pkjs','message':m}))
  while True:
   r=json.loads(ws.recv())
   if r.get('kind')=='reply' and r.get('id')==counter:
    value=json.loads(r['json']);assert value.get('ok',True),value;return value
 def capture(name,*expected):
  E.shot(name)
  text=subprocess.run(['tesseract',str(E.ROOT/'screenshots'/f'{name}.png'),'stdout','--psm','6'],capture_output=True,text=True,check=True).stdout.lower()
  text=' '.join(text.split())
  for value in expected:assert value.lower() in text,(value,text)
 t=Touch(state['qmp'])
 E.click('up');E.click('select');E.click('up',2);capture('site-search-settings','Search this site')
 E.click('select');time.sleep(.4);capture('site-search-no-page','Open a webpage')
 E.click('back');E.click('back')
 base=f'http://127.0.0.1:{server.server_port}'
 config({'type':'open','url':base+'/home'});time.sleep(1)
 E.click('select');E.click('up');E.click('select');E.click('up',2);E.click('select');time.sleep(.4)
 t.start();t.type('moon landing');t.tap(170,210)
 capture('site-search-review','moon landing','Search this site')
 E.click('back');E.click('back');E.click('back')
 assert config({'type':'state'})['url']==base+'/home'
 E.click('select');E.click('up',3);capture('site-search-page-actions','Search this site')
 E.click('select');time.sleep(.4);t.start();t.type('pebble watch');t.tap(170,210)
 capture('site-search-page-review','pebble watch','Search this site')
 assert config({'type':'state'})['url']==base+'/home','Review must not submit a search'
 assert seen==['/home'],seen
 t.tap(170,210);time.sleep(1)
 assert '/find?scope=all&q=pebble+watch' in seen,seen
 capture('site-search-results','Search results ready')
 E.click('select');E.click('select');time.sleep(.4);E.click('select');time.sleep(.8)
 assert '/article' in seen,seen;capture('site-search-article','Article opened from search')
 E.click('back');time.sleep(.5);E.click('back');time.sleep(.5)
 assert config({'type':'state'})['url']==base+'/home'
 capture('site-search-back-restored','Search this website')
 print('PASS site-aware search discovery, Settings and Page actions, touch query, review/cancel, actual GET submission, result links and Back',flush=True)
finally:
 if t:t.close()
 if ws:ws.close()
 logger.terminate()
 try:logger.wait(timeout=5)
 except subprocess.TimeoutExpired:logger.kill();logger.wait()
 log.close();server.shutdown();server.server_close();thread.join()
