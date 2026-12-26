"""Bounded on-demand image previews over the actual watch/phone transport."""
import io,json,os,re,subprocess,threading,time
import websocket
from PIL import Image,ImageDraw
import emulator as E
from emulator_input import Touch
state=json.loads((E.ROOT/'build/emulator.json').read_text())
E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
pattern=Image.new('RGB',(224,112),'white');draw=ImageDraw.Draw(pattern)
draw.rectangle((0,0,111,55),fill='red');draw.rectangle((112,0,223,55),fill='lime');draw.rectangle((0,56,111,111),fill='blue')
files={}
for kind,extension in [('PNG','png'),('JPEG','jpg'),('WEBP','webp')]:
 stream=io.BytesIO();pattern.save(stream,kind);files['/photo.'+extension]=stream.getvalue()
seen=[]
class Handler(E.BaseHTTPRequestHandler):
 def do_GET(self):
  seen.append(self.path)
  if self.path in files:body=files[self.path];kind='image/png' if self.path.endswith('png') else 'image/webp' if self.path.endswith('webp') else 'image/jpeg'
  elif self.path=='/bad.svg':body=b'<svg/>';kind='image/svg+xml'
  else:body=b'<title>Picture fixture</title><main><p>Picture text persists.</p><img src="/photo.png" alt="PNG colors"><img src="/photo.jpg" alt="JPEG colors"><img src="/photo.webp" alt="WebP colors"><img src="/bad.svg" alt="Unsupported SVG"></main>';kind='text/html'
  self.send_response(200);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
 def log_message(self,*args):pass
server=E.ThreadingHTTPServer(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
log=open(E.ROOT/'screenshots/images.log','w');logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=E.ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
ws=None;t=None
try:
 E.run('install');time.sleep(1)
 port=int(re.search(r'PHONEPORT=(\d+)',E.run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1))
 counter=0
 def connect():return websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=25)
 ws=connect()
 def config(m):
  global counter
  counter+=1;ws.send(json.dumps({'id':counter,'method':'sendMessage','target':'pkjs','message':m}))
  while True:
   r=json.loads(ws.recv())
   if r.get('kind')=='reply' and r.get('id')==counter:
    v=json.loads(r['json']);assert v.get('ok',True),v;return v
 def capture(name):
  E.shot(name)
  return ' '.join(subprocess.run(['tesseract',str(E.ROOT/'screenshots'/f'{name}.png'),'stdout','--psm','6'],capture_output=True,text=True,check=True).stdout.lower().split())
 def image_shot(name):
  for _ in range(8):
   time.sleep(.5);E.shot(name);im=Image.open(E.ROOT/'screenshots'/f'{name}.png').convert('RGB')
   points=[im.getpixel(p) for p in [(72,114),(128,114),(72,142),(128,142)]]
   if points[0][0]>max(points[0][1:])+80 and points[1][1]>max(points[1][0],points[1][2])+60 and points[2][2]>max(points[2][:2])+60 and min(points[3])>240:return
  raise AssertionError(('Preview colors not displayed',points,(E.ROOT/'screenshots/images.log').read_text()))
 t=Touch(state['qmp'])
 E.click('up');E.click('select');E.click('up');label=capture('images-setting-start')
 if 'images: on' in label:E.click('select')
 assert 'images: off' in capture('images-disabled')
 E.click('back')
 base=f'http://127.0.0.1:{server.server_port}'
 config({'type':'open','url':base+'/page'});time.sleep(1);assert seen==['/page'],seen
 E.click('select');E.click('up',2);E.click('select');assert 'enable images' in capture('images-disabled-notice');assert seen==['/page']
 E.click('back');E.click('back');E.click('select');E.click('up');E.click('select');E.click('up');E.click('select');assert 'images: on' in capture('images-enabled');E.click('back')
 E.click('select');E.click('up',2);E.click('select');time.sleep(.5);assert 'png colors' in capture('image-list')
 t.tap(40,43);image_shot('image-png-preview');assert '/photo.png' in seen
 E.click('back');E.click('down');E.click('select');image_shot('image-jpeg-preview');assert '/photo.jpg' in seen
 E.click('back');E.click('down');E.click('select');image_shot('image-webp-preview');assert '/photo.webp' in seen
 E.click('back');E.click('down');E.click('select');time.sleep(.7);assert 'webp' in capture('image-format-error')
 E.click('back');E.click('back');assert 'picture text persists' in capture('image-text-restored');assert config({'type':'state'})['url']==base+'/page'
 # Interrupted image requests keep the existing document and free partial previews.
 E.click('select');E.click('up',2);E.click('select');time.sleep(.3);E.click('select');E.click('back');time.sleep(.5);E.click('back');assert config({'type':'state'})['url']==base+'/page'
 ws.close();ws=None;E.run('install');time.sleep(1);ws=connect();E.click('up');E.click('select');E.click('up');assert 'images: on' in capture('images-setting-persisted');E.click('select')
 text=(E.ROOT/'screenshots/images.log').read_text();assert 'App fault' not in text and 'JS Error' not in text,text
 assert 'Still allocated <0B>' in text,text
 print('PASS opt-in persistence, no downloads while disabled, PNG/JPEG/WebP resize/colors/stream, unsupported format, cancel, text restoration and no leaked watch allocations',flush=True)
finally:
 if t:t.close()
 if ws:ws.close()
 logger.terminate()
 try:logger.wait(timeout=5)
 except subprocess.TimeoutExpired:logger.kill();logger.wait()
 log.close();server.shutdown();server.server_close();thread.join()
