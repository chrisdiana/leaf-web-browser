"""Real touch and button acceptance for URL entry, bookmark editing and appearance."""
import json,math,os,re,socket,subprocess,threading,time
from pathlib import Path
import websocket
import emulator as E
ROOT=E.ROOT
class Touch:
 def __init__(self,port,display=(200,228),viewport=(0,0,200,228),circular=False):
  self.display=display;self.viewport=viewport;self.circular=circular
  self.s=socket.create_connection(('127.0.0.1',port),timeout=5);self.f=self.s.makefile('rwb',buffering=0);self.f.readline();self.q('qmp_capabilities');self.page=0;self.upper=False
 def q(self,name,args=None):
  value={'execute':name}
  if args is not None:value['arguments']=args
  self.f.write((json.dumps(value)+'\n').encode())
  while True:
   r=json.loads(self.f.readline())
   if 'error' in r:raise RuntimeError(r['error'])
   if 'return' in r:return r['return']
 def point(self,x,y,down=None):
  events=[{'type':'abs','data':{'axis':'x','value':int(x*32767/(self.display[0]-1))}},{'type':'abs','data':{'axis':'y','value':int(y*32767/(self.display[1]-1))}}]
  if down is not None:events.append({'type':'btn','data':{'down':down,'button':'left'}})
  self.q('input-send-event',{'events':events})
 def tap(self,x,y):self.point(x,y,True);time.sleep(.035);self.point(x,y,False);time.sleep(.10)
 def swipe(self,x,y,xx,yy):
  self.point(x,y,True)
  for i in range(1,7):self.point(x+(xx-x)*i/6,y+(yy-y)*i/6);time.sleep(.015)
  self.point(xx,yy,False);time.sleep(.15)
 def local_tap(self,x,y):self.tap(self.viewport[0]+x,self.viewport[1]+y)
 def next(self):
  if self.circular:
   self.swipe(200,130,60,130);self.page=(self.page+1)%4;return
  x,y,w,h=self.viewport;self.swipe(x+w*.825,y+h/2,x+w*.175,y+h/2);self.page=(self.page+1)%4
 def round_span(self,y,height,margin=4):
  diameter=self.display[0];center=diameter-1;dy=max(abs(2*y-center),abs(2*(y+height-1)-center));half=math.isqrt(diameter*diameter-dy*dy)
  left=(center-half+1)//2+margin;right=(center+half)//2-margin;return left,max(0,right-left+1)
 def footer(self,index):
  if self.circular:
   left,width=self.round_span(214,26);self.local_tap(left+(index+.5)*width/3,227);return
  self.local_tap((index+.5)*self.viewport[2]/3,self.viewport[3]-18)
 def done(self):self.footer(2)
 def key(self,index):
  if self.circular:
   top=78+(index//4)*32;left,width=self.round_span(top,32);self.local_tap(left+(index%4+.5)*width/4,top+16);return
  x,y,w,h=self.viewport;cell_w=w//4;cell_h=(h-100)//4;self.local_tap((index%4)*cell_w+cell_w//2,64+(index//4)*cell_h+cell_h//2)
 def type(self,text):
  pages=['abcdefghijklmnop','qrstuvwxyz./:-_^','0123456789./:-_@','?&=#%+~!$(),;[]{}']
  for c in text:
   if c==' ':self.footer(1);continue
   wanted=c.isupper()
   if c.isalpha() and wanted!=self.upper:
    while self.page!=1:self.next()
    self.key(15);self.upper=not self.upper
   target=c.lower() if c.isalpha() else c
   p=self.page if target in pages[self.page] else next(i for i,s in enumerate(pages) if target in s)
   while self.page!=p:self.next()
   self.key(pages[p].index(target))
 def start(self):self.page=0;self.upper=False
 def close(self):self.f.close();self.s.close()
def main():
 state=json.loads((ROOT/'build/emulator.json').read_text());E.CONNECTION.extend(['--qemu','127.0.0.1:'+str(state['port']),'--pypkjs','--platform','emery'])
 log=open(ROOT/'screenshots/input.log','w');logger=subprocess.Popen([E.PEBBLE,'logs',*E.CONNECTION],cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,env={**os.environ,'PYTHONUNBUFFERED':'1'})
 server=E.ThreadingHTTPServer(('127.0.0.1',0),E.Handler);thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start();ws=None;t=None
 try:
  E.run('install');time.sleep(1)
  port=int(re.search(r'PHONEPORT=(\d+)',E.run('repl',input="print('PHONEPORT='+str(pebble.transport.pypkjs_port))\n")).group(1))
  ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=25);counter=0
  def config(m):
   nonlocal counter
   counter+=1;ws.send(json.dumps({'id':counter,'method':'sendMessage','target':'pkjs','message':m}))
   while True:
    r=json.loads(ws.recv())
    if r.get('kind')=='reply' and r.get('id')==counter:
     v=json.loads(r['json']);assert v.get('ok',True),v;return v
  base=f'http://127.0.0.1:{server.server_port}';config({'type':'save','bookmarks':[{'label':'Fixture','url':base+'/index'}]});time.sleep(.5)
  t=Touch(state['qmp']);E.click('up',2);E.click('select');t.start();E.shot('touch-keyboard-letters')
  address=base+'/child?x=1&y=2';t.type(address);E.shot('touch-keyboard-symbols');t.tap(170,210);E.shot('touch-url-review');assert '/child?x=1&y=2' not in E.seen
  t.tap(170,210);time.sleep(1);assert '/child?x=1&y=2' in E.seen,E.seen;E.shot('touch-url-opened')
  # Swipes scroll reading; tapping opens actions. Buttons remain available.
  t.swipe(100,150,100,70);E.click('select');E.click('up');t.tap(100,193);E.shot('watch-settings')
  # Cycle all font styles and sizes while checking actual reader screens.
  for style in range(3):
   for size in range(3):
    t.tap(100,103);t.swipe(30,100,170,100);E.shot('font-%d-%d'%(style,size))
    E.click('select');E.click('up');t.tap(100,193)
   t.tap(100,73)
  t.tap(100,43);E.shot('watch-theme')
  # Settings -> bookmarks -> Add. Enter URL and rename through the touch keyboard.
  t.tap(100,133);time.sleep(.5);E.shot('watch-bookmarks');t.tap(100,43);E.shot('watch-bookmark-editor');t.tap(100,73);t.start();t.type(base+'/plain');t.tap(170,210);t.tap(170,210)
  t.tap(100,43);t.start()
  for _ in range(len('New bookmark')):t.tap(33,210)
  t.type('Watch link');t.tap(170,210);t.tap(170,210);E.shot('watch-bookmark-ready');t.tap(100,103);time.sleep(.7)
  saved=config({'type':'state'});assert saved['bookmarks'][-1]=={'label':'Watch link','url':base+'/plain'},saved
  E.shot('watch-bookmark-saved')
  # Edit the new bookmark's URL by inserting at the cursor, then verify persistence.
  t.tap(100,103);time.sleep(.5);t.tap(100,73);t.start();t.type('?a=1');t.tap(170,210);t.tap(170,210);t.tap(100,103);time.sleep(.7)
  saved=config({'type':'state'});assert saved['bookmarks'][-1]['url']==base+'/plain?a=1',saved
  # Cancel a name edit, then delete explicitly. Cancellation must not write.
  t.tap(100,103);time.sleep(.5);t.tap(100,43);t.start();t.type('x');E.click('back');t.tap(100,103);time.sleep(.6);assert config({'type':'state'})['bookmarks'][-1]['label']=='Watch link'
  t.tap(100,103);time.sleep(.5);t.tap(100,133);E.shot('watch-delete-confirm');t.tap(100,73);time.sleep(.6);assert len(config({'type':'state'})['bookmarks'])==1
  E.shot('watch-bookmark-deleted')
  # Back to Settings; turn touch off and restore using buttons (no lockout).
  E.click('back');t.tap(100,163);E.shot('touch-disabled');E.click('select');E.shot('touch-enabled')
  # Verify settings survive app restart, and bookmark data survives phone runtime restart.
  E.run('install');time.sleep(1);ws.close();ws=websocket.create_connection(f'ws://127.0.0.1:{port}/config/{E.UUID}/bridge',timeout=25);state2=config({'type':'state'});assert len(state2['bookmarks'])==1
  E.click('up');E.click('select');E.shot('settings-restored')
  text=(ROOT/'screenshots/input.log').read_text();assert 'PAGE ' in text;assert 'App fault' not in text and 'JS Error' not in text,text
  print('PASS real touch URL entry/review/open, swipe navigation, 9 font combinations, theme, bookmark add/edit/cancel/delete, buttons and persistence',flush=True)
 finally:
  if t:t.close()
  if ws:ws.close()
  logger.terminate()
  try:logger.wait(timeout=5)
  except subprocess.TimeoutExpired:logger.kill();logger.wait()
  log.close();server.shutdown();server.server_close();thread.join()
if __name__=='__main__':main()
