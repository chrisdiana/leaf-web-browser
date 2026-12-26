'use strict';
const assert=require('assert'),zlib=require('zlib'),jpeg=require('jpeg-js'),I=require('../src/pkjs/images'),H=require('../src/pkjs/html'),B=require('../src/pkjs/browser'),fs=require('fs'),vm=require('vm');
function png(w,h,rgba,filter=0){
 function chunk(name,data){let out=Buffer.alloc(12+data.length);out.writeUInt32BE(data.length);out.write(name,4);data.copy(out,8);return out;}
 let header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;
 let raw=Buffer.alloc((w*4+1)*h);for(let y=0;y<h;y++){let at=y*(w*4+1);raw[at]=filter;for(let x=0;x<w*4;x++){let a=x>=4?rgba[y*w*4+x-4]:0,b=y?rgba[(y-1)*w*4+x]:0,c=x>=4&&y?rgba[(y-1)*w*4+x-4]:0,p=0;if(filter===1)p=a;if(filter===2)p=b;if(filter===3)p=(a+b)>>1;if(filter===4){let v=a+b-c,pa=Math.abs(v-a),pb=Math.abs(v-b),pc=Math.abs(v-c);p=pa<=pb&&pa<=pc?a:pb<=pc?b:c;}raw[at+1+x]=(rgba[y*w*4+x]-p)&255;}}
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
const colors=Buffer.from([255,0,0,255,0,255,0,255,0,0,255,255,0,0,0,0]);
for(let filter=0;filter<5;filter++){let image=I.prepare(png(2,2,colors,filter));assert.deepEqual(Array.from(image.pixels),[0xf0,0xcc,0xc3,0xff]);}
let big=Buffer.alloc(224*112*4,255),preview=I.prepare(png(224,112,big));assert.equal(preview.width,112);assert.equal(preview.height,56);assert.equal(preview.pixels.length,6272);
let encoded=jpeg.encode({width:2,height:2,data:colors},90).data;preview=I.prepare(encoded);assert.equal(preview.pixels.length,4);assert(Array.from(preview.pixels).every(x=>x>=192));
for(const input of [Buffer.from('<svg/>'),Buffer.from('GIF89a'),Buffer.from([255,216,0]),png(2,2,colors).subarray(0,40),Buffer.alloc(1024*1024+1)])assert.throws(()=>I.prepare(input));
let huge=png(2,2,colors);huge.writeUInt32BE(100000,16);assert.throws(()=>I.prepare(huge),/megapixel/);
// A compressed body larger than the declared pixel dimensions is rejected during inflate.
let bomb=png(2,2,Buffer.alloc(16));let idat=zlib.deflateSync(Buffer.alloc(65536));let chunk=Buffer.alloc(idat.length+12);chunk.writeUInt32BE(idat.length);chunk.write('IDAT',4);idat.copy(chunk,8);bomb=Buffer.concat([bomb.subarray(0,33),chunk,bomb.subarray(bomb.length-12)]);assert.throws(()=>I.prepare(bomb),/exceeds/);
let parsed=H.parse('<base href="https://cdn.example/img/"><main><img src="a.png" alt="A &amp; B"><img src="a.png"><img data-src="b.jpg"><img src="data:bad"><div hidden><img src="secret.png"></div><img src="tiny.png" width="1" height="1"></main>','https://example.org/');assert.equal(parsed.images.length,2);assert.equal(parsed.images[0].url,'https://cdn.example/img/a.png');assert.equal(parsed.images[0].label,'A & B');
assert.equal(H.parse('<img src="/x.png">'.repeat(50),'https://example.org/').images.length,1);
assert.equal(H.parse(Array.from({length:100},(_,i)=>'<img src="/'+i+'.png">').join(''),'https://example.org/').images.length,32);
let pending,downloads=[],pageDone,store={getItem:()=>null,setItem:()=>{}},b=new B.Browser(store,(u,done)=>{pageDone=done;return ()=>{};},(u,done)=>{downloads.push(u);pending=done;return ()=>{};});
b.open('https://example.org/',{},()=>{});pageDone(null,{url:'https://example.org/',type:'text/html',text:'<main>Text<img src="/photo.png" alt="Photo"></main>'});let current=b.current;
b.command({Op:'imageList'},(e,r)=>{assert.ifError(e);assert(r.includes('Photo'));});assert.equal(downloads.length,0);
b.command({Op:'image',Choice:0},(e,r)=>{assert.ifError(e);assert.equal(r.width,2);});assert.deepEqual(downloads,['https://example.org/photo.png']);pending(null,I.prepare(png(2,2,colors)));assert.equal(b.current,current);assert.equal(b.history.length,0);
b.command({Op:'inlineImage',Choice:0},(e,r)=>{assert.ifError(e);assert.equal(r.width,2);});assert.equal(downloads.length,1);b.imageCache=null;
b.command({Op:'image',Choice:0},()=>assert.fail('cancelled image callback'));b.cancel();pending(null,preview);assert.equal(b.current,current);
// Real network wrapper: typed-array and ArrayBuffer responses, timeout and permission errors.
let xhr,timers=[],ctx={module:{exports:{}},Uint8Array,require:name=>name.startsWith('./')?require('../src/pkjs/'+name.slice(2)):require(name),setTimeout:f=>{timers.push(f);return timers.length;},clearTimeout:()=>{}};
ctx.XMLHttpRequest=class{constructor(){xhr=this;}open(){}send(){}abort(){if(this.onabort)this.onabort();}getResponseHeader(){return null;}};vm.runInNewContext(fs.readFileSync(require.resolve('../src/pkjs/images'),'utf8'),ctx);let fetch=ctx.module.exports.fetchImage,error,result;
fetch('https://example.org/a.png',(e,r)=>{error=e;result=r;});xhr.status=200;xhr.response=new Uint8Array(png(2,2,colors));xhr.onload();assert.ifError(error);assert.equal(result.width,2);
fetch('https://example.org/a.png',e=>error=e);xhr._notAllowed=true;xhr.onerror();assert(/permission/.test(error.message));
fetch('https://example.org/a.png',e=>error=e);timers.at(-1)();assert(/timed out/.test(error.message));
console.log('PASS JPEG/PNG decoding, filters, alpha, resizing, memory limits, discovery, on-demand fetch, cancellation and network errors');
