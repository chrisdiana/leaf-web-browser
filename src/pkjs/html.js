/* Bounded HTML-to-text tokenizer. No DOM and no executable page content. */
'use strict';
var LIMIT=128*1024, MAX_LINKS=200;
function ascii(s){
 s=String(s).replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[–—−]/g,'-').replace(/…/g,'...').replace(/\u00a0/g,' ').replace(/ß/g,'ss').replace(/æ/g,'ae').replace(/œ/g,'oe');
 if(s.normalize)s=s.normalize('NFKD');
 return s.replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e\n\t]/g,'');
}
function entities(s){return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,function(all,k){var map={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'-',mdash:'-',hellip:'...',bull:'*',lsquo:"'",rsquo:"'",ldquo:'"',rdquo:'"',ensp:' ',emsp:' ',thinsp:' ',laquo:'<<',raquo:'>>',euro:'EUR',pound:'GBP',copy:'(c)',reg:'(R)'};if(k[0]==='#'){var n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):parseInt(k.slice(1),10);if(n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff))return n<=65535?String.fromCharCode(n):'';return '';}return map[k]===undefined?all:map[k];});}
function resolve(base,rel){
 rel=entities(String(rel)).trim();
 if(!rel||rel.length>2048||/[\x00-\x20\\]/.test(rel))throw Error('Invalid web address');
 if(/^\/\//.test(rel))rel=(/^https?:/.exec(base)||['https:'])[0]+rel;
 if(!/^[a-z][a-z\d+.-]*:/i.test(rel)){
  var b=/^(https?:\/\/[^/?#]+)([^?#]*)/i.exec(base);if(!b)throw Error('Use an HTTP(S) address');
  if(rel[0]==='#')return base.split('#')[0]+rel;
  if(rel[0]==='?')return base.split(/[?#]/)[0]+rel;
  rel=b[1]+(rel[0]==='/'?'':(b[2]||'/').replace(/[^/]*$/,''))+rel;
 }
 var m=/^(https?):\/\/([^/?#]+)([^?#]*)([?#].*)?$/i.exec(rel);
 if(!m||m[2].indexOf('@')!==-1)throw Error('Use an HTTP(S) address without credentials');
 var parts=(m[3]||'/').split('/'),out=[];parts.forEach(function(x){if(x==='..'){if(out.length>1)out.pop();}else if(x!=='.')out.push(x);});
 return m[1].toLowerCase()+'://'+m[2]+out.join('/')+(m[4]||'');
}
function address(s){s=String(s).trim();if(!/^[a-z][a-z\d+.-]*:/i.test(s))s='https://'+s;return resolve('',s);}
function Collector(budget){this.text='';this.links=[];this.images=[];this.truncated=false;this.budget=budget||{used:0};}
Collector.prototype.add=function(s,pre){
 s=ascii(s);if(pre)s=s.replace(/\t/g,'    ');if(!pre)s=s.replace(/\s+/g,' ');
 if(!pre&&(!this.text||/[\n ]$/.test(this.text)))s=s.replace(/^ +/,'');
 var room=Math.max(0,LIMIT-this.budget.used);if(s.length>room)this.truncated=true;var added=s.slice(0,room);this.text+=added;this.budget.used+=added.length;
};
Collector.prototype.br=function(){var length=this.text.length;this.text=this.text.replace(/ +$/,'');this.budget.used-=length-this.text.length;if(this.text&&!/\n$/.test(this.text)){if(this.budget.used<LIMIT){this.text+='\n';this.budget.used++;}else this.truncated=true;}};
function Parser(url){this.url=url;this.base=url;var budget={used:0};this.full=new Collector(budget);this.main=new Collector(budget);this.stack=[];this.raw='';this.tag='';this.entity='';this.state='text';this.title='';this.titleDepth=0;this.hasMain=false;this.mainDepth=0;this.mainDone=false;this.pre=0;this.anchor=null;this.commentTail='';this.form=null;this.search=null;this.formCount=0;this.images=[];}
Parser.prototype.finishForm=function(){
 var f=this.form;this.form=null;
 if(f&&!f.unsupported&&f.inputs===1&&f.score&&(!this.search||f.score>this.search.score))this.search={action:f.action,fields:f.fields,score:f.score};
};
Parser.prototype.formTag=function(name,a,hidden){
 if(name==='form'){
  this.finishForm();if(++this.formCount>16||hidden||!this.active()||(a.method||'get').toLowerCase()!=='get')return;
  try{this.form={action:a.action?resolve(this.base,a.action):this.url,fields:[],inputs:0,score:/search/i.test((a.role||'')+' '+(a.id||'')+' '+(a.action||''))?1:0};}catch(_){}return;
 }
 var f=this.form;if(!f)return;
 if(name==='select'||name==='textarea'){f.unsupported=true;return;}
 if(name!=='input'||a.disabled!==undefined||a.form!==undefined||this.stack.some(function(x){return x.disabled;}))return;
 var type=(a.type||'text').toLowerCase();if(type==='submit'||type==='button'||type==='reset'||type==='image')return;
 if(type!=='hidden'&&type!=='text'&&type!=='search'){f.unsupported=true;return;}
 if(!a.name)return;
 if(hidden&&type!=='hidden')return;
 var key=entities(a.name),value=entities(a.value||'');if(key.length>128||value.length>512||f.fields.length>=16){f.unsupported=true;return;}
 var query=type!=='hidden';if(query){f.inputs++;f.score=Math.max(f.score,type==='search'?3:/^(q|s|search|query|search_query|keywords?|searchtext|searchterm)$/i.test(key)?2:0);}
 f.fields.push({name:key,value:value,query:query});
};
Parser.prototype.active=function(){return !this.stack.some(function(x){return x.hidden;});};
Parser.prototype.targets=function(){return this.mainDepth?[this.full,this.main]:[this.full];};
Parser.prototype.emit=function(s){if(this.titleDepth){if(this.title.length<160)this.title+=ascii(entities(s));return;}if(!this.active())return;var pre=this.pre>0;this.targets().forEach(function(c){c.add(s,pre);});};
Parser.prototype.break=function(){if(this.active())this.targets().forEach(function(c){c.br();});};
Parser.prototype.handle=function(tag){
 var end=/^\s*\//.test(tag),m=/^\s*\/?\s*([a-z][\w:-]*)/i.exec(tag);if(!m)return;var name=m[1].toLowerCase(),attrs={};
 tag.replace(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,function(_,k,a,b,c){attrs[k.toLowerCase()]=a!==undefined?a:b!==undefined?b:c!==undefined?c:'';return '';});
 if(end){
  if(name==='form')this.finishForm();
  if(name==='a'&&this.anchor){var a=this.anchor;this.anchor=null;var self=this;a.forEach(function(x){var label=x.c.text.slice(x.start).trim().slice(0,100)||x.url;if(x.c.links.length<MAX_LINKS){var id=x.c.links.length+1;x.c.add(' ['+id+']',false);x.c.links.push({id:id,url:x.url,label:label,start:x.start,end:x.c.text.length});}else x.c.truncated=true;});}
  var idx=-1;for(var i=this.stack.length-1;i>=0;i--)if(this.stack[i].name===name){idx=i;break;}
  if(idx>=0){var removed=this.stack.splice(idx);for(var j=0;j<removed.length;j++){if(removed[j].main){this.mainDepth=0;this.mainDone=true;}if(removed[j].pre)this.pre=Math.max(0,this.pre-1);if(removed[j].title)this.titleDepth=0;}}
  if(/^(p|div|section|article|main|h[1-6]|li|tr|pre|blockquote)$/.test(name))this.break();return;
 }
 if(name==='base'&&attrs.href&&this.base===this.url){try{this.base=resolve(this.url,attrs.href);}catch(_){}return;}
 var hidden=/^(script|style|svg|noscript|template|head)$/.test(name)||attrs.hidden!==undefined||attrs['aria-hidden']==='true'||/display\s*:\s*none|visibility\s*:\s*hidden/i.test(attrs.style||'');
 if(this.active())this.formTag(name,attrs,hidden);
 var inlineImage=-1;
 if(name==='img'&&!hidden&&this.active()){
  var source=attrs['data-src']||attrs.src;if(!source&&attrs.srcset)source=attrs.srcset.split(',')[0].trim().split(/\s+/)[0];
  if(source&&!(+attrs.width>0&&+attrs.width<=8&&+attrs.height>0&&+attrs.height<=8))try{
   var imageUrl=resolve(this.base,source);for(var k=0;k<this.images.length;k++)if(this.images[k].url===imageUrl){inlineImage=k;break;}
   if(inlineImage<0&&this.images.length<32){inlineImage=this.images.length;this.images.push({url:imageUrl,label:ascii(entities(attrs.alt||'Image '+(inlineImage+1))).replace(/[\n\t]/g,' ').slice(0,80)});}
  }catch(_){}
 }
 if(name==='title'){hidden=false;this.titleDepth=1;}
 var main=!this.hasMain&&!this.mainDone&&(name==='main'||name==='article')&&this.active();
 if(main){this.hasMain=true;this.mainDepth=1;}
 if(/^(br|p|div|section|article|main|h[1-6]|li|tr|pre|blockquote|hr)$/.test(name))this.break();
 if(name==='li')this.emit('* ');
 if(/^h[1-6]$/.test(name))this.emit('# ');
 if(name==='img'){
  if(inlineImage>=0){
   var caption='[Image '+(inlineImage+1)+': '+this.images[inlineImage].label+']';
   this.targets().forEach(function(c){c.br();var start=c.text.length;c.add(caption,false);c.br();if(c.text.length>start&&c.images.length<32)c.images.push({id:inlineImage,start:start,end:c.text.length});});
  }else if(attrs.alt)this.emit('['+entities(attrs.alt)+']');
 }
 if(name==='a'&&attrs.href&&this.active()&&!this.anchor){try{var u=resolve(this.base,attrs.href);this.anchor=this.targets().map(function(c){return {c:c,url:u,start:c.text.length};});}catch(_){} }
 if(!/^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/.test(name)&&! /\/\s*$/.test(tag)){
  if(this.stack.length<128){this.stack.push({name:name,hidden:hidden,main:main,pre:name==='pre',title:name==='title',disabled:name==='fieldset'&&attrs.disabled!==undefined});if(name==='pre')this.pre++;}
  else {this.full.truncated=this.main.truncated=true;this.state='stop';}
 }
 if(name==='script'||name==='style'){this.raw=name;this.rawEnd=new RegExp('</'+name+'\\s*>$','i');this.state='raw';this.commentTail='';}
};
Parser.prototype.feed=function(s){
 for(var i=0;i<s.length;i++){
  var ch=s[i];if(this.state==='stop')break;
  if(this.state==='comment'){this.commentTail=(this.commentTail+ch).slice(-3);if(this.commentTail==='-->')this.state='text';continue;}
  if(this.state==='raw'){this.commentTail=(this.commentTail+ch).slice(-16);if(this.rawEnd.test(this.commentTail)){var raw=this.raw;this.state='text';this.handle('/'+raw);this.raw='';}continue;}
  if(this.state==='tag'){
   if(this.tag==='!--'){this.state='comment';this.commentTail='';continue;}
   if(ch==='>'&&!this.quote){var t=this.tag;this.tag='';this.state='text';this.handle(t);}
   else {if(ch===this.quote)this.quote='';else if(!this.quote&&(ch==='"'||ch==="'"))this.quote=ch;if(this.tag.length<4096)this.tag+=ch;else{this.full.truncated=true;this.tag='';this.quote='';this.state='text';}}
  }else if(this.state==='entity'){
   if(ch===';'){this.emit(entities('&'+this.entity+';'));this.entity='';this.state='text';}
   else if(/[\s<&]/.test(ch)||this.entity.length>=32){this.emit('&'+this.entity);this.entity='';this.state='text';i--;}
   else this.entity+=ch;
  }else if(ch==='<'){this.state='tag';this.tag='';this.quote='';}
  else if(ch==='&'){this.state='entity';this.entity='';}
  else this.emit(ch);
 }
};
Parser.prototype.finish=function(){if(this.state==='entity')this.emit('&'+this.entity);this.finishForm();return {title:this.title.trim(),full:this.full,main:this.hasMain&&this.main.text.trim()?this.main:null,search:this.search,images:this.images};};
function parse(s,url){var p=new Parser(url);p.feed(s);return p.finish();}
module.exports={Parser:Parser,parse:parse,ascii:ascii,entities:entities,resolve:resolve,address:address,Collector:Collector,LIMIT:LIMIT};
