"""Touching inline link text follows its URL, including wrapping and scrolling."""
import json,os,re,subprocess,threading,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import websocket
import emulator as E
from emulator_input import Touch
ROOT=E.ROOT;seen=[]
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  seen.append(self.path)
  if self.path=='/index':body='<title>Touch links</title><main><p><a href="/one">First</a></p>'+''.join('<p>Line %d</p>'%i for i in range(9))+'<p><a href="/two">Second</a></p>'+''.join('<p>Tail %d</p>'%i for i in range(20))+'</main>'
  elif self.path=='/markerpage':body='<title>Link marker</title><main><a href="/marker"></a></main>'
  elif self.path=='/wrapped':body='<title>Wrapped link</title><main><a href="/wrapped-target">This linked text spans several lines so every wrapped fragment should remain a working touch target on the watch.</a></main>'
  else:body='<title>Destination</title><main><p>Destination '+self.path+'</p></main>'
  data=body.encode();self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass
state=json.loads((ROOT/'build/emulator.json').read_text());E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
server=ThreadingHTTPServer(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
log=open(ROOT/'screenshots/links-touch.log','w');logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
ws=None;t=None
try:
 E.run('install');time.sleep(1)
 port=int(re.search(r'PHONEPORT=(\d+)',E.run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1))
 ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=25);counter=0
 def open_page(path):
  global counter
  counter+=1;ws.send(json.dumps({'id':counter,'method':'sendMessage','target':'pkjs','message':{'type':'open','url':f'http://127.0.0.1:{server.server_port}'+path}}))
  while True:
   r=json.loads(ws.recv())
   if r.get('kind')=='reply' and r.get('id')==counter:assert json.loads(r['json']).get('ok');break
  time.sleep(.4)
 t=Touch(state['qmp']);open_page('/index');E.shot('inline-links')
 t.tap(20,40);time.sleep(.6);assert '/one' in seen,seen;E.shot('inline-link-followed')
 n=seen.count('/index');E.click('back');assert seen.count('/index')==n,'Back should restore cached source'
 # Tapping plain text retains its Page actions behavior without an HTTP fetch.
 before=len(seen);t.tap(20,65);time.sleep(.4);E.shot('inline-plain-actions');assert len(seen)==before;E.click('back')
 t.swipe(100,165,100,60);E.click('down',7);E.shot('inline-scrolled-link');t.tap(20,40);time.sleep(.6);assert '/two' in seen,seen;E.shot('inline-scrolled-followed')
 open_page('/markerpage');t.tap(20,40);time.sleep(.6);assert '/marker' in seen,seen
 open_page('/wrapped');E.shot('inline-wrapped-link');t.tap(20,70);time.sleep(.6);assert '/wrapped-target' in seen,seen;E.shot('inline-wrapped-followed')
 # The same path works after changing font style using buttons (menu height independent).
 E.click('select');E.click('up');t.tap(100,193);E.click('down');E.click('select');E.click('back')
 open_page('/index');n=seen.count('/one');t.swipe(20,40,20,120);assert seen.count('/one')==n,'Scrolling must not activate a link';t.tap(20,40);time.sleep(.6);assert seen.count('/one')==n+1,seen;E.shot('inline-proportional-followed')
 text=(ROOT/'screenshots/links-touch.log').read_text();assert 'App fault' not in text and 'JS Error' not in text,text
 print('PASS inline link text, numbered markers, wrapped/scrolled links, plain text actions, Back, alternate font and drag suppression',flush=True)
finally:
 if t:t.close()
 if ws:ws.close()
 logger.terminate()
 try:logger.wait(timeout=5)
 except subprocess.TimeoutExpired:logger.kill();logger.wait()
 log.close();server.shutdown();server.server_close();thread.join()
