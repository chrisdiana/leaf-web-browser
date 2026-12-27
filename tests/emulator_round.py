"""Round 2 acceptance: real phone HTTP, touch links/typing, buttons and safe UI."""
import csv, io, json, os, re, subprocess, threading, time, sys
from pathlib import Path
import websocket
import emulator as E
from emulator_input import Touch

ROOT = E.ROOT
requests_seen=[]

class Handler(E.BaseHTTPRequestHandler):
 def do_GET(self):
  requests_seen.append(self.path)
  if self.path == '/preview.webp':
   data=(ROOT/'tests/fixtures/webp/colors.webp').read_bytes();kind='image/webp'
  else:
   if self.path.startswith('/linked'):
    body='<title>Linked page</title><main><p>Link reached.</p></main>'
   elif self.path.startswith('/scroll-test'):
    body='<title>Scroll test</title><main>'+''.join('<p>Filler section %d. Words wrap around the circular display.</p>'%i for i in range(6))+'<p><a href="/linked?from=scrolled">Scrolllink</a></p><p>Final round text.</p></main>'
   else:
    body='<title>Round web</title><form role="search" action="/search"><input name="q" type="search"></form><main><a href="/linked">Follow this link</a><p>Clear text on a round screen.</p><img src="/preview.webp" alt="Color preview">'+''.join('<p>Section %d. Keep reading with touch or buttons.</p>'%i for i in range(35))+'</main>'
   data=body.encode();kind='text/html'
  self.send_response(200);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args):pass

def main():
 store='--store' in sys.argv
 statefile=ROOT/('build/store-emulator-gabbro.json' if store else 'build/emulator-gabbro.json')
 if not statefile.exists():subprocess.run([sys.executable,'tests/start_emulator.py','--platform','gabbro',*(['--store'] if store else [])],check=True)
 state=json.loads(statefile.read_text());E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','gabbro'])
 server=E.ThreadingHTTPServer(('127.0.0.1',0),Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
 ws=None;touch=None;logger=None;log=(ROOT/'screenshots/round.log').open('w');checks=[]
 try:
  E.run('install');time.sleep(.7)
  logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
  port=int(re.search(r'PHONEPORT=(\d+)',E.run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1));ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=25);counter=0
  def config(message):
   nonlocal counter
   counter+=1;ws.send(json.dumps({'id':counter,'method':'sendMessage','target':'pkjs','message':message}))
   while True:
    reply=json.loads(ws.recv())
    if reply.get('kind')=='reply' and reply.get('id')==counter:
     result=json.loads(reply['json']);assert result.get('ok',True),result;return result
  def shot(name,expected=None):
   E.shot(name)
   words=subprocess.run(['tesseract',str(ROOT/'screenshots'/f'{name}.png'),'stdout','--psm','6'],capture_output=True,text=True,check=True).stdout
   normalize=lambda s:re.sub('[^a-z0-9]','',s.lower())
   if expected:
    choices=expected if isinstance(expected,tuple) else (expected,)
    assert any(normalize(choice) in normalize(words) for choice in choices),(name,words)
   return words
  base=f'http://127.0.0.1:{server.server_port}'
  E.click('up');E.click('select');E.click('down');shot('gabbro_default_font','Font: Sans');E.click('down');shot('gabbro_default_size','Size: Medium');E.click('down',3);shot('gabbro_default_taller','Taller items: On');E.click('down',2);shot('gabbro_default_images','Images: Off');E.click('back')
  checks.append('PASS fresh Round 2 defaults: Sans Medium, taller items On, images Off')
  current=config({'type':'state'});config({'type':'save','revision':current['revision'],'bookmarks':[{'label':'Round demo','url':base+'/read'},{'label':'Example','url':'https://example.com/'}]});time.sleep(.5)
  touch=Touch(state['qmp'],display=(260,260),viewport=(0,0,260,260),circular=True)
  touch.tap(5,5);shot('gabbro_home','Round demo');checks.append('PASS full-circle Home and ignored touch outside physical screen')
  touch.local_tap(100,124);time.sleep(.5);shot('gabbro_reading','Clear text')
  touch.local_tap(50,62);time.sleep(.5)
  response=shot('gabbro_link_response')
  # Both link gestures must lead to the destination; a long contact
  # exposes the Open link action first.
  if 'openlink' in re.sub('[^a-z]','',response.lower()):E.click('select')
  shot('gabbro_linked',('Linked page','Link reached'));E.click('back');checks.append('PASS real touch link navigation and Back restoration')
  # A link exposed only after scrolling must keep its original source offset.
  config({'type':'open','url':base+'/scroll-test'});time.sleep(.5)
  shot('gabbro_scrolled_start','Filler section 0');found=False
  for attempt in range(24):
   touch.swipe(130,180,130,90);E.shot('gabbro_scrolled_link')
   tsv=subprocess.run(['tesseract',str(ROOT/'screenshots/gabbro_scrolled_link.png'),'stdout','--psm','6','tsv'],capture_output=True,text=True,check=True).stdout
   rows=list(csv.DictReader(io.StringIO(tsv),delimiter='\t'))
   word=next((row for row in rows if re.sub('[^a-z]','',row.get('text','').lower())=='scrolllink'),None)
   if word:
    touch.tap(int(word['left'])+int(word['width'])//2,int(word['top'])+int(word['height'])//2);time.sleep(.5);found=True;break
  assert found,'Scrolled link never became visible'
  response=shot('gabbro_scrolled_link_response')
  if 'openlink' in re.sub('[^a-z]','',response.lower()):E.click('select')
  shot('gabbro_scrolled_linked',('Linked page','Link reached'));assert '/linked?from=scrolled' in requests_seen
  E.click('back')
  for _ in range(16):touch.swipe(130,180,130,90)
  shot('gabbro_reader_bottom','Final round text')
  checks.append('PASS scrolled link source offsets and final text at circular reader bottom')
  config({'type':'open','url':base+'/read'});time.sleep(.5)
  E.click('select');E.click('select');shot('gabbro_links','Follow this link');E.click('back');E.click('select');E.click('up');E.click('select')
  E.click('select');E.click('back');shot('gabbro_dark','Clear text');checks.append('PASS button menus, links and dark reading')
  E.click('select');E.click('up');E.click('select');E.click('select')
  E.click('down',5);shot('gabbro_taller_default','Taller items: On');E.click('down',2);E.click('select');shot('gabbro_settings','Images: On');E.click('back');E.click('down',2);time.sleep(1.3);shot('gabbro_image','Color preview');checks.append('PASS taller settings, optional inline WebP and scrolling')
  E.click('select');E.click('up',4);E.click('select');E.click('up',2);E.click('select')
  E.shot('gabbro_keyboard');touch.start();touch.type(base+'/linked');touch.done();shot('gabbro_url_review','Open page');touch.local_tap(130,227);time.sleep(.7);shot('gabbro_url_opened',('Linked page','Link reached'));checks.append('PASS round touch keyboard, URL review and navigation')
  E.click('back');E.click('select');E.click('up');E.click('select');E.click('up',2);E.click('select');touch.start();touch.type('small web');touch.done();shot('gabbro_search','small web');checks.append('PASS search text and confirmation inside circular controls')
  E.run('install');time.sleep(.7);log.flush();evidence=(ROOT/'screenshots/round.log').read_text();assert 'App fault' not in evidence and 'JS Error' not in evidence;assert 'Still allocated <0B>' in evidence
  checks.append('PASS clean exit with zero remaining allocations')
  (ROOT/'artifacts/round-validation.txt').write_text('\n'.join(checks)+'\n');print('\n'.join(checks),flush=True)
 finally:
  if touch:touch.close()
  if ws:ws.close()
  if logger:
   logger.terminate()
   try:logger.wait(timeout=5)
   except subprocess.TimeoutExpired:logger.kill();logger.wait()
  log.close();server.shutdown();server.server_close();thread.join()

if __name__=='__main__':main()
