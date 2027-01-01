"""Local acceptance of bookmark search, position saving, continuation and retry."""
import sys,json,threading,time,re,subprocess,os
from pathlib import Path
import websocket
from PIL import Image,ImageChops
import emulator as E
from emulator_input import Touch
ROOT=E.ROOT
platform=sys.argv[1] if len(sys.argv)>1 else 'emery'
state=json.loads((ROOT/('build/store-emulator'+('-gabbro' if platform=='gabbro' else '')+'.json')).read_text())
E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform',platform])
class Handler(E.BaseHTTPRequestHandler):
 failures=0
 def do_GET(self):
  if self.path=='/fail' and not Handler.failures:
   Handler.failures+=1;self.send_error(503);return
  if self.path=='/long':body='<title>Long page</title><main>'+''.join('<p>Part %d. Reading should continue smoothly across the small text chunks on your watch.</p>'%i for i in range(120))+'</main>'
  elif self.path=='/fail':body='<title>Recovered</title><main>Retry succeeded.</main>'
  else:body='<title>Bookmark found</title><main>Found bookmark.</main>'
  data=body.encode();self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass
server=E.ThreadingHTTPServer(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start();ws=None;t=None
try:
 E.run('install');time.sleep(.8)
 port=int(re.search(r'PHONEPORT=(\d+)',E.run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1));ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=30);counter=0
 def config(m):
  global counter
  counter+=1;ws.send(json.dumps({'id':counter,'method':'sendMessage','target':'pkjs','message':m}))
  while True:
   r=json.loads(ws.recv())
   if r.get('kind')=='reply' and r.get('id')==counter:
    result=json.loads(r['json']);assert result.get('ok',True),result;return result
 def shot(name,expected=None):
  name=platform+'_'+name;E.shot(name);words=subprocess.run(['tesseract',str(ROOT/'screenshots'/f'{name}.png'),'stdout','--psm','6'],capture_output=True,text=True,check=True).stdout
  if expected:assert re.sub('[^a-z0-9]','',expected.lower()) in re.sub('[^a-z0-9]','',words.lower()),words
  return name,words
 base=f'http://127.0.0.1:{server.server_port}'
 t=Touch(state['qmp'],display=(260,260) if platform=='gabbro' else (200,228),viewport=(0,0,260,260) if platform=='gabbro' else (0,0,200,228),circular=platform=='gabbro')
 current=config({'type':'state'});config({'type':'save','revision':current['revision'],'bookmarks':[{'label':'Long reading','url':base+'/long'},{'label':'Needle page','url':base+'/found'}]})
 E.click('up',3);E.click('select');t.start();t.type('needle');t.done();E.click('select');time.sleep(.5);shot('bookmark_search_result','Needle page');E.click('select');time.sleep(.5);shot('bookmark_search_opened','Found bookmark')
 config({'type':'open','url':base+'/long'});time.sleep(.6)
 for _ in range(3):t.swipe(100,175,100,85)
 time.sleep(1.5);before,_=shot('saved_position_before');E.run('install');time.sleep(.8);E.click('select');time.sleep(.6);after,_=shot('saved_position_after')
 a=Image.open(ROOT/'screenshots'/f'{before}.png').convert('RGB');b=Image.open(ROOT/'screenshots'/f'{after}.png').convert('RGB');assert ImageChops.difference(a,b).getbbox() is None,'Resume position differs'
 continued=False
 for _ in range(55):
  t.swipe(100,175,100,85)
  _,words=shot('continuation_check')
  if 'continuereading' in re.sub('[^a-z]','',words.lower()):continued=True;break
 assert continued,'Continuation prompt not shown';E.click('select');time.sleep(.6);shot('continued_page')
 # Create the failed destination via the normal watch URL keyboard.
 E.click('select');E.click('up',4);E.click('select');E.click('up',2);E.click('select');t.start();t.type(base+'/fail');t.done();E.click('select');time.sleep(.7);shot('retry_notice','Retry');E.click('select');time.sleep(.7);shot('retry_success','Retry succeeded')
 (ROOT/'artifacts'/f'improvements-{platform}.txt').write_text('PASS watch bookmark search, resume position after reinstall, direct continuation and retry recovery\n');print('PASS '+platform+' improvements acceptance')
finally:
 if t:t.close()
 if ws:ws.close()
 server.shutdown();server.server_close();thread.join()
