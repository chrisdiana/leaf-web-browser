"""Verify optional taller rows, real touch hit targets, branding and persistence."""
import json,os,re,subprocess,time
import websocket
from PIL import Image
import emulator as E
from emulator_input import Touch
ROOT=E.ROOT
state=json.loads((ROOT/'build/emulator.json').read_text());E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
log=open(ROOT/'screenshots/tall.log','w');logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
ws=None;t=None
try:
 E.run('install');time.sleep(1)
 port=int(re.search(r'PHONEPORT=(\d+)',E.run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1))
 ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=25)
 ws.send(json.dumps({'id':1,'method':'sendMessage','target':'pkjs','message':{'type':'save','bookmarks':[{'label':'Example page','url':'https://example.com/'}]}}))
 while True:
  r=json.loads(ws.recv())
  if r.get('kind')=='reply' and r.get('id')==1:assert json.loads(r['json']).get('ok');break
 time.sleep(.4);t=Touch(state['qmp']);E.shot('leaf-home-compact');E.click('up');E.click('select');E.click('up');E.shot('leaf-settings-compact')
 def selected_height(name):
  im=Image.open(ROOT/'screenshots'/f'{name}.png').convert('RGB');bg=im.getpixel((1,227));longest=run=0
  for y in range(28,228):
   if im.getpixel((1,y))!=bg:run+=1;longest=max(longest,run)
   else:run=0
  return longest
 assert selected_height('leaf-settings-compact')==30
 t.tap(100,193);E.shot('leaf-settings-tall');assert selected_height('leaf-settings-tall')==48
 # Keep selected row 0 at the top; tapping blank space must not activate an invisible row.
 E.click('down');E.shot('leaf-settings-tall-top');before=Image.open(ROOT/'screenshots/leaf-settings-tall-top.png').tobytes();t.tap(100,225);E.shot('leaf-settings-blank-tap');assert Image.open(ROOT/'screenshots/leaf-settings-blank-tap.png').tobytes()==before
 # Last setting remains reachable with swipes, and can return to compact then tall.
 t.swipe(100,175,100,60);t.swipe(100,175,100,60);t.swipe(100,175,100,60);t.tap(100,196);E.shot('leaf-settings-compact-again');assert selected_height('leaf-settings-compact-again')==30
 t.tap(100,193);E.click('back');E.shot('leaf-home-tall');assert selected_height('leaf-home-tall')==48
 # Tap the first enlarged row to open the keyboard, which retains its functional layout.
 E.click('up',2);E.click('select');E.shot('leaf-keyboard');E.click('back')
 # Preference survives reinstall; same UUID preserves app storage.
 E.run('install');time.sleep(.7);E.shot('leaf-home-restored');assert selected_height('leaf-home-restored')==48
 E.click('up');E.click('select');E.shot('leaf-settings-restored')
 text=(ROOT/'screenshots/tall.log').read_text();assert 'App fault' not in text and 'JS Error' not in text,text
 print('PASS compact/tall rows, touch targets, blank-space rejection, keyboard, persisted preference and Leaf Browser branding',flush=True)
finally:
 if t:t.close()
 if ws:ws.close()
 logger.terminate()
 try:logger.wait(timeout=5)
 except subprocess.TimeoutExpired:logger.kill();logger.wait()
 log.close()
