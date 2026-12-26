/* Phone-only image decoding for selected or visible inline previews. */
'use strict';
var jpeg=require('./vendor/jpeg_decoder'),Inflate=require('pako/lib/inflate.js').Inflate,WebP=require('./webp'),Limits=require('./image_limits');
var MAX_BODY=Limits.MAX_BODY,SIZE=Limits.SIZE,dimensions=Limits.dimensions;
function u32(b,p){return b[p]*16777216+(b[p+1]<<16)+(b[p+2]<<8)+b[p+3];}
function png(b){
 if(b.length<33)throw Error('Invalid PNG image.');
 var w=u32(b,16),h=u32(b,20),depth=b[24],type=b[25];dimensions(w,h);
 var channels={0:1,2:3,3:1,4:2,6:4}[type];
 if(!channels||b[26]||b[27]||b[28]||!(depth===8||(type===3&&[1,2,4].indexOf(depth)>=0)))throw Error('This PNG format is unsupported. Try a JPEG or a non-interlaced PNG.');
 var row=Math.ceil(w*channels*depth/8),step=Math.max(1,Math.ceil(channels*depth/8)),expected=(row+1)*h;
 var inflated=new Uint8Array(expected),used=0,palette=null,alpha=null,ended=false,idat=false;
 var z=new Inflate({chunkSize:16384});z.onData=function(chunk){if(used+chunk.length>expected)throw Error('PNG decoded data exceeds its dimensions.');inflated.set(chunk,used);used+=chunk.length;};
 for(var p=8;p+12<=b.length;){
  var n=u32(b,p),kind=String.fromCharCode(b[p+4],b[p+5],b[p+6],b[p+7]);if(n>b.length-p-12)throw Error('Incomplete PNG image.');
  var part=b.subarray(p+8,p+8+n);
  if(p===8&&(kind!=='IHDR'||n!==13))throw Error('Invalid PNG header.');
  if(kind==='PLTE'){if(n>768||n%3)throw Error('Invalid PNG palette.');palette=part;}
  else if(kind==='tRNS')alpha=part;
  else if(kind==='IDAT'){idat=true;z.push(part,false);if(z.err)throw Error('Invalid PNG compressed data.');}
  else if(kind==='IEND'){ended=true;break;}
  else if(kind!=='IHDR'&&kind[0]===kind[0].toUpperCase())throw Error('Unsupported PNG image.');
  p+=n+12;
 }
 if(!ended||!idat)throw Error('Incomplete PNG image.');
 z.push(new Uint8Array(0),true);if(z.err||used!==expected)throw Error('Incomplete PNG pixel data.');
 if(type===3&&!palette)throw Error('PNG palette is missing.');
 var rgba=new Uint8Array(w*h*4),prev=new Uint8Array(row),line=new Uint8Array(row);
 for(var y=0;y<h;y++){
  var at=y*(row+1),filter=inflated[at++];if(filter>4)throw Error('Invalid PNG filter.');
  for(var x=0;x<row;x++){
   var a=x>=step?line[x-step]:0,c=x>=step?prev[x-step]:0,up=prev[x],v=0;
   if(filter===1)v=a;else if(filter===2)v=up;else if(filter===3)v=(a+up)>>1;
   else if(filter===4){var pr=a+up-c,pa=Math.abs(pr-a),pb=Math.abs(pr-up),pc=Math.abs(pr-c);v=pa<=pb&&pa<=pc?a:pb<=pc?up:c;}
   line[x]=(inflated[at+x]+v)&255;
  }
  for(var xx=0;xx<w;xx++){
   var src=xx*channels,dst=(y*w+xx)*4,r,g,bb,aa=255;
   if(type===3){var ix=depth===8?line[xx]:(line[(xx*depth)>>3]>>(8-depth-(xx*depth)%8))&((1<<depth)-1);if(ix*3+2>=palette.length)throw Error('Invalid PNG palette index.');r=palette[ix*3];g=palette[ix*3+1];bb=palette[ix*3+2];if(alpha&&ix<alpha.length)aa=alpha[ix];}
   else if(type===0||type===4){r=g=bb=line[src];if(type===4)aa=line[src+1];else if(alpha&&alpha.length===2&&r===alpha[1]&&!alpha[0])aa=0;}
   else {r=line[src];g=line[src+1];bb=line[src+2];if(type===6)aa=line[src+3];else if(alpha&&alpha.length===6&&!alpha[0]&&!alpha[2]&&!alpha[4]&&r===alpha[1]&&g===alpha[3]&&bb===alpha[5])aa=0;}
   rgba[dst]=r;rgba[dst+1]=g;rgba[dst+2]=bb;rgba[dst+3]=aa;
  }
  var swap=prev;prev=line;line=swap;
 }
 return {width:w,height:h,data:rgba};
}
function prepare(input){
 var b=input instanceof Uint8Array?input:new Uint8Array(input);if(b.length>MAX_BODY)throw Error('Image exceeds the 1 MiB download limit.');
 var decoded;
 if(b.length>=8&&b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71&&b[4]===13&&b[5]===10&&b[6]===26&&b[7]===10)decoded=png(b);
 else if(b.length>2&&b[0]===255&&b[1]===216)decoded=jpeg(b,{useTArray:true,formatAsRGBA:true,maxResolutionInMP:1,maxMemoryUsageInMB:32,tolerantDecoding:false});
 else if(b.length>=12&&b[0]===82&&b[1]===73&&b[2]===70&&b[3]===70&&b[8]===87&&b[9]===69&&b[10]===66&&b[11]===80)decoded=WebP.decode(b);
 else throw Error('Only JPEG, PNG and WebP image previews are supported.');
 dimensions(decoded.width,decoded.height);
 var scale=Math.min(1,SIZE/decoded.width,SIZE/decoded.height),w=Math.max(1,Math.floor(decoded.width*scale)),h=Math.max(1,Math.floor(decoded.height*scale)),pixels=new Uint8Array(w*h);
 function channel(c,a){return Math.round((c*a/255+255-a)/85);}
 for(var y=0;y<h;y++)for(var x=0;x<w;x++){var i=(Math.min(decoded.height-1,Math.floor((y+.5)/scale))*decoded.width+Math.min(decoded.width-1,Math.floor((x+.5)/scale)))*4,a=decoded.data[i+3];pixels[y*w+x]=192|(channel(decoded.data[i],a)<<4)|(channel(decoded.data[i+1],a)<<2)|channel(decoded.data[i+2],a);}
 return {width:w,height:h,pixels:pixels};
}
function fetchImage(url,done){
 var xhr=new XMLHttpRequest(),finished=false,timer;
 function finish(e,value){if(finished)return;finished=true;clearTimeout(timer);xhr.onload=xhr.onerror=xhr.onabort=xhr.ontimeout=xhr.onprogress=xhr.onreadystatechange=null;done(e,value);}
 function large(){finish(Error('Image exceeds the 1 MiB download limit.'));xhr.abort();}
 xhr.onload=function(){try{if(xhr.status<200||xhr.status>=300)return finish(Error('Image returned HTTP '+xhr.status+'.'));finish(null,prepare(xhr.response));}catch(e){finish(e);}};
 xhr.onerror=function(){finish(Error(xhr._notAllowed===true?'Image permission needed. Allow access in the Pebble phone app, then retry.':'Image network request failed.'));};
 xhr.onabort=function(){finish(Error('Image request cancelled.'));};
 xhr.ontimeout=function(){finish(Error('Image request timed out.'));};
 xhr.onprogress=function(e){if(e.loaded>MAX_BODY)large();};
 xhr.onreadystatechange=function(){if(xhr.readyState===2&&+(xhr.getResponseHeader('Content-Length')||0)>MAX_BODY)large();};
 timer=setTimeout(function(){finish(Error('Image request timed out.'));xhr.abort();},20000);
 try{xhr.open('GET',url,true);xhr.responseType='arraybuffer';xhr.send();}catch(e){finish(e);}
 return function(){finish(Error('Image request cancelled.'));xhr.abort();};
}
module.exports={prepare:prepare,fetchImage:fetchImage,SIZE:SIZE};
