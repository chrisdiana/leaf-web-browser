'use strict';
const assert=require('assert'),H=require('../src/pkjs/html'),B=require('../src/pkjs/browser'),BK=require('../src/pkjs/bookmarks'),fs=require('fs'),vm=require('vm');
let checks=0;function test(name,fn){fn();checks++;console.log('PASS '+name);}
const url='https://example.com/a/b';
test('HTML structure, article extraction, entities, links, hidden content and code',()=>{
 let p=H.parse('<head><title>Test &amp; title</title><style>BAD</style></head><nav>Navigation</nav><main><h1>Hello</h1><p>A &amp; B <a href="../next?q=1&amp;x=2">Next page</a>.</p><pre>  const x = 1;\n    x++;</pre><div hidden>SECRET</div><script>BAD</script></main>',url);
 assert.equal(p.title,'Test & title');assert(p.full.text.includes('Navigation'));assert(!p.main.text.includes('Navigation'));assert(p.main.text.includes('A & B Next page [1].'));assert(p.main.text.includes('  const x = 1;\n    x++;'));assert(!/SECRET|BAD/.test(p.full.text));assert.equal(p.main.links[0].url,'https://example.com/next?q=1&x=2');
});
test('incremental chunks preserve parser states',()=>{let html='<main>A &amp; <a href="/x">link</a><script>foo</script><!-- removed --><p>end</p></main>';let expected=H.parse(html,url);for(let size=1;size<20;size++){let p=new H.Parser(url);for(let i=0;i<html.length;i+=size)p.feed(html.slice(i,i+size));assert.deepEqual(p.finish(),expected);}});
test('relative URLs, base elements, protocols and credentials',()=>{
 assert.equal(H.resolve(url,'../c'),'https://example.com/c');assert.equal(H.resolve(url,'/root'),'https://example.com/root');assert.equal(H.resolve(url,'?a=2'),url+'?a=2');assert.equal(H.resolve(url,'//other.org/x'),'https://other.org/x');
 for(const bad of ['javascript:alert(1)','data:text/html,hi','file:///tmp/x','https://user:pass@example.com/','https://example.com/a b'])assert.throws(()=>H.resolve(url,bad));
 assert.equal(H.parse('<head><base href="https://other.org/f/"></head><a href="x">X</a>',url).full.links[0].url,'https://other.org/f/x');
});
test('malformed HTML, nesting, tags, long words and text/link limits stay bounded',()=>{
 let p=H.parse('<main>'+('x'.repeat(160000))+'</main>',url);assert(p.full.text.length<=H.LIMIT);assert(p.full.truncated);assert(p.full.text.length+p.main.text.length<=H.LIMIT);
 p=H.parse('<div>'.repeat(300)+'data',url);assert(p.full.truncated);
 p=H.parse('<a href="/x">x</a>'.repeat(250),url);assert.equal(p.full.links.length,200);assert(p.full.truncated);
 for(const html of ['<a href="oops','hello &bad','<div style="display:none">secret</div>hi','x<'+('y'.repeat(5000))+'>end']){p=H.parse(html,url);assert(p.full.text.length<=H.LIMIT);}
});
function storage(){const data={};return {getItem:k=>data[k]||null,setItem:(k,v)=>{data[k]=v;}};}
function setup(){let calls=[],pending=[];let b=new B.Browser(storage(),(u,done)=>{calls.push(u);pending.push((e,v)=>done(e,v&&Object.assign({},v,{url:u})));return ()=>{};});return {b,calls,pending,finish(text,type='text/html'){pending.shift()(null,{url:calls[calls.length-1],type,text});}};}
function cmd(b,m){let out;b.command(m,(e,r)=>{if(e)throw e;out=r;});return out;}
test('pages, links and full-page mode do not truncate long documents on watch',()=>{
 let t=setup(),result;t.b.open(url,{},(e,r)=>{assert.ifError(e);result=r;});t.finish('<nav>MENU</nav><main><a href="/next">Next</a><p>'+('word '.repeat(1800))+'</p></main>');
 assert(result.length<3500);assert(!result.includes('MENU'));assert.equal(t.b.links().length,1);assert(cmd(t.b,{Op:'links',Choice:0}).includes('Next'));
 const d=t.b.current;const c=t.b.collector(d),pages=B.paginate(c);assert(pages.length>1);assert.equal(pages.map(p=>c.text.slice(p.start,p.end)).join(''),c.text);
 cmd(t.b,{Op:'page',Choice:1,Page:0});assert.equal(d.page,1);cmd(t.b,{Op:'full'});assert(t.b.page().includes('MENU'));
});
test('history preserves reading position through cache eviction and failed reload',()=>{
 let t=setup();for(let i=0;i<7;i++){t.b.open('https://example.com/'+i,{},()=>{});t.finish('<main>'+('Read '.repeat(900))+'</main>');t.b.current.page=1;t.b.current.scroll=i+3;}
 assert.equal(t.b.cache.length,5);assert.equal(t.b.history.length,6);t.b.back(()=>{});assert.equal(t.b.current.url,'https://example.com/5');assert.equal(t.b.current.page,1);assert.equal(t.b.current.scroll,8);
 for(let i=0;i<3;i++)t.b.back(()=>{});let before=t.b.current,history=t.b.history.length;t.b.back(()=>{});t.pending.shift()(Error('offline'));assert.equal(t.b.current,before);assert.equal(t.b.history.length,history);
 t.b.back(()=>{});t.finish('Recovered','text/plain');assert.equal(t.b.current.url,'https://example.com/1');assert.equal(t.b.history.length,1);t.b.back(()=>{});t.finish('Oldest','text/plain');assert.equal(t.b.current.url,'https://example.com/0');assert.equal(t.b.history.length,0);
});
test('cancelled fetch cannot replace newer navigation; errors preserve readable page',()=>{
 let t=setup();t.b.open(url,{},()=>{});t.finish('first','text/plain');let first=t.b.current;
 t.b.open(url+'/old',{},()=>assert.fail('cancelled callback'));t.b.open(url+'/new',{},()=>{});t.pending.shift()(null,{url:url+'/old',type:'text/plain',text:'OLD'});assert.equal(t.b.current,first);t.finish('NEW','text/plain');assert(t.b.page().includes('NEW'));
 let current=t.b.current;t.b.open(url+'/fail',{},e=>assert(e));t.pending.shift()(Error('failed'));assert.equal(t.b.current,current);
});
test('bookmark validation, persistence and limits',()=>{
 let t=setup();assert.throws(()=>t.b.saveBookmarks([{label:'',url:url}]));t.b.saveBookmarks(Array(125).fill({label:'a',url:url}));assert.equal(t.b.bookmarks.length,125);
 t.b.saveBookmarks([{label:'Custom',url:'example.com'}]);assert.equal(t.b.bookmarks[0].url,'https://example.com/');assert.equal(new B.Browser(t.b.storage).bookmarks[0].label,'Custom');
});
test('watch bookmark add/edit/delete use shared persistence and reject stale revisions',()=>{
 let t=setup(),b=t.b;let rev=b.bookmarkRevision;
 assert(cmd(b,{Op:'bookmarkList'}).startsWith('@revision\t'+rev));
 cmd(b,{Op:'bookmarkSave',Revision:rev,Choice:'-1',Label:'Watch',Url:'example.org/a?x=1&y=2'});
 assert.equal(b.bookmarks.at(-1).url,'https://example.org/a?x=1&y=2');
 let id=b.bookmarks.length-1;rev=b.bookmarkRevision;
 assert(cmd(b,{Op:'bookmarkGet',Revision:rev,Choice:String(id)}).includes('Watch\nhttps://'));
 cmd(b,{Op:'bookmarkSave',Revision:rev,Choice:String(id),Label:'Renamed',Url:'https://example.org/edited'});
 assert.equal(b.bookmarks[id].label,'Renamed');
 let before=JSON.stringify(b.bookmarks);assert.throws(()=>cmd(b,{Op:'bookmarkDelete',Revision:rev,Choice:String(id)}),/changed/);assert.equal(JSON.stringify(b.bookmarks),before);
 cmd(b,{Op:'bookmarkDelete',Revision:b.bookmarkRevision,Choice:String(id)});assert.equal(b.bookmarks.length,2);
 assert.equal(new B.Browser(b.storage).bookmarkRevision,b.bookmarkRevision);
 assert.throws(()=>cmd(b,{Op:'bookmarkSave',Revision:b.bookmarkRevision,Choice:'-1',Label:'',Url:url}));
 b.saveBookmarks([]);assert(cmd(b,{Op:'bookmarkList'}).includes('@total\t0'));
 for(let i=0;i<125;i++)cmd(b,{Op:'bookmarkSave',Revision:b.bookmarkRevision,Choice:'-1',Label:'B'+i,Url:url});
 cmd(b,{Op:'bookmarkSave',Revision:b.bookmarkRevision,Choice:'-1',Label:'More',Url:url});assert.equal(b.bookmarks.length,126);
});
test('large bookmark collections are paged without loss on Home or the edit manager',()=>{
 let t=setup(),b=t.b;b.saveBookmarks(Array.from({length:1001},(_,i)=>({label:'Bookmark '+i,url:'https://example.org/'+i})));
 for(const op of ['home','bookmarkList']){let collected=[];for(let offset=0;offset<1001;offset+=24){let text=cmd(b,{Op:op,Choice:offset});assert(text.length<3500);if(op==='home')assert(text.split('\n')[3].startsWith('resume\t'));text.split('\n').forEach(row=>{if(/^\d+\t/.test(row))collected.push(+row.split('\t')[0]);});}assert.deepEqual(collected,Array.from({length:1001},(_,i)=>i));}
 let rev=b.bookmarkRevision;b.saveBookmarks(b.bookmarks.slice().reverse());assert.throws(()=>cmd(b,{Op:'bookmarkOpen',Choice:0,Revision:rev}),/changed/);
});
test('bookmark backup validation, roundtrip and storage failure preserve existing data',()=>{
 let list=Array.from({length:300},(_,i)=>({label:'Page '+i,url:'https://example.org/'+i}));assert.deepEqual(BK.parse(BK.stringify(list)),list);assert.deepEqual(BK.parse(JSON.stringify(list)),list);
 for(const bad of ['nope','{}','{"version":2,"bookmarks":[]}','{"version":1,"bookmarks":[{"label":"bad","url":"javascript:alert(1)"}]}'])assert.throws(()=>BK.parse(bad));
 let t=setup(),before=t.b.bookmarks,rev=t.b.bookmarkRevision;t.b.storage.setItem=()=>{throw Error('Storage full');};assert.throws(()=>t.b.saveBookmarks(list),/Storage full/);assert.equal(t.b.bookmarks,before);assert.equal(t.b.bookmarkRevision,rev);
});
test('Leaf Web Browser exports keep the old Leaf Browser backup format compatible',()=>{
 let old={app:'Leaf Browser',version:1,bookmarks:[{label:'Saved',url:'https://example.org/'}]};let imported=BK.parse(JSON.stringify(old));assert.equal(imported[0].label,'Saved');let exported=JSON.parse(BK.stringify(imported));assert.equal(exported.app,'Leaf Web Browser');assert.deepEqual(exported.bookmarks,old.bookmarks);
});
test('legacy bookmark data migrates atomically without changing saved entries',()=>{
 let store=storage();store.setItem('browser-bookmarks',JSON.stringify([{label:'Old bookmark',url:url}]));store.setItem('browser-bookmark-revision','42');let b=new B.Browser(store);assert.equal(b.bookmarkRevision,42);assert.equal(b.bookmarks[0].label,'Old bookmark');b.addBookmark('New','https://new.example/');let restored=new B.Browser(store);assert.equal(restored.bookmarkRevision,43);assert.equal(restored.bookmarks.length,2);assert.equal(restored.bookmarks[0].label,'Old bookmark');
});
test('holding a link previews actions and saves without opening its destination',()=>{
 let t=setup();t.b.open(url,{},()=>{});t.finish('<main><a href="/held">Held link</a></main>');let calls=t.calls.length;assert(cmd(t.b,{Op:'holdLink',Choice:1}).startsWith('LINK\n1\nHeld link'));assert.equal(t.calls.length,calls);
 assert.equal(cmd(t.b,{Op:'bookmarkLink',Choice:1}),'Link bookmarked');assert.equal(t.b.bookmarks.at(-1).url,'https://example.com/held');let count=t.b.bookmarks.length;assert.equal(cmd(t.b,{Op:'bookmarkLink',Choice:1}),'Link already bookmarked');assert.equal(t.b.bookmarks.length,count);assert.equal(t.calls.length,calls);
});
test('watch URL entry normalizes addresses and preserves previous page on failure',()=>{
 let t=setup();t.b.command({Op:'openUrl',Url:'example.org/path?a=1&b=2'},()=>{});assert.equal(t.calls[0],'https://example.org/path?a=1&b=2');t.finish('Opened','text/plain');
 let old=t.b.current;t.b.command({Op:'openUrl',Url:'https://example.org/fail'},e=>assert(e));t.pending.shift()(Error('offline'));assert.equal(t.b.current,old);
});
test('site search uses the current HTML form, hidden fields, history and result links',()=>{
 let t=setup(),b=t.b;b.open(url,{},()=>{});t.finish('<form action="/find?obsolete=1" role="search"><input type="hidden" name="scope" value="articles &amp; guides"><input name="q"><button>Search</button></form><main>Previous page</main>');let previous=b.current;
 let count=t.calls.length;assert.equal(cmd(b,{Op:'searchReady'}),'SEARCH');assert.equal(t.calls.length,count);
 b.command({Op:'siteSearch',Url:'  moon landing & space/#?  '},(e,r)=>{assert.ifError(e);assert(r.includes('Search results'));});
 assert.equal(t.calls.at(-1),'https://example.com/find?scope=articles+%26+guides&q=moon+landing+%26+space%2F%23%3F');
 t.finish('<main>Search results <a href="/article/moon">Moon</a></main>');assert.equal(b.links()[0].url,'https://example.com/article/moon');assert.equal(b.history.length,1);
 b.back(()=>{});assert.equal(b.current,previous);
 count=t.calls.length;for(const query of ['', '   ', 'a'.repeat(385), null])b.command({Op:'siteSearch',Url:query},e=>assert(e));assert.equal(t.calls.length,count);
 b.command({Op:'siteSearch',Url:'another query'},e=>assert(e));t.pending.shift()(Error('offline'));assert.equal(b.current,previous);
 let wiki=setup();wiki.b.open('https://en.wikipedia.org/wiki/Main_Page',{},()=>{});wiki.finish('<form action="/w/index.php" id="searchform"><input type="search" name="search"><input type="hidden" name="title" value="Special:Search"></form><main>Wikipedia</main>');
 wiki.b.command({Op:'siteSearch',Url:'pebble watch'},()=>{});assert.equal(wiki.calls.at(-1),'https://en.wikipedia.org/w/index.php?search=pebble+watch&title=Special%3ASearch');
 let empty=setup();empty.b.command({Op:'searchReady'},e=>assert(/Open a webpage/.test(e.message)));empty.b.open(url,{},()=>{});empty.finish('No form','text/plain');empty.b.command({Op:'siteSearch',Url:'query'},e=>assert(/No supported search/.test(e.message)));
});
test('search form parsing is incremental, bounded and excludes unsupported forms',()=>{
 const html='<base href="https://other.example/base/"><form role="search" action="find"><input type="hidden" name="scope" value="a&amp;b"><input type="search" name="term"></form><main>Text</main>';
 const expected=H.parse(html,url);assert.equal(expected.search.action,'https://other.example/base/find');assert.equal(expected.search.fields[0].value,'a&b');
 for(let size=1;size<25;size++){let p=new H.Parser(url);for(let i=0;i<html.length;i+=size)p.feed(html.slice(i,i+size));assert.deepEqual(p.finish(),expected);}
 for(const form of [
  '<form method="post"><input type="search" name="q"></form>',
  '<form action="javascript:alert(1)"><input type="search" name="q"></form>',
  '<form><input name="username"><input type="password" name="password"></form>',
  '<form><input name="email"></form>',
  '<form hidden><input type="search" name="q"></form>',
  '<form><input type="search" name="q" disabled></form>',
  '<form><fieldset disabled><input type="search" name="q"></fieldset></form>',
  '<form><input name="q"><input name="other"></form>',
  '<form><input name="q"><select name="scope"></select></form>',
  '<form><input name="q">'+'<input type="hidden" name="x" value="1">'.repeat(17)+'</form>'
 ])assert.equal(H.parse(form+'<main>text</main>',url).search,null,form);
 assert.equal(H.parse('<form><input name="q"></form>',url).search.action,url);
});
test('link hit lookup uses anchor and marker ranges within the current text page',()=>{
 let t=setup();t.b.open(url,{},()=>{});t.finish('<nav><a href="/nav">Outside</a></nav><main><p>Before <a href="/first">First link</a> after <a href="/second">Second link</a></p>'+('words '.repeat(550))+'<a href="/later">Later link</a></main>');
 let b=t.b,text=b.collector(b.current).text,first=text.indexOf('First link'),second=text.indexOf('Second link');
 assert.equal(b.linkAt(first).url,'https://example.com/first');assert.equal(b.linkAt(first+11).url,'https://example.com/first');assert.equal(b.linkAt(second+2).url,'https://example.com/second');assert.equal(b.linkAt(0),null);assert.equal(b.linkAt(99999),null);assert.equal(b.linkAt(-1),null);
 cmd(b,{Op:'page',Choice:1,Page:0});let range=B.paginate(b.collector(b.current))[1],offset=text.indexOf('Later link')-range.start;assert.equal(b.linkAt(offset).url,'https://example.com/later');
 cmd(b,{Op:'full'});assert.equal(b.linkAt(0).url,'https://example.com/nav');
});
test('touch link command opens its destination while plain text only opens actions',()=>{
 let t=setup();t.b.open(url,{},()=>{});t.finish('<main><p>Before <a href="/tapped">Tap target</a> after</p></main>');let b=t.b,c=b.collector(b.current),n=t.calls.length;
 assert.equal(cmd(b,{Op:'tapLink',Choice:0}),'NO_LINK');assert.equal(t.calls.length,n);assert.equal(b.history.length,0);
 b.command({Op:'tapLink',Choice:c.text.indexOf('Tap target')+3},(e,result)=>{assert.ifError(e);assert(result.includes('Destination'));});assert.equal(t.calls.at(-1),'https://example.com/tapped');t.finish('Destination','text/plain');assert.equal(b.history.length,1);
 b.back(()=>{});assert(b.page().includes('Tap target'));
});
test('large link menus are paginated within wire limit',()=>{let t=setup();t.b.open(url,{},()=>{});t.finish('<a href="/x">x</a>'.repeat(150));let rows=cmd(t.b,{Op:'links',Choice:0});assert(rows.includes('more\t'));assert(rows.length<3500);assert(cmd(t.b,{Op:'links',Choice:30}).startsWith('31\t'));});
test('inline image positions survive extraction, pagination and link offsets within the wire bound',()=>{
 let t=setup();t.b.open(url,{},()=>{});t.finish('<nav>Outside<img src="/outside.png"></nav><main><p>'+('words '.repeat(450))+'</p>'+Array.from({length:32},(_,i)=>'<img src="/image'+i+'.png" alt="Picture '+i+'"><a href="/next'+i+'">After '+i+'</a>').join('')+'</main>');
 let b=t.b,c=b.collector(b.current),ranges=B.paginate(c);assert(c.images.length>1);assert(!c.text.includes('Outside'));
 let found=0;for(let i=0;i<ranges.length;i++){b.current.page=i;let wire=b.page();assert(wire.length<=3500);let lines=wire.split('\n'),count=+lines[0].split('\t')[6],spans=count?lines[2].split(';').map(row=>row.split(',').map(Number)):[],text=lines.slice(count?3:2).join('\n');assert.equal(spans.length,count);for(const [id,start,end] of spans){assert(id>=0&&id<32);assert(text.slice(start,end).startsWith('[Image '));assert(start===0||text[start-1]==='\n');assert(end===text.length||text[end-1]==='\n');found++;}let next=text.indexOf('After ');if(next>=0)assert(b.linkAt(next));}
 assert.equal(found,c.images.length);assert.equal(ranges.map(p=>c.text.slice(p.start,p.end)).join(''),c.text);
 let p=H.parse('<main>Before<img src="/same.png" alt="Picture">Between<img src="/same.png" alt="Picture">After</main>',url);assert.equal(p.images.length,1);assert.equal(p.main.images.length,2);assert.equal(p.main.images[0].id,p.main.images[1].id);
});
function sandbox(){let handlers={},sent=[],ack=[],timers=[],store=storage(),requests=[];
 class XHR{open(method,url){this.url=url;}send(){requests.push(this);}abort(){if(this.onabort)this.onabort();}getResponseHeader(n){return this.headers&&this.headers[n]||null;}}
 let context={console,localStorage:store,XMLHttpRequest:XHR,setTimeout:f=>{timers.push(f);return timers.length;},clearTimeout:()=>{},Date,Math,require:name=>{if(name==='./bookmarks')return BK;if(name==='./browser'){return {Browser:class extends B.Browser{constructor(s){super(s,(u,done)=>{let xhr={url:u,done};requests.push(xhr);return ()=>{};});}}};}throw Error(name);},Pebble:{addEventListener:(n,f)=>handlers[n]=f,sendAppMessage:(m,ok)=>{sent.push(m);ack.push(ok);},sendConfigMessage:()=>{},openURL:()=>{}}};vm.runInNewContext(fs.readFileSync(require.resolve('../src/pkjs/index'),'utf8'),context);return {context,handlers,sent,ack,requests,drain(){while(ack.length)ack.shift()();}};
}
test('actual phone entrypoint: session handshake, ACK ordering and stale-transfer cancellation',()=>{
 let s=sandbox();s.handlers.ready();let sid=s.sent[0].Session;s.drain();s.handlers.appmessage({payload:{Op:'home',Request:1,Session:sid}});assert.equal(s.sent.length,2);s.drain();
 s.handlers.appmessage({payload:{Op:'bookmarkOpen',Choice:'0',Request:2,Session:sid}});s.requests.shift().done(null,{url:url,type:'text/plain',text:'a'.repeat(3000)});let start=s.sent.length;assert(s.sent[start-1].Request===2);assert.equal(s.ack.length,1);
 s.handlers.appmessage({payload:{Op:'cancel',Request:3,Session:sid}});s.drain();assert.equal(s.sent.length,start,'cancelled chunks must stop');assert.equal(s.context.browser.current,null);assert.equal(s.context.browser.history.length,0);
 s.handlers.appmessage({payload:{Op:'home',Request:4,Session:sid}});let inFlight=s.sent.length;s.handlers.appmessage({payload:{Op:'home',Request:6,Session:sid}});assert.equal(s.sent.length,inFlight,'superseding response must wait for prior ACK');s.drain();assert(s.sent.some(m=>m.Request===6));
 s.handlers.appmessage({payload:{Op:'home',Request:5,Session:'wrong'}});assert.equal(s.sent[s.sent.length-1].Request,0);
});
test('image transport sends bounded ACK-ordered pixels and stops on cancellation',()=>{
 let s=sandbox();s.handlers.ready();let sid=s.sent[0].Session;s.drain();s.handlers.appmessage({payload:{Op:'bookmarkOpen',Choice:0,Request:1,Session:sid}});s.requests.shift().done(null,{url:url,type:'text/html',text:'<main>Text<img src="/photo.png"></main>'});s.drain();
 // Exercise the actual image reply path with a controlled decoded preview.
 s.context.browser.fetchImage=(u,done)=>{done(null,{width:20,height:10,pixels:new Uint8Array(200).fill(255)});return ()=>{};};
 s.handlers.appmessage({payload:{Op:'image',Choice:0,Request:2,Session:sid}});assert.equal(s.sent.at(-1).Status,206);assert.equal(s.sent.at(-1).Data.length,180);assert.equal(s.ack.length,1);s.drain();let chunks=s.sent.filter(m=>m.Request===2);assert.deepEqual(chunks.map(m=>m.Offset),[0,90,180]);assert(chunks.every(m=>m.Width===20&&m.Height===10&&m.Total===200));
 s.handlers.appmessage({payload:{Op:'image',Choice:0,Request:3,Session:sid}});let before=s.sent.length;s.handlers.appmessage({payload:{Op:'cancel',Request:4,Session:sid}});s.drain();assert.equal(s.sent.length,before);
});
test('settings fetch cannot be cancelled by concurrent watch navigation',()=>{
 let s=sandbox();s.handlers.ready();let sid=s.sent[0].Session;s.drain();let result;
 s.handlers.configmessage({data:{type:'open',url:url},respond:r=>result=r});
 s.handlers.appmessage({payload:{Op:'home',Request:1,Session:sid}});s.drain();assert(s.sent.some(m=>m.Status===409));
 s.requests.shift().done(null,{url:url,type:'text/plain',text:'From settings'});assert.equal(result.ok,true);s.drain();
});
test('network limits, content types, failures, redirects and timeout',()=>{
 let ctx={module:{exports:{}},require:()=>H,setTimeout:()=>1,clearTimeout:()=>{},XMLHttpRequest:null},xhr;
 class Fake{constructor(){xhr=this;this.status=200;this.responseText='hello';this.headers={'Content-Type':'text/plain'};}open(m,u){this.url=u;}send(){}abort(){this.aborted=true;if(this.onabort)this.onabort();}getResponseHeader(k){return this.headers[k]||null;}}
 ctx.XMLHttpRequest=Fake;vm.runInNewContext(fs.readFileSync(require.resolve('../src/pkjs/browser'),'utf8'),ctx);let fetch=ctx.module.exports.fetchPage,err,value;
 fetch(url,(e,r)=>{err=e;value=r;});xhr.responseURL='https://example.org/final';xhr.onload();assert.ifError(err);assert.equal(value.url,'https://example.org/final');
 fetch(url,e=>err=e);xhr.headers['Content-Type']='image/png';xhr.onload();assert(/Only HTML/.test(err.message));
 fetch(url,e=>err=e);xhr.onprogress({loaded:1024*1024+1});assert(xhr.aborted);assert(/limit/.test(err.message));
 fetch(url,e=>err=e);xhr.readyState=2;xhr.headers['Content-Length']='2000000';xhr.onreadystatechange();assert(xhr.aborted);
 fetch(url,e=>err=e);xhr.status=403;xhr.onload();assert(/403/.test(err.message));
 fetch(url,e=>err=e);xhr.ontimeout();assert(/timed out/.test(err.message));
 fetch(url,e=>err=e);xhr._notAllowed=true;xhr.onerror({type:'error'});assert(/permission/i.test(err.message));assert(!/connectivity/i.test(err.message));
 fetch(url,e=>err=e);xhr.onerror({type:'error'});assert(/network request failed/i.test(err.message));assert(!/permission/i.test(err.message));
});
test('last-position storage failures preserve navigation, rollback and transactional bookmarks',()=>{
 let t=setup();t.b.open(url,{},()=>{});t.finish('First readable page','text/plain');let first=t.b.current,checkpoint=t.b.checkpoint();
 t.b.storage.setItem=()=>{throw Error('Storage full');};let err;
 t.b.open(url+'/next',{},e=>err=e);t.finish('Next readable page','text/plain');assert.ifError(err);assert(t.b.positionStorageFailed);assert(t.b.page().includes('Next readable'));
 assert.doesNotThrow(()=>t.b.restore(checkpoint));assert.equal(t.b.current,first);assert(t.b.page().includes('First readable'));assert.equal(t.b.last.url,url);
 let before=t.b.bookmarks,revision=t.b.bookmarkRevision;assert.throws(()=>t.b.saveBookmarks([{label:'New',url:url}]),/Storage full/);assert.equal(t.b.bookmarks,before);assert.equal(t.b.bookmarkRevision,revision);
 assert.doesNotThrow(()=>new B.Browser({getItem(){throw Error('Unavailable');},setItem(){throw Error('Unavailable');}}));
});
test('checkpoint updates position without replying, cancelling or rolling back newer navigation',()=>{
 let s=sandbox();s.handlers.ready();let sid=s.sent[0].Session;s.drain();s.handlers.appmessage({payload:{Op:'bookmarkOpen',Choice:0,Request:1,Session:sid}});s.requests.shift().done(null,{url:url,type:'text/plain',text:'First'});s.drain();let first=s.context.browser.current;
 let before=s.sent.length,generation=s.context.generation;s.handlers.appmessage({payload:{Op:'checkpoint',Request:0,Session:sid,Doc:first.id,Page:0,Scroll:9}});assert.equal(s.sent.length,before);assert.equal(s.context.generation,generation);assert.equal(s.context.browser.last.scroll,9);
 s.context.browser.storage.setItem=()=>{throw Error('Storage full');};assert.doesNotThrow(()=>s.handlers.appmessage({payload:{Op:'checkpoint',Request:0,Session:sid,Doc:first.id,Page:0,Scroll:12}}));assert.equal(s.context.browser.last.scroll,12);
 s.handlers.appmessage({payload:{Op:'openUrl',Url:url+'/new',Request:2,Session:sid,Doc:first.id,Page:0,Scroll:12}});generation=s.context.generation;s.handlers.appmessage({payload:{Op:'checkpoint',Request:0,Session:sid,Doc:first.id,Page:0,Scroll:99}});assert.equal(s.context.generation,generation);s.requests.shift().done(null,{url:url+'/new',type:'text/plain',text:'New'.repeat(1200)});let next=s.context.browser.current;
 s.handlers.appmessage({payload:{Op:'checkpoint',Request:0,Session:sid,Doc:first.id,Page:0,Scroll:88}});assert.equal(s.context.browser.current,next);s.drain();assert.equal(s.context.browser.current,next);
 s.handlers.appmessage({payload:{Op:'checkpoint',Request:0,Session:sid,Doc:first.id,Page:0,Scroll:77}});assert.equal(s.context.browser.current,next);
});
test('429 cooldown respects origin and remaining time; explicit retry keeps the readable page',()=>{
 let originalNow=Date.now,now=1000000;Date.now=()=>now;
 try{let t=setup();t.b.open(url,{},()=>{});t.finish('Keep this readable','text/plain');let first=t.b.current,error;
  t.b.open(url+'/limited',{},e=>error=e);let limited=Error('HTTP 429');limited.status=429;limited.retryAt=now+60000;limited.url='https://redirect.example/limited';t.pending.shift()(limited);assert.equal(t.b.current,first);assert.equal(error,limited);assert(t.b.cooldown('https://redirect.example/other'));assert(!t.b.cooldown('https://other.example/'));
  let calls=t.calls.length;assert.throws(()=>cmd(t.b,{Op:'retry'}),/60 seconds/);assert.equal(t.calls.length,calls);assert.equal(t.b.current,first);
  now+=59001;assert.throws(()=>cmd(t.b,{Op:'retry'}),/1 second\./);assert.equal(t.calls.length,calls);
  now+=999;cmd(t.b,{Op:'retry'});assert.equal(t.calls.length,calls+1);assert.equal(t.b.current,first);t.finish('Retry succeeded','text/plain');assert.equal(t.b.current.url,url+'/limited');assert.equal(t.b.history.length,1);assert.equal(t.b.failedNavigation,null);assert.throws(()=>cmd(t.b,{Op:'retry'}),/No failed/);
 }finally{Date.now=originalNow;}
});
test('retry of a failed uncached Back restores position and removes history only on success',()=>{
 let t=setup();for(let i=0;i<7;i++){t.b.open('https://example.com/'+i,{},()=>{});t.finish('Page '+i,'text/plain');t.b.current.scroll=i+2;}
 t.b.cache=[];let before=t.b.current,n=t.b.history.length;t.b.back(()=>{});t.pending.shift()(Error('offline'));assert.equal(t.b.current,before);assert.equal(t.b.history.length,n);cmd(t.b,{Op:'retry'});t.finish('Recovered Back','text/plain');assert.equal(t.b.current.url,'https://example.com/5');assert.equal(t.b.current.scroll,7);assert.equal(t.b.history.length,n-1);
});
test('HTTP 429 Retry-After accepts seconds and dates with a safe fallback',()=>{
 let xhr,now=Date.UTC(2026,11,31,12);class Clock extends Date{static now(){return now;}}
 class Fake{constructor(){xhr=this;this.status=429;this.headers={};}open(){}send(){}abort(){}getResponseHeader(name){return this.headers[name]||null;}}
 let ctx={module:{exports:{}},require:()=>H,setTimeout:()=>1,clearTimeout:()=>{},XMLHttpRequest:Fake,Date:Clock};vm.runInNewContext(fs.readFileSync(require.resolve('../src/pkjs/browser'),'utf8'),ctx);let fetch=ctx.module.exports.fetchPage,error;
 for(const [header,delay] of [['15',15000],[new Date(now+30000).toUTCString(),30000],['invalid',60000],['',60000]]){fetch(url,e=>error=e);xhr.headers['Retry-After']=header;xhr.onload();assert.equal(error.status,429);assert.equal(error.retryAt,now+delay);assert(error.message.includes(Math.ceil(delay/1000)+' seconds'));}
});
test('bookmark search matches labels and URLs case-insensitively with stable IDs and paging',()=>{
 let t=setup();t.b.saveBookmarks(Array.from({length:65},(_,i)=>({label:i%2?'Other '+i:'Café match '+i,url:'https://example.org/'+i})));
 let rows=cmd(t.b,{Op:'bookmarkSearch',Url:'CAFE MATCH',Choice:0});assert(rows.includes('@total\t33'));assert(rows.includes('0\tCafe match 0'));assert(rows.includes('46\tCafe match 46'));assert(rows.includes('bnext\t'));assert(!rows.includes('1\tOther'));
 rows=cmd(t.b,{Op:'bookmarkSearch',Url:'cafe match',Choice:24});assert(rows.includes('@offset\t24'));assert(rows.includes('48\tCafe match 48'));assert(rows.includes('bprev\t'));assert(!rows.includes('bnext\t'));assert(cmd(t.b,{Op:'bookmarkSearch',Url:'ORG/61',Choice:0}).includes('61\tOther 61'));
 assert(cmd(t.b,{Op:'bookmarkSearch',Url:'no matching item',Choice:0}).includes('@total\t0'));assert.throws(()=>cmd(t.b,{Op:'bookmarkSearch',Url:'a'.repeat(385)}),/too long/);
});
console.log(checks+' test groups passed');
