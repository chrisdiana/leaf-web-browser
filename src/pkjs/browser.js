'use strict';
var H=require('./html'),Bookmarks=require('./bookmarks'),Images=require('./images');
var PAGE=2800,MAX_BODY=1024*1024;
function retryAfter(value,now){
 value=String(value||'').trim();var until;
 if(/^\d+(?:\.\d+)?$/.test(value))until=now+Number(value)*1000;
 else if(value)until=Date.parse(value);
 return Number.isFinite(until)?Math.max(now,until):now+60000;
}
function rateLimitError(until){var seconds=Math.max(0,Math.ceil((until-Date.now())/1000)),error=Error('Website returned HTTP 429. '+(seconds?'Try again in '+seconds+' second'+(seconds===1?'':'s')+'.':'Try again.'));error.status=429;error.retryAt=until;return error;}
function origin(url){return H.address(url).match(/^https?:\/\/[^/]+/i)[0].toLowerCase();}
function paginate(c){var pages=[],pos=0;do{var end=Math.min(pos+PAGE,c.text.length);if(end<c.text.length){var n=c.text.lastIndexOf('\n',end);if(n>pos+PAGE/2)end=n+1;else{n=c.text.lastIndexOf(' ',end);if(n>pos+PAGE/2)end=n+1;}}(c.images||[]).forEach(function(im){if(im.start<end&&im.end>end)end=im.start>pos?im.start:im.end;});pages.push({start:pos,end:end});pos=end;}while(pos<c.text.length);return pages;}
function fetchPage(url,done){
 var xhr=new XMLHttpRequest(),finished=false,timer;
 function finish(err,result){if(finished)return;finished=true;clearTimeout(timer);xhr.onload=xhr.onerror=xhr.onabort=xhr.ontimeout=xhr.onprogress=xhr.onreadystatechange=null;done(err,result);}
 function tooBig(){finish(Error('Page exceeds the 1 MiB download limit.'));xhr.abort();}
 xhr.onload=function(){
  if(xhr.status===429){var limited=rateLimitError(retryAfter(xhr.getResponseHeader('Retry-After'),Date.now()));limited.url=xhr.responseURL||url;return finish(limited);}
  if(xhr.status<200||xhr.status>=300)return finish(Error('Website returned HTTP '+xhr.status+'.'));
  var text=xhr.responseText||'';if(text.length>MAX_BODY)return tooBig();
  // responseText uses UTF-16; check UTF-8 byte length too without allocating a second body.
  var bytes=0;for(var i=0;i<text.length;i++){var c=text.charCodeAt(i);bytes+=c<128?1:c<2048?2:c>=0xd800&&c<=0xdbff&&i+1<text.length?(i++,4):3;if(bytes>MAX_BODY)return tooBig();}
  var type=(xhr.getResponseHeader('Content-Type')||'').split(';')[0].trim().toLowerCase();
  if(['text/html','application/xhtml+xml','text/plain'].indexOf(type)<0)return finish(Error('Only HTML and plain-text pages are supported.'));
  var finalUrl;try{finalUrl=H.resolve(url,xhr.responseURL||url);}catch(e){return finish(e);}
  finish(null,{url:finalUrl,text:text,type:type});text=null;
 };
 xhr.onreadystatechange=function(){if(xhr.readyState===2){var n=+(xhr.getResponseHeader('Content-Length')||0);if(n>MAX_BODY)tooBig();}};
 xhr.onprogress=function(e){if(e.loaded>MAX_BODY||((xhr.responseText||'').length>MAX_BODY))tooBig();};
 xhr.onerror=function(){
  // Current Pebble runtimes mark denied network access on the request. Older
  // runtimes omit this flag, so leave other network failures unclassified.
  finish(Error(xhr._notAllowed===true?'Website permission needed. Allow access in the Pebble phone app, then retry.':'Website network request failed. Try again or try another website.'));
 };
 xhr.ontimeout=function(){finish(Error('Website timed out. Try again.'));};
 xhr.onabort=function(){finish(Error('Request cancelled.'));};
 timer=setTimeout(function(){finish(Error('Website timed out. Try again.'));xhr.abort();},20000);
 try{xhr.open('GET',url,true);xhr.timeout=20000;xhr.send();}catch(e){finish(Error('Cannot open website: '+e.message));}
 return function(){finish(Error('Request cancelled.'));xhr.abort();};
}
function Browser(storage,fetcher,imageFetcher){
 this.storage=storage;this.fetch=fetcher||fetchPage;this.fetchImage=imageFetcher||Images.fetchImage;this.cache=[];this.history=[];this.current=null;this.serial=0;this.generation=0;this.abort=null;this.cooldowns=[];this.failedNavigation=null;this.positionStorageFailed=false;
 try{var saved=JSON.parse(storage.getItem('leaf-bookmarks-state')||'null');if(saved&&Array.isArray(saved.bookmarks)){this.bookmarks=saved.bookmarks;this.bookmarkRevision=+saved.revision||0;}else this.bookmarks=JSON.parse(storage.getItem('browser-bookmarks')||'null');}catch(_){}
 if(!Array.isArray(this.bookmarks))this.bookmarks=[{label:'Example page',url:'https://example.com/'},{label:'Text-only news',url:'https://text.npr.org/'}];
 if(this.bookmarkRevision===undefined){try{this.bookmarkRevision=+(storage.getItem('browser-bookmark-revision')||0);}catch(_){this.bookmarkRevision=0;}}
 try{this.last=JSON.parse(storage.getItem('browser-last')||'null');}catch(_){}
}

// Tentative navigation becomes committed only after the response's final Bluetooth ACK.
Browser.prototype.checkpoint=function(){return {current:this.current,history:this.history.slice(),last:this.last,positions:this.cache.map(function(d){return {doc:d,page:d.page,scroll:d.scroll,full:d.full};})};};
Browser.prototype.restore=function(c){if(!c)return;this.current=c.current;this.history=c.history;this.last=c.last;c.positions.forEach(function(p){p.doc.page=p.page;p.doc.scroll=p.scroll;p.doc.full=p.full;});if(this.current&&this.cache.indexOf(this.current)<0){this.cache.push(this.current);if(this.cache.length>5)this.cache.shift();}this.persistLast();};

Browser.prototype.cancel=function(){this.generation++;if(this.abort){var a=this.abort;this.abort=null;a();}};
Browser.prototype.persistLast=function(){try{this.storage.setItem('browser-last',JSON.stringify(this.last));this.positionStorageFailed=false;return true;}catch(_){this.positionStorageFailed=true;return false;}};
Browser.prototype.remember=function(){if(!this.current)return;this.last={url:this.current.url,page:this.current.page,scroll:this.current.scroll,full:this.current.full};return this.persistLast();};
Browser.prototype.collector=function(d){return d.full||!d.parsed.main?d.parsed.full:d.parsed.main;};
Browser.prototype.snapshot=function(){var d=this.current;return d?{url:d.url,page:d.page,scroll:d.scroll,full:d.full}:null;};
Browser.prototype.find=function(id){return this.cache.filter(function(d){return d.id===id;})[0];};
Browser.prototype.sync=function(m){if(!m.Doc)return;var d=this.find(String(m.Doc));if(!d)throw Error('Page cache expired. Open the page again.');this.current=d;var pages=paginate(this.collector(d));d.page=Math.max(0,Math.min(pages.length-1,+m.Page||0));d.scroll=Math.max(0,Math.min(3072,+m.Scroll||0));};
Browser.prototype.cooldown=function(url){var now=Date.now(),key=origin(url);this.cooldowns=this.cooldowns.filter(function(item){return item.until>now;});return this.cooldowns.filter(function(item){return item.origin===key;})[0];};
Browser.prototype.recordCooldown=function(url,error){
 if(error.status!==429)return;
 var keys=[origin(url)],until=Number.isFinite(error.retryAt)?Math.max(Date.now(),error.retryAt):Date.now()+60000;
 try{if(error.url&&keys.indexOf(origin(error.url))<0)keys.push(origin(error.url));}catch(_){}
 this.cooldowns=this.cooldowns.filter(function(item){return item.until>Date.now()&&keys.indexOf(item.origin)<0;});
 keys.forEach(function(key){this.cooldowns.push({origin:key,until:until});},this);while(this.cooldowns.length>16)this.cooldowns.shift();
};
Browser.prototype.open=function(url,opts,done){
 var self=this;opts=opts||{};try{url=H.address(url);}catch(e){return done(e);}
 var previous=this.snapshot();this.cancel();var generation=this.generation;
 var cooldown=this.cooldown(url);if(cooldown){this.failedNavigation={url:url,opts:opts};return done(rateLimitError(cooldown.until));}
 function complete(err,value){
  if(generation!==self.generation)return;self.abort=null;if(err){self.failedNavigation={url:url,opts:opts};self.recordCooldown(url,err);return done(err);}
  try{
   var parsed;if(value.type==='text/plain'){var c=new H.Collector();c.add(value.text,true);parsed={title:value.url,full:c,main:null};}else parsed=H.parse(value.text,value.url);
   if(!parsed.full.text.trim())throw Error('No readable text. This page may require JavaScript or login.');
   var d={id:String(++self.serial),url:value.url,parsed:parsed,full:!!opts.full,page:0,scroll:0};
   d.page=Math.max(0,Math.min(paginate(self.collector(d)).length-1,opts.page||0));d.scroll=opts.scroll||0;
   if(previous&&!opts.replace)self.history.push(previous);if(self.history.length>10)self.history.shift();
   if(opts.back)self.history.pop();
   self.cache.push(d);if(self.cache.length>5)self.cache.shift();self.current=d;self.failedNavigation=null;self.remember();done(null,self.page());
  }catch(e){self.failedNavigation={url:url,opts:opts};done(e);}
 }
 this.abort=this.fetch(url,complete);
};
Browser.prototype.page=function(){
 var d=this.current;if(!d)throw Error('Open a bookmark or a URL in phone settings.');var c=this.collector(d),pages=paginate(c),p=pages[d.page];this.remember();
 var images=(c.images||[]).filter(function(im){return im.start>=p.start&&im.end<=p.end;});
 return [d.id,d.page,pages.length,d.scroll,c.truncated?1:0,d.full?1:0,images.length].join('\t')+'\n'+H.ascii(d.parsed.title||d.url).replace(/[\n\t]/g,' ').slice(0,100)+'\n'+(images.length?images.map(function(im){return [im.id,im.start-p.start,im.end-p.start].join(',');}).join(';')+'\n':'')+(c.text.slice(p.start,p.end)||'(No readable text)');
};
Browser.prototype.links=function(){var d=this.current,c=this.collector(d),p=paginate(c)[d.page];return c.links.filter(function(l){return l.start<p.end&&l.end>p.start;});};
Browser.prototype.linkAt=function(offset){
 var d=this.current,c=this.collector(d),p=paginate(c)[d.page];offset=Number(offset);
 if(!Number.isInteger(offset)||offset<0||offset>=p.end-p.start)return null;
 var absolute=p.start+offset;return this.links().filter(function(l){return absolute>=l.start&&absolute<l.end;})[0]||null;
};
Browser.prototype.back=function(done){
 var self=this;if(!this.history.length){this.current=null;return done(null,'HOME');}
 var old=this.history[this.history.length-1],cached=this.cache.filter(function(d){return d.url===old.url;}).pop();
 if(cached){this.history.pop();this.current=cached;cached.full=old.full;cached.page=Math.min(old.page,paginate(this.collector(cached)).length-1);cached.scroll=old.scroll;return done(null,this.page());}
 this.open(old.url,{replace:true,full:old.full,page:old.page,scroll:old.scroll,back:true},done);
};
Browser.prototype.addBookmark=function(label,url){
 url=H.address(url);if(this.bookmarks.some(function(b){return b.url===url;}))return false;
 this.saveBookmarks(this.bookmarks.concat([{label:label||url,url:url}]));return true;
};
Browser.prototype.bookmark=function(){var d=this.current;if(!d)throw Error('Open a page first.');this.addBookmark(d.parsed.title||d.url,d.url);};
Browser.prototype.saveBookmarks=function(items,revision){
 if(revision!==undefined&&+revision!==this.bookmarkRevision)throw Error('Bookmarks changed. Refresh the bookmark list and try again.');
 var next=Bookmarks.normalize(items),nextRevision=this.bookmarkRevision+1;
 // One storage write commits data and revision together. Quota errors leave the old list intact.
 this.storage.setItem('leaf-bookmarks-state',JSON.stringify({revision:nextRevision,bookmarks:next}));this.bookmarks=next;this.bookmarkRevision=nextRevision;
};
Browser.prototype.bookmarkRows=function(offset,home,query){
 offset=Number(offset||0);if(!Number.isInteger(offset)||offset<0)throw Error('Invalid bookmark page.');
 query=H.ascii(query||'').toLowerCase().trim();var matches=[];
 this.bookmarks.forEach(function(bookmark,index){if(!query||H.ascii(bookmark.label+' '+bookmark.url).toLowerCase().indexOf(query)>=0)matches.push(index);});
 var batch=24;offset=Math.min(offset,Math.max(0,Math.floor((matches.length-1)/batch)*batch));
 var rows=['@revision\t'+this.bookmarkRevision,'@offset\t'+offset,'@total\t'+matches.length];
 if(home)rows.push('resume\tLast visited'+(this.last?'':' (none)'));
 var self=this;matches.slice(offset,offset+batch).forEach(function(index){rows.push(index+'\t'+self.bookmarks[index].label);});
 if(offset)rows.push('bprev\tPrevious bookmarks');if(offset+batch<matches.length)rows.push('bnext\tMore bookmarks');
 return rows.join('\n');
};
Browser.prototype.command=function(m,done){
 var self=this;try{
  var op=m.Op;
  if(op==='bookmarkSearch'){if(typeof m.Url!=='string'||m.Url.length>384)throw Error('Bookmark search text is too long.');return done(null,this.bookmarkRows(m.Choice,false,m.Url));}
  if(op==='bookmarkList')return done(null,this.bookmarkRows(m.Choice,false));
  if(op==='home')return done(null,this.bookmarkRows(m.Choice,true));
  if(op==='bookmarkGet'){
   var index=+m.Choice,item=this.bookmarks[index];if(!item||+m.Revision!==this.bookmarkRevision)throw Error('Bookmarks changed. Reopen the bookmark list.');
   if(item.url.length>384)throw Error('URL too long to edit on watch. Use phone settings.');
   return done(null,this.bookmarkRevision+'\t'+index+'\n'+item.label+'\n'+item.url);
  }
  if(op==='bookmarkSave'||op==='bookmarkDelete'){
   if(+m.Revision!==this.bookmarkRevision)throw Error('Bookmarks changed. Reopen the bookmark list.');
   var at=+m.Choice,items=this.bookmarks.slice();
   if(!Number.isInteger(at)||at < -1||at>=items.length)throw Error('Bookmark no longer exists.');
   if(op==='bookmarkDelete'){if(at<0)throw Error('Choose a bookmark first.');items.splice(at,1);}
   else {if(typeof m.Url!=='string'||m.Url.length>384||typeof m.Label!=='string'||m.Label.length>60)throw Error('Bookmark text is too long.');var next={label:m.Label,url:m.Url};if(at<0)items.push(next);else items[at]=next;}
   this.saveBookmarks(items,m.Revision);return done(null,'Bookmarks saved');
  }
  this.sync(m);var d=this.current;
  if(op==='retry'){var failed=this.failedNavigation;if(!failed)throw Error('No failed page request to retry.');return this.open(failed.url,failed.opts,done);}
  if(op==='searchReady'||op==='siteSearch'){
   if(!d)throw Error('Open a webpage before searching this site.');
   var form=d.parsed.search;if(!form)throw Error('No supported search form on this page. Open the site home page and try again.');
   if(op==='searchReady')return done(null,'SEARCH');
   if(typeof m.Url!=='string'||m.Url.length>384||!m.Url.trim())throw Error('Enter a search query.');
   function encode(s){return encodeURIComponent(s).replace(/%20/g,'+');}
   var target=form.action.split(/[?#]/)[0]+'?'+form.fields.map(function(f){return encode(f.name)+'='+encode(f.query?m.Url.trim():f.value);}).join('&');
   if(target.length>2048)throw Error('Search address is too long.');
   return this.open(target,{},done);
  }
  if(op==='openUrl'){if(typeof m.Url!=='string'||m.Url.length>384)throw Error('URL is too long.');return this.open(m.Url,{},done);}

  if(op==='bookmarkOpen'){if(m.Revision!==undefined&&+m.Revision!==this.bookmarkRevision)throw Error('Bookmarks changed. Refresh Home and try again.');var b=this.bookmarks[+m.Choice];if(!b)throw Error('Bookmark no longer exists. Refresh Home.');return this.open(b.url,{},done);}
  if(op==='resume'){if(!this.last)throw Error('No page to resume.');return this.open(this.last.url,{replace:true,page:this.last.page,scroll:this.last.scroll,full:this.last.full},done);}
  if(op==='current')return this.current?done(null,this.page()):done(null,'HOME');
  if(op==='back')return this.back(done);
  if(!d)throw Error('Open a page first.');
  if(op==='imageList'){
   var images=d.parsed.images||[],start=Math.max(0,+m.Choice||0);if(!Number.isInteger(start))throw Error('Invalid image list.');
   var imageRows=images.slice(start,start+24).map(function(x,i){return (start+i)+'\t'+(x.label||'Image '+(start+i+1));});if(start+24<images.length)imageRows.push('more\tMore images...');return done(null,imageRows.join('\n')||'-\tNo images found');
  }
  if(op==='image'||op==='inlineImage'){
   var selectedImage=(d.parsed.images||[])[+m.Choice];if(!selectedImage)throw Error('Image no longer available.');
   if(this.imageCache&&this.imageCache.url===selectedImage.url)return done(null,this.imageCache.preview);
   var imageGeneration=this.generation;this.abort=this.fetchImage(selectedImage.url,function(err,preview){if(imageGeneration!==self.generation)return;self.abort=null;if(!err)self.imageCache={url:selectedImage.url,preview:preview};done(err,preview);});return;
  }
  if(op==='holdLink'){var held=this.linkAt(m.Choice);return held?done(null,'LINK\n'+held.id+'\n'+H.ascii(held.label).replace(/[\n\t]/g,' ').slice(0,100)):done(null,'NO_LINK');}
  if(op==='bookmarkLink'){var savedLink=this.links().filter(function(x){return x.id===+m.Choice;})[0];if(!savedLink)throw Error('Link no longer available.');return done(null,this.addBookmark(savedLink.label,savedLink.url)?'Link bookmarked':'Link already bookmarked');}
  if(op==='tapLink'){var target=this.linkAt(m.Choice);return target?this.open(target.url,{},done):done(null,'NO_LINK');}
  if(op==='page'){d.page=Math.max(0,Math.min(paginate(this.collector(d)).length-1,+m.Choice||0));d.scroll=+m.Choice<+m.Page?3072:0;return done(null,this.page());}
  if(op==='links'){var all=this.links(),offset=Math.max(0,+m.Choice||0),rows=all.slice(offset,offset+30).map(function(l){return l.id+'\t'+H.ascii(l.label).replace(/[\n\t]/g,' ').slice(0,80);});if(all.length>offset+30)rows.push('more\tMore links...');return done(null,rows.join('\n')||'-\tNo links on this text page');}
  if(op==='link'){var l=this.links().filter(function(x){return x.id===+m.Choice;})[0];if(!l)throw Error('Link no longer available.');return this.open(l.url,{},done);}
  if(op==='refresh')return this.open(d.url,{replace:true,full:d.full,page:d.page,scroll:d.scroll},done);
  if(op==='full'){d.full=!d.full;d.page=d.scroll=0;return done(null,this.page());}
  if(op==='bookmark'){this.bookmark();return done(null,'Bookmark saved');}
  throw Error('Unknown browser request');
 }catch(e){done(e);}
};
module.exports={Browser:Browser,fetchPage:fetchPage,paginate:paginate,PAGE:PAGE};
