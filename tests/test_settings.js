'use strict';
const assert=require('assert'),vm=require('vm'),fs=require('fs'),BK=require('../src/pkjs/bookmarks');
class Element{constructor(tag=''){this.tagName=tag.toUpperCase();this.children=[];this.value='';this._text='';}appendChild(x){this.children.push(x);}set textContent(v){this._text=v;this.children=[];}get textContent(){return this._text;}click(){if(this.onclick)this.onclick();}focus(){this.focused=true;}select(){this.selected=true;}}
const ids={};['search','status','bookmarks','range','previous','next','refresh','add','save','export','choose','backup','copy','download','import','replace','file'].forEach(k=>ids[k]=new Element());
let handlers={},sent=[],bookmarks=[{label:'Example',url:'https://example.com/'}],revision=1,saveGate=null;
const Pebble={addEventListener:(n,f)=>handlers[n]=f,sendMessage:async(t,m)=>{assert.equal(t,'pkjs');sent.push(m);if(m.type==='state')return {bookmarks,revision};if(m.type==='save'){if(saveGate)await saveGate;assert.equal(m.revision,revision);bookmarks=BK.normalize(m.bookmarks);revision++;return {ok:true};}if(m.type==='export'){try{return {ok:true,json:BK.stringify(m.bookmarks)};}catch(e){return {ok:false,error:e.message};}}if(m.type==='importPreview'){try{return {ok:true,bookmarks:BK.parse(m.json)};}catch(e){return {ok:false,error:e.message};}}return {ok:false,error:'Unsupported'};}};
const html=fs.readFileSync('phone/config.html','utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
assert(!html.includes('Open a page'));assert(/input,textarea,select\{[^}]*font-size:16px/.test(html));assert(!/user-scalable=no|maximum-scale=1/.test(html));
vm.runInNewContext(script,{window:{Pebble},Pebble,document:{getElementById:k=>ids[k],createElement:tag=>new Element(tag)},confirm:()=>true,navigator:{},Object,console});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{handlers.ready({target:'pkjs'});await tick();assert.equal(ids.bookmarks.children.length,1);
 let name=ids.bookmarks.children[0].children[0].children[0];name.value='My page';name.oninput();handlers.message({target:'pkjs',data:{bookmarks:[{label:'Stale',url:'https://example.org/'}],revision}});assert.equal(name.value,'My page');
 ids.save.onclick();await tick();assert.equal(bookmarks[0].label,'My page');
 ids.add.onclick();let second=ids.bookmarks.children[1];second.children[0].children[0].value='Second';second.children[0].children[0].oninput();second.children[1].children[0].value='https://example.org/';second.children[1].children[0].oninput();second.children[2].children[0].onclick();ids.save.onclick();await tick();assert.equal(bookmarks[0].label,'Second');
 ids.export.onclick();await tick();assert.equal(BK.parse(ids.backup.value)[0].label,'Second');ids.copy.onclick();await tick();assert(ids.backup.selected);
 let before=JSON.stringify(bookmarks);ids.backup.value='invalid';ids.import.onclick();await tick();assert(ids.status.textContent.includes('Invalid JSON'));assert.equal(JSON.stringify(bookmarks),before);
 ids.backup.value=BK.stringify(Array.from({length:120},(_,i)=>({label:'Imported '+i,url:'https://import.example/'+i})));ids.import.onclick();await tick();assert.equal(bookmarks.length,2,'Import must be staged until Save');assert.equal(ids.bookmarks.children.length,50);assert(ids.range.textContent.includes('122'));ids.next.onclick();assert.equal(ids.bookmarks.children.length,50);ids.next.onclick();assert.equal(ids.bookmarks.children.length,22);ids.save.onclick();await tick();assert.equal(bookmarks.length,122);
 ids.replace.onclick();await tick();ids.save.onclick();await tick();assert.equal(bookmarks.length,120);

 let release;saveGate=new Promise(resolve=>{release=resolve;});
 let card=ids.bookmarks.children[0],input=card.children[0].children[0];
 input.value='Pending save';input.oninput();ids.save.onclick();
 assert(input.disabled);assert(card.children[2].children.every(b=>b.disabled));assert(ids.search.disabled);
 input.value='Late edit';input.oninput();card.children[2].children[2].onclick();ids.add.onclick();
 release();await tick();saveGate=null;assert.equal(bookmarks[0].label,'Pending save');assert.equal(bookmarks.length,120);assert.equal(ids.bookmarks.children[0].children[0].children[0].value,'Pending save');
 ids.search.value='IMPORT.EXAMPLE/1';ids.search.oninput();assert.equal(ids.bookmarks.children.length,31);assert(ids.range.textContent.includes('120 total'));
 let filtered=ids.bookmarks.children[1];
 filtered.children[0].children[0].value='Edited global ten';filtered.children[0].children[0].oninput();filtered.children[2].children[0].onclick();
 ids.export.onclick();await tick();let draft=BK.parse(ids.backup.value);assert.equal(draft.length,120);assert.equal(draft[9].label,'Edited global ten');assert.equal(draft[10].url,'https://import.example/9');
 ids.search.value='edited GLOBAL';ids.search.oninput();assert.equal(ids.bookmarks.children.length,1);ids.bookmarks.children[0].children[2].children[2].onclick();
 ids.search.value='';ids.search.oninput();ids.save.onclick();await tick();assert.equal(bookmarks.length,119);assert(!bookmarks.some(b=>b.label==='Edited global ten'));
 ids.search.value='import';ids.search.oninput();assert.equal(ids.bookmarks.children.length,50);ids.next.onclick();assert.equal(ids.bookmarks.children.length,50);
 ids.bookmarks.children[0].children[0].children[0].value='Filtered second page edit';ids.bookmarks.children[0].children[0].children[0].oninput();
 ids.search.value='second page edit';ids.search.oninput();assert.equal(ids.bookmarks.children.length,1);ids.save.onclick();await tick();assert(bookmarks.some(b=>b.label==='Filtered second page edit'));
 ids.search.value='not found';ids.search.oninput();assert.equal(ids.bookmarks.children.length,0);assert(ids.range.textContent.includes('No matching'));
 ids.add.onclick();assert.equal(ids.search.value,'');assert(ids.range.textContent.includes('120'));assert.equal(ids.add.disabled,false);

 console.log('PASS phone bookmark-only UI, non-zooming input CSS, reorder/edit, export/copy, staged import, errors and large-list paging, async save locking and draft filtering');
})().catch(e=>{console.error(e);process.exitCode=1;});
