'use strict';
var Browser=require('./browser').Browser,Bookmarks=require('./bookmarks');
var browser=new Browser(localStorage),session=Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,8),generation=0,busy=false,configBusy=false,checkpoint=null,status='Ready';
// One physical Bluetooth send at a time, including handshakes and superseding requests.
var outbox=[],sending=false;
function pump(){
 if(sending)return;
 var job;while(outbox.length){job=outbox.shift();if(job.token===null||job.token===generation)break;job=null;}
 if(!job)return;
 sending=true;
 try{Pebble.sendAppMessage(job.message,function(){sending=false;job.ok();pump();},function(){sending=false;job.fail();pump();});}
 catch(e){sending=false;job.fail();pump();}
}
function send(message,token,ok,fail){outbox.push({message:message,token:token,ok:ok,fail:fail});pump();}
function state(){return {bookmarks:browser.bookmarks,revision:browser.bookmarkRevision,url:browser.current?browser.current.url:browser.last?browser.last.url:'',busy:busy||configBusy,status:status};}
function push(){if(typeof Pebble.sendConfigMessage==='function')Pebble.sendConfigMessage(state());}
function hello(action){send({Request:0,Session:session,Status:200,Data:action||'ready'},null,function(){},function(){});}
function replyImage(id,image,token){
 var offset=0;
 if(!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<1||image.height<1||image.width>112||image.height>112||image.pixels.length!==image.width*image.height)return reply(id,500,'Invalid image preview.',token);
 function next(){if(token!==generation)return;var end=Math.min(offset+90,image.pixels.length),hex='';for(var i=offset;i<end;i++)hex+=('0'+image.pixels[i].toString(16)).slice(-2);
  send({Request:id,Session:session,Status:206,Offset:offset,Total:image.pixels.length,Width:image.width,Height:image.height,Data:hex},token,function(){if(token!==generation)return;offset=end;if(offset<image.pixels.length)next();else{checkpoint=null;busy=false;push();}},function(){if(token===generation){checkpoint=null;busy=false;status='Image transfer failed. Try again.';push();}});
 }next();
}
function reply(id,code,data,token){
 if(code===200&&data&&data.pixels)return replyImage(id,data,token);
 var offset=0;data=String(data)||' ';if(data.length>3500){code=500;data='Document response exceeds the transfer limit.';}
 function next(){if(token!==generation)return;var chunk=data.slice(offset,offset+180);
  send({Request:id,Session:session,Status:code,Offset:offset,Total:data.length,Data:chunk},token,function(){if(token!==generation)return;offset+=chunk.length;if(offset<data.length)next();else{checkpoint=null;busy=false;push();}},function(){if(token===generation){browser.restore(checkpoint);checkpoint=null;busy=false;status='Bluetooth transfer failed. Try again.';push();}});
 }next();
}
Pebble.addEventListener('ready',function(){hello();});
Pebble.addEventListener('appmessage',function(e){
 var m=e.payload||{};if(m.Op==='hello'){hello();return;}
 if(m.Session!==session){hello();return;}
 // Position updates are independent and never cancel navigation or its transfer.
 if(m.Op==='checkpoint'){
  if(!busy&&!configBusy&&browser.current&&String(m.Doc)===browser.current.id){try{browser.sync(m);browser.remember();}catch(_){}}
  return;
 }
 generation++;
 if(configBusy){reply(m.Request,409,'Wait for the page opened from phone settings.',generation);return;}
 // A new document ID in the next request proves the watch received that navigation.
 if(checkpoint&&(m.Op==='cancel'||!browser.current||String(m.Doc)!==browser.current.id))browser.restore(checkpoint);
 checkpoint=null;browser.cancel();busy=false;
 if(m.Op==='cancel')return;
 var token=generation;busy=true;checkpoint=browser.checkpoint();
 browser.command(m,function(err,data){if(token!==generation)return;status=err?err.message:'Ready';reply(m.Request,err?400:200,err?err.message:data,token);});
});
function configure(m,done){
 try{
  if(m.type==='state')return done(state());
  if(busy||configBusy)throw Error('Wait for the current page transfer.');
  if(m.type==='importPreview')return done({ok:true,bookmarks:Bookmarks.parse(m.json)});
  if(m.type==='export')return done({ok:true,json:Bookmarks.stringify(m.bookmarks)});
  if(m.type==='save'){browser.saveBookmarks(m.bookmarks,m.revision);status='Bookmarks saved';hello('bookmarks');push();return done({ok:true});}
  if(m.type==='open'){configBusy=true;push();return browser.open(m.url,{},function(err){configBusy=false;status=err?err.message:'Page ready on watch';if(!err)hello('open');push();done(err?{ok:false,error:err.message}:{ok:true});});}
  throw Error('Unknown settings request');
 }catch(e){done({ok:false,error:e.message});}
}
Pebble.addEventListener('configmessage',function(e){configure(e.data||{},function(value){e.respond(value);});});
