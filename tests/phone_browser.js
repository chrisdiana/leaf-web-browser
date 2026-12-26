'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.addInitScript(()=>{
  const listeners={};window.calls=[];window.state={bookmarks:[{label:'Example',url:'https://example.com/'}],revision:1};window.fileJson=JSON.stringify({version:1,bookmarks:[{label:'Imported',url:'https://import.example/'}]});
  window.Pebble={addEventListener:(n,f)=>{(listeners[n]||(listeners[n]=[])).push(f);if(n==='ready')setTimeout(()=>{f({target:'pkjs'});f({target:'plugin'});},20);},showOpenFilePicker:async()=>[{id:'file'}],showDirectoryPicker:async()=>({id:'folder'}),sendMessage:async(target,m)=>{calls.push({target,m});if(target==='plugin'){if(m.type==='import')return {ok:true,json:fileJson};window.savedFile=m.json;return {ok:true,name:'LeafBrowser-bookmarks.json'};}if(m.type==='state')return state;if(m.type==='save'){state={bookmarks:m.bookmarks,revision:state.revision+1};return {ok:true};}if(m.type==='export')return {ok:true,json:JSON.stringify({version:1,bookmarks:m.bookmarks},null,2)};if(m.type==='importPreview'){try{let v=JSON.parse(m.json);if(!v||!Array.isArray(v.bookmarks))throw Error();return {ok:true,bookmarks:v.bookmarks};}catch{return {ok:false,error:'Invalid JSON'};}}return {ok:true};}};
 });
 await page.goto('file://'+path.resolve('phone/config.html'));await page.waitForFunction(()=>!document.getElementById('save').disabled);
 assert.equal(await page.locator('#open').count(),0);assert.equal(await page.locator('input').first().evaluate(e=>getComputedStyle(e).fontSize),'16px');
 await page.locator('.bookmark input').first().tap();assert.equal(await page.evaluate(()=>visualViewport.scale),1);await page.locator('.bookmark input').first().fill('Edited on phone');
 await page.screenshot({path:'screenshots/phone-bookmarks.png',fullPage:true});
 await page.locator('#export').tap();let data=await page.locator('#backup').inputValue();assert.equal(JSON.parse(data).bookmarks[0].label,'Edited on phone','Export includes draft');
 await page.locator('#download').tap();assert.equal(await page.evaluate(()=>JSON.parse(savedFile).bookmarks[0].label),'Edited on phone');
 await page.locator('#choose').tap();await page.locator('#import').tap();assert.equal(await page.evaluate(()=>state.bookmarks.length),1,'Import must be staged');await page.locator('#save').tap();assert.equal(await page.evaluate(()=>state.bookmarks.length),2);
 await page.locator('#backup').fill('bad');await page.locator('#import').tap();assert((await page.locator('#status').innerText()).includes('Invalid JSON'));assert.equal(await page.evaluate(()=>state.bookmarks.length),2);
 await page.locator('#backup').fill(JSON.stringify({version:1,bookmarks:Array.from({length:125},(_,i)=>({label:'Page '+i,url:'https://page.example/'+i}))}));await page.locator('#replace').tap();await page.locator('#save').tap();assert.equal(await page.evaluate(()=>state.bookmarks.length),125);assert.equal(await page.locator('.bookmark').count(),50);await page.locator('#next').tap();await page.locator('#next').tap();assert.equal(await page.locator('.bookmark').count(),25);
 await page.locator('#backup').scrollIntoViewIfNeeded();await page.locator('#backup').tap();assert.equal(await page.locator('#backup').evaluate(e=>getComputedStyle(e).fontSize),'16px');assert.equal(await page.evaluate(()=>visualViewport.scale),1);
 await page.screenshot({path:'screenshots/phone-import-export.png'});assert.deepEqual(errors,[]);await browser.close();console.log('PASS mobile-width page, 16px focused fields, draft export, native file bridge, staged import, errors and large-list paging');
})().catch(e=>{console.error(e);process.exitCode=1;});
