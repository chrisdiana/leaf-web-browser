/* Validate every dimension-bearing chunk before the phone decoder allocates pixels. */
'use strict';
var Codec=require('./vendor/webp_decoder'),Limits=require('./image_limits');
function four(b,p){return String.fromCharCode(b[p],b[p+1],b[p+2],b[p+3]);}
function le32(b,p){return b[p]+b[p+1]*256+b[p+2]*65536+b[p+3]*16777216;}
function le24(b,p){return b[p]+b[p+1]*256+b[p+2]*65536;}
function inspect(b){
 if(b.length>Limits.MAX_BODY)throw Error('Image exceeds the 1 MiB download limit.');
 if(b.length<20||four(b,0)!=='RIFF'||four(b,8)!=='WEBP'||le32(b,4)+8!==b.length)throw Error('Invalid WebP container.');
 var canvas=null,frame=null,count=0,alpha=false;
 for(var p=12;p<b.length;){
  if(++count>64)throw Error('WebP has too many chunks.');
  if(p+8>b.length)throw Error('Incomplete WebP chunk.');
  var kind=four(b,p),size=le32(b,p+4),start=p+8,end=start+size;
  if(end>b.length||end+(size%2)>b.length)throw Error('Incomplete WebP chunk.');
  var w,h;
  if(kind==='ANIM'||kind==='ANMF')throw Error('Animated WebP previews are unsupported.');
  if(kind==='VP8X'){
   if(canvas||size!==10)throw Error('Invalid WebP extended header.');
   if(b[start]&2)throw Error('Animated WebP previews are unsupported.');
   w=le24(b,start+4)+1;h=le24(b,start+7)+1;Limits.dimensions(w,h);canvas={width:w,height:h};
  }else if(kind==='VP8 '||kind==='VP8L'){
   if(frame)throw Error('WebP contains multiple image frames.');
   if(kind==='VP8L'){
    if(size<5||b[start]!==47||b[start+4]&224)throw Error('Invalid lossless WebP header.');
    var bits=le32(b,start+1);w=(bits&16383)+1;h=((bits>>>14)&16383)+1;
   }else{
    if(size<10||b[start]&1||b[start+3]!==157||b[start+4]!==1||b[start+5]!==42)throw Error('Invalid lossy WebP header.');
    w=(b[start+6]+b[start+7]*256)&16383;h=(b[start+8]+b[start+9]*256)&16383;
   }
   Limits.dimensions(w,h);frame={width:w,height:h};
  }else if(kind==='ALPH'){if(alpha)throw Error('Duplicate WebP alpha data.');alpha=true;}
  p=end+(size%2);
 }
 if(!frame||canvas&&(canvas.width!==frame.width||canvas.height!==frame.height))throw Error('Invalid WebP image dimensions.');
 return frame;
}
function decode(b){var info=inspect(b),result=Codec.decode(b);if(result.width!==info.width||result.height!==info.height||!result.data||result.data.length!==info.width*info.height*4)throw Error('Invalid decoded WebP image.');return result;}
module.exports={inspect:inspect,decode:decode};
