/* File access runs only in the phone settings plugin with user-selected handles. */
Pebble.registerConfigHandler(async function(message,respond){
 try{
  if(message.type==='import'){
   const handle=await Pebble.fileSystem.getHandle(message.id),file=await handle.getFile();
   if(file.size>64*1024*1024)throw Error('This backup file is too large to load on the phone.');
   respond({ok:true,json:await file.text()});
  }else if(message.type==='export'){
   if(typeof message.json!=='string')throw Error('Invalid bookmark export.');
   JSON.parse(message.json);
   const folder=await Pebble.fileSystem.getHandle(message.id),name='LeafWebBrowser-bookmarks-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
   const file=await folder.getFileHandle(name,{create:true}),writer=await file.createWritable();
   try{await writer.write(message.json);await writer.close();}catch(e){if(writer.abort)await writer.abort();throw e;}
   respond({ok:true,name:name});
  }else respond({ok:false,error:'Unknown file request'});
 }catch(e){respond({ok:false,error:e.message||String(e)});}
});
