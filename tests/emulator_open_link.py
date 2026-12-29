"""Links sent by another phone app: Op "openUrl" and Url, without a Request or Session."""
import json,os,re,subprocess,threading,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import websocket
import emulator as E
ROOT=E.ROOT;seen=[]
KEYS=json.loads((ROOT/'package.json').read_text())['pebble']['messageKeys']
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  seen.append(self.path)
  if self.path=='/failure':self.send_error(503);return
  data=('<title>Shared page</title><main><p>Opened '+self.path+'</p></main>').encode()
  self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass
state=json.loads((ROOT/'build/emulator.json').read_text());E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
server=ThreadingHTTPServer(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
base=f'http://127.0.0.1:{server.server_port}'
log=open(ROOT/'screenshots/open-link.log','w');logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
SEND='''
import uuid,time
from libpebble2.protocol.apps import AppRunState,AppRunStateStart,AppRunStateStop
from libpebble2.services.appmessage import AppMessageService,CString
app=uuid.UUID(%r)
%s
service=AppMessageService(pebble)
service.send_message(app,%s)
time.sleep(1)
'''
RESTART='pebble.send_packet(AppRunState(data=AppRunStateStop(uuid=app)));time.sleep(1);pebble.send_packet(AppRunState(data=AppRunStateStart(uuid=app)));time.sleep(.4)'
def send(url,op='openUrl',restart=False):
 E.run('repl',input=SEND%(E.UUID,RESTART if restart else '','{%d:CString(%r),%d:CString(%r)}'%(KEYS['Op'],op,KEYS['Url'],url)));time.sleep(1.5)
try:
 E.run('install');time.sleep(3)
 # Sent as Leaf starts, before its phone code has said hello.
 send(base+'/at-launch',restart=True);time.sleep(3);assert '/at-launch' in seen,seen;E.shot('shared-at-launch')
 # While reading, a link is a normal navigation: Back restores the cached page.
 send(base+'/second');assert '/second' in seen,seen;E.shot('shared-second')
 count=seen.count('/at-launch');E.click('back');time.sleep(.5);E.shot('shared-back');assert seen.count('/at-launch')==count,'Back should use cached page'
 # Errors keep the page, and a link that failed doesn't come back later.
 send(base+'/failure');E.shot('shared-failure');E.click('back');time.sleep(.5);E.shot('shared-recovered');assert seen.count('/failure')==1,seen
 # Too long, or another operation: nothing is fetched.
 before=len(seen);send(base+'/'+'x'*400);E.shot('shared-too-long');E.click('back')
 send(base+'/other',op='refresh');assert len(seen)==before,seen
 # A page without a scheme, and a scheme Leaf doesn't open.
 send('javascript:alert(1)');E.shot('shared-bad-scheme');E.click('back');assert len(seen)==before,seen
 # Typing: the draft stays. Home is one Back from the first page.
 E.click('back');time.sleep(1);E.shot('shared-home');E.click('up',2);E.click('select');E.click('select');time.sleep(.5);E.shot('shared-typing')
 send(base+'/typing');E.shot('shared-draft-kept');assert '/typing' not in seen,seen
 text=(ROOT/'screenshots/open-link.log').read_text();assert 'App fault' not in text and 'JS Error' not in text,text
 print('PASS links from another phone app: at launch, while reading, Back, errors, length, scheme, unknown operation, draft kept',flush=True)
finally:
 logger.terminate()
 try:logger.wait(timeout=5)
 except subprocess.TimeoutExpired:logger.kill();logger.wait()
 log.close();server.shutdown();server.server_close();thread.join()
