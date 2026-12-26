/* Only the generated WebP module sees these allocation-limited typed arrays. */
let active=false,allocated=0;
export function beginBudget(){allocated=0;active=true;}
export function endBudget(){active=false;}
function bounded(Native){
 return class extends Native {
  constructor(value,offset,length){
   if(active&&!(value instanceof ArrayBuffer)){
    const count=typeof value==='number'?value:value.length;
    const bytes=count*Native.BYTES_PER_ELEMENT;
    if(!Number.isSafeInteger(bytes)||bytes<0||allocated+bytes>32*1024*1024)throw Error('WebP exceeds the 32 MiB phone decoding budget.');
    allocated+=bytes;
   }
   if(value instanceof ArrayBuffer){if(length===undefined)super(value,offset||0);else super(value,offset||0,length);}else super(value);
  }
 };
}
export const Uint8Array=bounded(globalThis.Uint8Array);
export const Uint16Array=bounded(globalThis.Uint16Array);
export const Uint32Array=bounded(globalThis.Uint32Array);
export const Int16Array=bounded(globalThis.Int16Array);
export const Int32Array=bounded(globalThis.Int32Array);
