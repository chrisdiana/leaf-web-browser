'use strict';
var H=require('./html');
function normalize(items){
 if(!Array.isArray(items))throw Error('Expected a bookmark list.');
 return items.map(function(b){if(!b||typeof b!=='object')throw Error('Invalid bookmark entry.');var label=H.ascii(b.label||b.title||b.name||'').replace(/[\n\t]/g,' ').trim().slice(0,60);if(!label)throw Error('Give each bookmark a name.');if(typeof b.url!=='string')throw Error('Give each bookmark a web address.');return {label:label,url:H.address(b.url)};});
}
function parse(text){var value;try{value=JSON.parse(text);}catch(e){throw Error('Invalid JSON. Choose a Leaf Web Browser bookmark backup.');}if(Array.isArray(value))return normalize(value);if(!value||value.version!==1||!Array.isArray(value.bookmarks))throw Error('Unsupported bookmark backup.');return normalize(value.bookmarks);}
function stringify(items){return JSON.stringify({app:'Leaf Web Browser',version:1,bookmarks:normalize(items)},null,2)+'\n';}
module.exports={normalize:normalize,parse:parse,stringify:stringify};
