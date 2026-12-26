'use strict';
function dimensions(w,h){if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>2048||h>2048||w*h>1024*1024)throw Error('Image exceeds the 1 megapixel preview limit.');}
module.exports={MAX_BODY:1024*1024,MAX_PIXELS:1024*1024,SIZE:112,dimensions:dimensions};
