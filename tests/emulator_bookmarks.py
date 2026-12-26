"""Real touch link bookmarking plus Home grouping and large bookmark pages."""
import json,os,re,subprocess,threading,time
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import websocket
import emulator as E
from emulator_input import Touch
ROOT=E.ROOT;seen=[]
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  seen.append(self.path)
  body='<title>Bookmark links</title><main><p><a href="/first">First</a></p><p><a href="/second">Second</a></p><p>Some text below.</p></main>' if self.path=='/index' else '<title>Selected bookmark</title><main><p>'+self.path+'</p></main>'
  data=body.encode();self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass
state=json.loads((ROOT/'build/emulator.json').read_text());E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
server=ThreadingHTTPServer(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
log=open(ROOT/'screenshots/bookmarks.log','w');logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
ws=None;t=None
try:
 E.run('install');time.sleep(1)
 port=int(re.search(r'PHONEPORT=(\d+)',E.run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1))
 ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=25);counter=0
 def config(m):
  global counter
  counter+=1;ws.send(json.dumps({'id':counter,'method':'sendMessage','target':'pkjs','message':m}))
  while True:
   r=json.loads(ws.recv())
   if r.get('kind')=='reply' and r.get('id')==counter:
    v=json.loads(r['json']);assert v.get('ok',True),v;return v
 base=f'http://127.0.0.1:{server.server_port}';config({'type':'save','bookmarks':[{'label':'Original','url':base+'/index'}]});config({'type':'open','url':base+'/index'});time.sleep(.5);t=Touch(state['qmp'])
 t.point(20,40,True);time.sleep(.75);t.point(20,40,False);time.sleep(.5);E.shot('bookmark-link-actions');assert '/first' not in seen
 E.click('down');E.click('select');time.sleep(.5);E.shot('bookmark-link-saved');saved=config({'type':'state'});assert saved['bookmarks'][-1]=={'label':'First','url':base+'/first'},saved;assert '/first' not in seen
 E.click('back');E.click('select');E.click('select');E.click('down');E.run('emu-button','click','select','--duration','800');time.sleep(.3);E.click('down');E.click('select');time.sleep(.5);saved=config({'type':'state'});assert saved['bookmarks'][-1]=={'label':'Second','url':base+'/second'},saved;assert '/second' not in seen
 E.click('back');E.click('back');E.click('select');E.click('down',8);E.click('select');time.sleep(.3);E.shot('home-bookmarks-top');E.click('up');E.shot('home-utilities-divider')
 E.click('up');E.click('select');E.shot('home-enter-url-icon');E.click('back')
 many=[{'label':'Page '+str(i),'url':base+'/page'+str(i)} for i in range(80)];config({'type':'save','bookmarks':many});time.sleep(.4);E.shot('home-many-bookmarks')
 E.click('up',3);E.click('select');time.sleep(.4);E.shot('home-next-bookmarks');E.click('down');E.click('select');time.sleep(.5);assert '/page24' in seen,seen;E.shot('bookmark-global-index')
 E.click('select');E.click('up');E.click('select');E.click('down',3);E.click('select');E.click('up');E.click('select');time.sleep(.4);E.shot('bookmark-manager-next');E.click('down');E.click('select');E.shot('bookmark-manager-editor')
 exported=config({'type':'export','bookmarks':many});assert len(json.loads(exported['json'])['bookmarks'])==80
 imported=config({'type':'importPreview','json':exported['json']});assert imported['bookmarks']==many;assert len(config({'type':'state'})['bookmarks'])==80
 text=(ROOT/'screenshots/bookmarks.log').read_text();assert 'App fault' not in text and 'JS Error' not in text,text
 print('PASS hold-to-bookmark from reading and Links, no navigation on save, Home order/icons/divider, large-list paging/global IDs, edit manager, JSON roundtrip',flush=True)
finally:
 if t:t.close()
 if ws:ws.close()
 logger.terminate()
 try:logger.wait(timeout=5)
 except subprocess.TimeoutExpired:logger.kill();logger.wait()
 log.close();server.shutdown();server.server_close();thread.join()
