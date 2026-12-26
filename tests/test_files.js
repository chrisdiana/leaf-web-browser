'use strict';
const assert=require('assert'),fs=require('fs'),vm=require('vm');
let handle,handler,written,closed=false,aborted=false;
vm.runInNewContext(fs.readFileSync('phone/plugin.js','utf8'),{Date,JSON,Pebble:{registerConfigHandler:f=>handler=f,fileSystem:{getHandle:async()=>handle}}});
function call(m){return new Promise(resolve=>handler(m,resolve));}
(async()=>{
 handle={getFile:async()=>({size:20,text:async()=>'[{"label":"A","url":"https://a.example/"}]'})};let r=await call({type:'import',id:'file'});assert(r.ok&&r.json.includes('a.example'));
 handle={getFile:async()=>({size:65*1024*1024})};r=await call({type:'import',id:'file'});assert(!r.ok&&r.error.includes('large'));
 handle={getFileHandle:async()=>({createWritable:async()=>({write:async text=>{written=text;},close:async()=>{closed=true;},abort:async()=>{aborted=true;}})})};r=await call({type:'export',id:'folder',json:'{"version":1,"bookmarks":[]}'});assert(r.ok&&closed);assert.equal(written,'{"version":1,"bookmarks":[]}');assert(r.name.startsWith('LeafWebBrowser-bookmarks-'));
 handle={getFileHandle:async()=>({createWritable:async()=>({write:async()=>{throw Error('Disk full');},close:async()=>{},abort:async()=>{aborted=true;}})})};r=await call({type:'export',id:'folder',json:'{}'});assert(!r.ok&&aborted);
 handle={getFile:async()=>{throw Error('Permission denied');}};r=await call({type:'import',id:'file'});assert(!r.ok&&r.error.includes('denied'));
 console.log('PASS native bookmark file import/export, filenames, permissions and failed-write cleanup');
})().catch(e=>{console.error(e);process.exitCode=1;});
