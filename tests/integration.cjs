const vm=require('vm'),fs=require('fs'),assert=require('assert/strict'),{randomUUID}=require('crypto');
const path=require('path'), root=path.resolve(__dirname,'..');
const securitySource=fs.readFileSync(path.join(root,'js/security.js'),'utf8');
const source=fs.readFileSync(path.join(root,'app.js'),'utf8').replace(/\}\)\(\);\s*$/, 'window.TEST={request,ensureSchema,readRows,append,upload,record,matches,refresh,lock,validCoord,initAuth,getRows:()=>rows,getUser:()=>user,getSession:()=>session,checkArchiveAccess,authorizeArchiveFile,blobUrl,verifyArchiveMedia,reviseEvent,editEvent,openForm,findPlaces,placePosition,choosePlace,attachments,raw:()=>rawRows,pending:()=>pendingFiles,selected:()=>chosenPlaceId,optimizeForUpload,optimizePhoto,optimizeVideo,staticPng,formatBytes,careForVito};})();');
const {createCanvas,loadImage}=require('@napi-rs/canvas');const sharp=require('sharp');
const records=[], files=new Map(), pending=new Map();let seq=0;const scope='openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly';
class Element{
 constructor(){this.hidden=false;this.value='';this.textContent='';this.innerHTML='';this.options=[];this.files=[];this.children=[];this.dataset={};this.style={};this.classList={toggle(){}};this.listeners={};this.open=false;}
 addEventListener(t,f){this.listeners[t]=f}
 replaceChildren(...v){this.children=v;this.options=v;this.innerHTML='';this.textContent='';this.value=v[0]?.value||''}
 add(o){this.options.push(o)}
 append(...children){this.children.push(...children)}
 reset(){}
 querySelectorAll(){return []}
 close(){this.open=false;this.listeners.close?.()}
 showModal(){this.open=true}
 setAttribute(){}
}
function make(name,{preauthorized=false}={}){
 const grants=new Set(preauthorized?['folder','sheet']:[]);let pickedId='',wrongPick=false,mediaRequests=0;
 const elements=new Map(),get=k=>{if(!elements.has(k))elements.set(k,new Element);return elements.get(k)};
 const document={querySelector:get,querySelectorAll:()=>[],createElement:(tag)=>{
 if(tag!=='canvas')return new Element();
 const c=createCanvas(1,1);
 return {get width(){return c.width},set width(v){c.width=v},get height(){return c.height},set height(v){c.height=v},getContext:(...args)=>c.getContext(...args),toBlob:(cb,type,quality)=>cb(new Blob([c.toBuffer(type,quality)],{type}))};
 },addEventListener(){},hidden:false};
 const res=(body,status=200,headers={})=>new Response(body===null?null:JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...headers}});
 const fetch=async(url,options)=>{
  const u=new URL(url),method=options.method||'GET';assert.equal(options.headers.Authorization,'Bearer '+name);
  if(u.hostname==='openidconnect.googleapis.com')return res({email:name+'@example.test',sub:name,given_name:name,email_verified:true});
  if(u.hostname==='sheets.googleapis.com'){
   const p=decodeURIComponent(u.pathname);
   if(method!=='GET'&&!grants.has('sheet'))return res({error:{message:'not authorized'}},403);
   if(p.endsWith('!A1:W1')){if(method==='PUT'){records[0]=JSON.parse(options.body).values[0];return res({})}return res({values:records.length?[records[0]]:[]})}
   if(p.endsWith('!V1:W1')){assert.equal(method,'PUT');records[0].push(...JSON.parse(options.body).values[0]);return res({})}
   if(p.endsWith('!A2:W'))return res({values:records.slice(1)});
   if(p.endsWith('!A:W:append')){assert.equal(u.searchParams.get('valueInputOption'),'RAW');records.push(...JSON.parse(options.body).values);return res({})}
  }
  if(u.pathname==='/upload/drive/v3/files'){
   if(method==='POST'){assert(grants.has('folder'));const id='file'+(++seq);const meta=JSON.parse(options.body);assert.equal(meta.parents[0],'folder');pending.set(id,{meta,offset:0});return new Response(null,{headers:{Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id='+id}})}
   const id=u.searchParams.get('upload_id'),upload=pending.get(id), range=options.headers['Content-Range'];const [,start,end,total]=range.match(/bytes (\d+)-(\d+)\/(\d+)/).map(Number);assert.equal(start,upload.offset);upload.offset=end+1;assert.equal(options.body.size,end-start+1);if(end+1<total)return new Response(null,{status:308,headers:{Range:'bytes=0-'+end}});files.set(id,upload);return res({id,mimeType:upload.meta.mimeType})
  }
  if(u.pathname.startsWith('/drive/v3/files/')){
   const id=u.pathname.split('/').pop();
   if(id==='folder'||id==='sheet')return res({id,name:id,mimeType:id==='folder'?'application/vnd.google-apps.folder':'application/vnd.google-apps.spreadsheet',isAppAuthorized:grants.has(id),capabilities:{canAddChildren:true,canEdit:true}});
   if(id==='foreign')return res({id,mimeType:'image/jpeg',parents:['outside']});
   if(id==='outside')return res({id,mimeType:'application/vnd.google-apps.folder',parents:[]});
   if(id==='nested')return res({id,mimeType:'application/vnd.google-apps.folder',parents:['folder']});
   if(files.has(id)){
    if(u.searchParams.get('alt')==='media'){mediaRequests++;return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':files.get(id).meta.mimeType}})}
    return res({id,mimeType:files.get(id).meta.mimeType,parents:files.get(id).parents||['folder']});
   }
   return res({error:{message:'not found'}},404);
  }
  throw Error('Unexpected request '+url);
 };
 let callback;
 const ctx={document,console,URL,URLSearchParams,Option:class{constructor(label,value){this.label=label;this.value=value}},fetch,crypto:{randomUUID},setTimeout:()=>1,clearTimeout(){},setInterval(){},Date,Response,Blob,File,Uint8Array,DataView,createImageBitmap:async file=>loadImage(Buffer.from(await file.arrayBuffer())),Map,Set,JSON,Number,String,Promise};
 ctx.window=ctx;ctx.window.addEventListener=()=>{};ctx.window.location={origin:'https://example.test'};ctx.window.OURS_CONFIG={clientId:'client',folderId:'folder',spreadsheetId:'sheet',sheetTab:'Records',mapsKey:'demo-mock',pickerKey:'picker-mock',pickerAppId:'1234'};
 const mockPlace={id:'mock-cafe',displayName:'Mock Café',formattedAddress:'Mock Address',location:{lat:()=>12.981,lng:()=>77.601}};
 class Place{constructor({id}){this.id=id}async fetchFields({fields}){assert.deepEqual(Array.from(fields),['location']);this.location=mockPlace.location}static async searchByText({textQuery,fields,maxResultCount}){assert.equal(textQuery,'Cafe in Bengaluru');assert.equal(maxResultCount,6);assert(fields.includes('location'));return {places:[mockPlace]}}}
 class DocsView{setMode(){return this}setFileIds(id){this.id=id;return this}setIncludeFolders(){return this}setSelectFolderEnabled(){return this}}
 class PickerBuilder{addView(v){this.id=v.id;return this}setOAuthToken(t){assert.equal(t,name);return this}setDeveloperKey(){return this}setAppId(){return this}setOrigin(){return this}setTitle(){return this}enableFeature(){return this}setCallback(cb){this.cb=cb;return this}build(){const self=this;return {setVisible(v){if(v){pickedId=wrongPick?'foreign':self.id;if(!wrongPick)grants.add(self.id);queueMicrotask(()=>self.cb({action:'picked',docs:[{id:pickedId}]}))}},dispose(){}}}}
 ctx.google={picker:{DocsView,PickerBuilder,ViewId:{FOLDERS:'folders',SPREADSHEETS:'sheets'},DocsViewMode:{LIST:'list'},Feature:{NAV_HIDDEN:'hidden'},Action:{PICKED:'picked',CANCEL:'cancel',ERROR:'error'}},maps:{Map:function(){},importLibrary:async()=>({Place})},accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:function(opts){assert.equal(opts.scope,scope);assert.equal(opts.include_granted_scopes,false);callback=opts.callback;return {requestAccessToken(opts){assert.equal(opts.include_granted_scopes,false)}}}}}};
 vm.createContext(ctx);vm.runInContext(securitySource,ctx);vm.runInContext(source,ctx);assert(ctx.TEST.initAuth());
 return {T:ctx.TEST,security:ctx.OURS_SECURITY,get,grants,wrongPick:v=>wrongPick=v,mediaRequests:()=>mediaRequests,login:(s=scope)=>callback({access_token:name,expires_in:3600,scope:s})};
}
(async()=>{
 const a=make('Alice');
 await a.login(scope+' https://www.googleapis.com/auth/drive');assert.equal(a.T.getUser(),null);assert.match(a.get('#gateStatus').textContent,/unexpected permissions/);
 await a.login(scope.replace(' https://www.googleapis.com/auth/drive.readonly',''));assert.equal(a.T.getUser(),null);
 await a.login();assert.equal(a.T.getUser(),null);assert.equal(a.get('#accessSetup').hidden,false);
 a.wrongPick(true);await a.T.authorizeArchiveFile('folder');assert.equal(a.grants.has('folder'),false);assert.match(a.get('#gateStatus').textContent,/Select only/);
 a.wrongPick(false);await a.T.authorizeArchiveFile('folder');assert(a.grants.has('folder'));assert.equal(a.get('#finishAccess').disabled,true);
 await a.T.authorizeArchiveFile('sheet');assert(a.grants.has('sheet'));assert.equal(a.get('#finishAccess').disabled,false);await a.get('#finishAccess').onclick();assert.equal(a.T.getUser().name,'Alice');
 assert.throws(()=>a.security.apiURL('https://evil.example/','GET',{sheetTab:'Records',spreadsheetId:'sheet'}),/unexpected API/);
 assert.throws(()=>a.security.uploadURL('https://www.googleapis.com/drive/v3/files?upload_id=bad'),/Unexpected upload/);
 await assert.rejects(()=>a.T.request('https://www.googleapis.com:444/drive/v3/files/folder'),/Blocked unexpected/);
 await assert.rejects(()=>a.T.request('https://www.googleapis.com/drive/v3/files/folder',{method:'DELETE'}),/Blocked unexpected/);assert.equal(records[0].length,23);
 const event=a.T.record({kind:'event',title:'Café date',date:'2026-12-10',tags:['date'],lat:'12.97',lng:'77.59',location:'Our cafe'});await a.T.append([event]);
 const blob=new Blob([new Uint8Array(9*1024*1024)],{type:'image/png'});Object.defineProperty(blob,'name',{value:'test.png'});const up=await a.T.upload(blob);assert.equal(files.get(up.id).offset,blob.size);
 const pic=a.T.record({kind:'media',title:'Photo',style:'inheritEvent',tags:['date'],date:event.date,targetId:event.id,driveFileId:up.id,mimeType:up.mimeType});await a.T.append([pic]);
 await a.T.append([a.T.record({kind:'comment',targetId:event.id,description:'Lovely day'})]);
 // Simulate a real pre-upgrade sheet with all 21 old columns and existing rows.
 for(const row of records)row.splice(21);
 const b=make('Bob');await b.login();assert.equal(b.T.getUser(),null);await b.T.authorizeArchiveFile('folder');await b.T.authorizeArchiveFile('sheet');await b.get('#finishAccess').onclick();
 assert.equal(b.T.getUser().name,'Bob');await b.T.blobUrl(up.id);assert.equal(b.mediaRequests(),1);
 const before=b.mediaRequests();await b.T.append([b.T.record({kind:'media',title:'Injected unrelated id',driveFileId:'foreign',mimeType:'image/jpeg'})]);
 await assert.rejects(()=>b.T.blobUrl('foreign'),/outside the configured/);assert.equal(b.mediaRequests(),before);
 records.pop();await b.T.readRows();assert.equal(records[0].length,23);assert.equal(records[0][21],'time');assert.equal(records[0][22],'placeId');assert.equal(b.T.getRows().length,3);
 // Test real form handlers with simulated DOM and two Google accounts.
 b.T.editEvent(event.id);assert.equal(b.get('#title').value,'Café date');assert.equal(b.T.attachments(event.id).length,1);
 b.get('#title').value='Evening cafe';b.get('#date').value='2026-12-11';b.get('#time').value='18:30';b.get('#placeSearch').value='Cafe in Bengaluru';await b.T.findPlaces();
 assert.equal(b.get('#placeResults').children.length,2);b.get('#placeResults').children[0].onclick();
 assert.equal(b.T.selected(),'mock-cafe');assert.equal(b.get('#location').value,'Cafe in Bengaluru');assert.equal(b.get('#lat').value,'');
 // Real synthetic JPEG input and real native canvas JPEG encoding, using a mock browser adapter.
 const width=3000,height=2000;const pixels=Buffer.alloc(width*height*3);let seed=3;
 for(let i=0;i<pixels.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;pixels[i]=seed>>>24}
 const input=await sharp(pixels,{raw:{width,height,channels:3}}).jpeg({quality:95}).toBuffer();
 const photo=new File([input],'new.jpg',{type:'image/jpeg'});assert(photo.size>250000);
 const smaller=await b.T.optimizePhoto(photo);assert(smaller.size<photo.size*.95);assert.equal(smaller.type,'image/jpeg');const dims=await sharp(Buffer.from(await smaller.arrayBuffer())).metadata();assert.equal(dims.width,2048);assert(dims.height<height);
 assert.equal(await b.T.optimizeForUpload(photo,'original',false),photo);
 const gif=new File([new Uint8Array(300000)],'animated.gif',{type:'image/gif'});assert.equal(await b.T.optimizePhoto(gif),gif);
 const invalid=new File([new Uint8Array(300000)],'bad.jpg',{type:'image/jpeg'});assert.equal(await b.T.optimizePhoto(invalid),invalid);
 const unsupportedVideo=new File([new Uint8Array(7000000)],'original.mp4',{type:'video/mp4'});assert.equal(await b.T.optimizeForUpload(unsupportedVideo,'saver',true),unsupportedVideo);
 const pngBuffer=await sharp(pixels,{raw:{width,height,channels:3}}).png().toBuffer();
 const png=new File([pngBuffer],'source.png',{type:'image/png'});assert(await b.T.staticPng(png));const webp=await b.T.optimizePhoto(png);assert(webp.size<png.size);assert.equal(webp.type,'image/webp');assert.equal(webp.name,'source.webp');
 const video=new Blob([new Uint8Array(25)],{type:'video/mp4'});Object.defineProperty(video,'name',{value:'new.mp4'});
 b.get('#file').files=[photo];b.get('#file').listeners.change();
 b.get('#file').files=[video];b.get('#file').listeners.change();assert.equal(b.T.pending().length,2);
 // Mock browser control state as it exists in event edit mode.
 await b.get('#memoryForm').listeners.submit({preventDefault(){}});
 // Wait for the asynchronous save and all chunk/append steps.
 for(let i=0;i<100;i++){if(b.T.attachments(event.id).length===3)break;await new Promise(r=>setTimeout(r,5))}
 await new Promise(r=>setTimeout(r,10));
 assert.equal(b.T.attachments(event.id).length,3,b.get('#formStatus').textContent);
 await a.T.refresh();
 const updated=a.T.getRows().find(r=>r.id===event.id);assert.equal(updated.title,'Evening cafe');assert.equal(updated.date,'2026-12-11');assert.equal(updated.time,'18:30');assert.equal(updated.placeId,'mock-cafe');assert.equal(updated.createdByName,'Alice');assert.equal(updated._editedBy,'Bob');
 assert.equal(a.T.attachments(event.id).length,3);const savedPhoto=a.T.attachments(event.id).find(x=>x.fileName==='new.jpg');assert(Number(savedPhoto.fileSize)<photo.size);assert.equal(files.get(savedPhoto.driveFileId).offset,Number(savedPhoto.fileSize));assert(a.T.attachments(event.id).every(r=>r.date===updated.date&&r.placeId===updated.placeId));assert.equal(a.T.getRows().filter(r=>r.kind==='event').length,1);assert.equal(a.T.getRows().filter(r=>r.kind==='comment').length,1);
 assert.equal(a.T.raw().filter(r=>r.kind==='event_edit').length,1);assert.equal(a.T.raw().find(r=>r.kind==='event_edit').createdByName,'Bob');
 assert.equal(a.T.raw().find(r=>r.kind==='event_edit').location,'Cafe in Bengaluru');assert.equal(a.T.raw().find(r=>r.kind==='event_edit').lat,'');
 await assert.rejects(()=>a.T.reviseEvent(event.id,event.id,{title:'stale'}),/Someone else updated/);
 const position=await a.T.placePosition('mock-cafe');assert.equal(position.lat,12.981);assert.equal(position.lng,77.601);
 const already=make('Returning',{preauthorized:true});await already.login();assert.equal(already.T.getUser().name,'Returning');
 await a.T.careForVito('pet');await b.T.careForVito('feed');await a.T.refresh();
 const care=a.T.raw().filter(r=>r.kind==='vito');assert.equal(care.length,2);assert.equal(care.find(r=>r.style==='pet').createdByName,'Alice');assert.equal(care.find(r=>r.style==='feed').createdByName,'Bob');
 b.T.lock();await assert.rejects(()=>b.T.careForVito('pet'),/Reconnect/);assert.equal(b.T.getRows().length,0);assert.equal(b.get('#archive').hidden,true);
 console.log('PASS: reject full Drive and missing scopes, explicit Picker authorization + wrong-file rejection, returning users skip Picker, shared previews and unrelated file blocking, endpoint restrictions, real JPEG/PNG downscale and encode using test canvas adapter, original-quality bypass, unsupported/compressed-file fallback, exact stored size, 21→23 column migration preserves entries, second account edits event through form, real place-search adapter (mocked), selection and place ID, two batch attachments including video, upload, author/edit attribution, attached media follows changed event, comment retained, refresh, stale edit rejection, map location lookup, shared Vito care attribution and sign-out.');
})().catch(err=>{console.error(err);process.exitCode=1});
