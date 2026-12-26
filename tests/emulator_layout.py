"""Targeted layout check: expanded reader/menu, progress, notice and keyboard controls."""
import json,os,re,subprocess,threading,time
import websocket
import emulator as E
from emulator_input import Touch
ROOT=E.ROOT
state=json.loads((ROOT/'build/emulator.json').read_text());E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
server=E.ThreadingHTTPServer(('127.0.0.1',0),E.Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
log=open(ROOT/'screenshots/layout.log','w');logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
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
 base=f'http://127.0.0.1:{server.server_port}';config({'type':'open','url':base+'/index'});time.sleep(.6)
 E.shot('wisp-reader-top');t=Touch(state['qmp']);t.swipe(100,180,100,60);E.shot('wisp-reader-scrolled')
 # Buttons reach the end of this text chunk. The header must report a fraction of the document.
 E.run('emu-button','click','down','--repeat','240','--interval','15');E.shot('wisp-chunk-end')
 t.tap(100,215);E.shot('wisp-actions-expanded');E.click('down');E.click('select');E.shot('wisp-next-chunk')
 # Settings is the last visible action row after wrapping selection to the end.
 E.click('select');E.click('up');t.tap(100,193);E.shot('wisp-settings-expanded')
 # Returning from settings restores the larger reader. A font-size change reflows it.
 t.tap(100,103);t.swipe(25,100,175,100);E.shot('wisp-reader-font')
 config({'type':'open','url':base+'/plain'});time.sleep(.5);E.shot('wisp-short-page')
 config({'type':'open','url':base+'/index'});time.sleep(.5);E.click('select');t.tap(100,43);E.click('down',2);E.click('select');time.sleep(.5);E.shot('wisp-notice');assert '/failure' in E.seen
 E.click('back');E.click('back');E.shot('wisp-notice-dismissed')
 # Keyboard still reserves its three functional controls and the review confirmation.
 E.click('select');E.click('down',8);E.click('select');time.sleep(.3);E.shot('wisp-home');E.click('up',2);E.click('select');t.start();E.shot('wisp-keyboard');t.type('example.com');t.tap(170,210);E.shot('wisp-review');E.click('back');E.click('back')
 text=(ROOT/'screenshots/layout.log').read_text();assert 'App fault' not in text and 'JS Error' not in text,text;assert '2/4' in text,text
 print('PASS expanded reader and menus, overall progress, next chunk, settings/font reflow, short page, dismissible errors, keyboard and review',flush=True)
finally:
 if t:t.close()
 if ws:ws.close()
 logger.terminate()
 try:logger.wait(timeout=5)
 except subprocess.TimeoutExpired:logger.kill();logger.wait()
 log.close();server.shutdown();server.server_close();thread.join()
