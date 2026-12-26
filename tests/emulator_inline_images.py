"""Mixed text/image scrolling, lazy loads, link geometry and retained image list."""
import csv,io,json,os,re,subprocess,threading,time
import websocket
from PIL import Image,ImageDraw
import emulator as E
from emulator_input import Touch
state=json.loads((E.ROOT/'build/emulator.json').read_text());E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
pattern=Image.new('RGB',(224,112),'white');draw=ImageDraw.Draw(pattern);draw.rectangle((0,0,111,55),fill='red');draw.rectangle((112,0,223,55),fill='lime');draw.rectangle((0,56,111,111),fill='blue');buffer=io.BytesIO();pattern.save(buffer,'PNG');picture=buffer.getvalue()
seen=[];release=threading.Event()
class Handler(E.BaseHTTPRequestHandler):
 def do_GET(self):
  seen.append(self.path)
  if self.path in ['/one.png','/two.png']:
   if self.path=='/one.png':release.wait(12)
   body=picture;kind='image/png'
  elif self.path=='/child':body=b'<title>Linked result</title><main>Correct link after image.</main>';kind='text/html'
  else:body=('<title>Inline fixture</title><main><p>Before picture.</p><img src="/one.png" alt="First colors"><p><a href="/child">After image link</a></p>'+''.join('<p>Paragraph %d. More text while scrolling.</p>'%i for i in range(8))+'<img src="/two.png" alt="Second colors"><p>End of document.</p></main>').encode();kind='text/html'
  self.send_response(200);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(body)));self.end_headers()
  try:self.wfile.write(body)
  except (BrokenPipeError,ConnectionResetError):pass
 def log_message(self,*args):pass
server=E.ThreadingHTTPServer(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
log=open(E.ROOT/'screenshots/inline-images.log','w');logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=E.ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
ws=None;t=None
try:
 E.run('install');time.sleep(1);port=int(re.search(r'PHONEPORT=(\d+)',E.run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1));counter=0
 ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=25)
 def config(m):
  global counter
  counter+=1;ws.send(json.dumps({'id':counter,'method':'sendMessage','target':'pkjs','message':m}))
  while True:
   r=json.loads(ws.recv())
   if r.get('kind')=='reply' and r.get('id')==counter:
    value=json.loads(r['json']);assert value.get('ok',True),value;return value
 def capture(name):
  E.shot(name);path=str(E.ROOT/'screenshots'/f'{name}.png')
  return ' '.join(subprocess.run(['tesseract',path,'stdout','--psm','6'],capture_output=True,text=True,check=True).stdout.lower().split())
 def colors_visible(name):
  E.shot(name);im=Image.open(E.ROOT/'screenshots'/f'{name}.png').convert('RGB');red=blue=0
  for y in range(28,228):
   for x in range(30,170):
    r,g,b=im.getpixel((x,y));red+=r>g+70 and r>b+70;blue+=b>r+60 and b>g+60
  return red>300 and blue>300
 t=Touch(state['qmp'])
 E.click('up');E.click('select');E.click('up')
 if 'images: off' in capture('inline-images-setting'):E.click('select')
 E.click('back');base=f'http://127.0.0.1:{server.server_port}';config({'type':'open','url':base+'/page'});time.sleep(.8)
 assert '/one.png' in seen,seen;assert '/two.png' not in seen,seen
 E.click('down');text=capture('inline-image-loading-scroll');assert 'loading from phone' not in text and 'phone timeout' not in text,text
 release.set()
 for _ in range(6):
  time.sleep(.5)
  if colors_visible('inline-image-with-text'):break
 else:raise AssertionError(('Inline preview did not appear',capture('inline-image-failure'),(E.ROOT/'screenshots/inline-images.log').read_text()))
 assert '/two.png' not in seen,seen
 # Find the text link after the image, then tap it using actual OCR geometry.
 location=None
 for _ in range(12):
  E.shot('inline-link-hit');tsv=subprocess.run(['tesseract',str(E.ROOT/'screenshots/inline-link-hit.png'),'stdout','--psm','6','tsv'],capture_output=True,text=True,check=True).stdout
  for word in csv.DictReader(io.StringIO(tsv),delimiter='\t'):
   if word['text'].strip().lower()=='after':location=(int(word['left'])+int(word['width'])//2,int(word['top'])+int(word['height'])//2)
  if location:break
  E.click('down')
 assert location,'Link below image not found';t.tap(*location);time.sleep(.7);assert '/child' in seen,seen;assert 'correct link' in capture('inline-image-followed-link')
 E.click('back');time.sleep(.7);assert config({'type':'state'})['url']==base+'/page'
 E.click('up',20);time.sleep(.7);assert seen.count('/one.png')==1,seen
 # Lower images stay unloaded until their slot reaches the viewport.
 for _ in range(16):
  if '/two.png' in seen:break
  E.click('down',3);time.sleep(.5)
 assert '/two.png' in seen,seen;time.sleep(1);capture('inline-second-image')
 # The separate image list remains usable.
 E.click('select');E.click('up',2);E.click('select');time.sleep(.5);assert 'first colors' in capture('inline-retained-image-list')
 E.click('select');time.sleep(.7);capture('inline-list-viewer');E.click('back');E.click('back')
 # Disabling images collapses the slots and frees the preview.
 E.click('select');E.click('up');E.click('select');E.click('up');E.click('select');assert 'images: off' in capture('inline-images-disabled');E.click('back');capture('inline-images-collapsed')
 ws.close();ws=None;E.run('install');time.sleep(.7)
 text=(E.ROOT/'screenshots/inline-images.log').read_text();assert 'App fault' not in text and 'JS Error' not in text,text;assert 'Still allocated <0B>' in text,text
 print('PASS inline placement, scrolling during download, lazy second image, link hit testing, cache reuse, image list, disabling and allocation cleanup',flush=True)
finally:
 release.set()
 if t:t.close()
 if ws:ws.close()
 logger.terminate()
 try:logger.wait(timeout=5)
 except subprocess.TimeoutExpired:logger.kill();logger.wait()
 log.close();server.shutdown();server.server_close();thread.join()
