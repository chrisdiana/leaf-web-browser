'use strict';
const assert=require('assert'),fs=require('fs'),I=require('../src/pkjs/images'),W=require('../src/pkjs/webp'),Codec=require('../src/pkjs/vendor/webp_decoder');
function fixture(name){return fs.readFileSync(__dirname+'/fixtures/webp/'+name+'.webp');}
for(const name of ['lossy','lossless','alpha-lossy','alpha-lossless']){
 const input=fixture(name),info=W.inspect(input),image=I.prepare(input),reference=I.prepare(fs.readFileSync(__dirname+'/fixtures/webp/'+name+'-reference.png'));
 assert.equal(info.width,128);assert.equal(info.height,96);assert.equal(image.width,112);assert.equal(image.height,84);
 assert.deepEqual(Array.from(image.pixels),Array.from(reference.pixels),name+' must match independent Pillow/libwebp reference pixels');
}
function chunk(kind,data){const c=Buffer.alloc(data.length+8+(data.length%2));c.write(kind);c.writeUInt32LE(data.length,4);data.copy(c,8);return c;}
function riff(chunks){const body=Buffer.concat(chunks),head=Buffer.alloc(12);head.write('RIFF');head.writeUInt32LE(body.length+4,4);head.write('WEBP',8);return Buffer.concat([head,body]);}
function chunks(b){let result=[];for(let p=12;p<b.length;){const n=b.readUInt32LE(p+4);result.push({kind:b.toString('ascii',p,p+4),data:b.subarray(p+8,p+8+n)});p+=8+n+(n%2);}return result;}
const lossy=fixture('lossy'),lossless=fixture('lossless'),vp8=chunks(lossy).find(c=>c.kind==='VP8 '),vp8l=chunks(lossless).find(c=>c.kind==='VP8L');
for(const b of [lossy.subarray(0,11),lossy.subarray(0,lossy.length-1),Buffer.from('RIFF0000WEBP'),riff([chunk('JUNK',Buffer.alloc(0))])])assert.throws(()=>W.decode(b));
let bad=Buffer.from(lossy);bad.writeUInt32LE(0,4);assert.throws(()=>W.decode(bad),/container/);
let huge=Buffer.from(vp8.data);huge.writeUInt16LE(2048,6);huge.writeUInt16LE(2048,8);assert.throws(()=>W.decode(riff([chunk('VP8 ',huge)])),/megapixel/);
huge=Buffer.from(vp8l.data);huge.writeUInt32LE(((2048-1)|((2048-1)<<14))>>>0,1);assert.throws(()=>W.decode(riff([chunk('VP8L',huge)])),/megapixel/);
let extended=Buffer.alloc(10);extended[0]=2;assert.throws(()=>W.decode(riff([chunk('VP8X',extended),chunk('VP8 ',vp8.data)])),/Animated/);
extended[0]=0;extended[4]=127;extended[7]=94;assert.throws(()=>W.decode(riff([chunk('VP8X',extended),chunk('VP8 ',vp8.data)])),/dimensions/);
assert.throws(()=>W.decode(riff([chunk('VP8 ',vp8.data),chunk('VP8L',vp8l.data)])),/multiple/);
assert.throws(()=>W.decode(riff(Array.from({length:65},()=>chunk('JUNK',Buffer.alloc(0))).concat([chunk('VP8 ',vp8.data)]))),/too many/);
// Even direct decoder calls have an allocation budget independent of dimension validation.
huge=Buffer.from(vp8l.data);huge.writeUInt32LE(((16384-1)|((16384-1)<<14))>>>0,1);assert.throws(()=>Codec.decode(riff([chunk('VP8L',huge)])),/budget/);
// A failed decode must release the per-call budget for the next preview.
assert.equal(W.decode(lossless).width,128);
console.log('PASS WebP lossy/lossless/alpha reference pixels, pre-decode limits, malformed containers, animation rejection and allocation budget');
