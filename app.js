(() => {
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const C = window.OURS_CONFIG;
const security = window.OURS_SECURITY;
const SCOPES = security.scopes;
const space = window.OURS_SPACE;
const ORIGIN_DATE = '2026-09-03';
const ORIGIN_ID = '__ours_big_bang__';
const HEAD = ['id','kind','title','date','location','lat','lng','tags','description','driveFileId','mimeType','style','targetId','createdAt','createdBy','createdByName','createdById','fileName','fileSize','x','y','time','placeId'];
const SHEET = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(C.spreadsheetId);
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const range = s => encodeURIComponent("'" + C.sheetTab.replace(/'/g,"''") + "'!" + s);
const URLS = new Map(), LOADING = new Map();
let token='', tokenClient, expiresAt=0, expiryTimer, session=0, user=null, rows=[], rawRows=[], active='timeline', busy=false, loading=false, openId='', map, pins=[], mapsPromise, observer, boardDragging=false;
let pendingIdentity=null, accessState=null, setupBusy=false, reviewFiles=false;
let editingId='', editingRevision='', pendingFiles=[], chosenPlaceId='', placeSearchSeq=0, mapRenderSeq=0;
const placePositions=new Map(), placeRequests=new Map();
const dateToday = () => {const d=new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const newId = () => crypto.randomUUID();
const fmt = d => !d?'Undated':(/^\d{4}-\d{2}-\d{2}$/.test(d)?new Date(d+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):String(d));
const fmtTime = t => /^\d{2}:\d{2}$/.test(t||'')?new Date('2000-01-01T'+t+':00').toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}):'';
const fmtWhen = r => fmt(r.date)+(fmtTime(r.time)?' · '+fmtTime(r.time):'');
function formatBytes(value){
  const n=Number(value);if(!Number.isFinite(n)||n<=0)return '0 B';
  if(n>=1e9)return (n/1e9).toFixed(2)+' GB';
  if(n>=1e6)return (n/1e6).toFixed(1)+' MB';
  if(n>=1e3)return Math.round(n/1e3)+' KB';
  return Math.round(n)+' B';
}
const totalBytes=items=>items.reduce((sum,r)=>sum+Math.max(0,Number(r.fileSize)||0),0);
const timeSort = r => (r.date||'9999')+'T'+(r.time||'23:59');
const e = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tagList = v => [...new Set(String(v||'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean))];
const validCoord = r => r.lat!==''&&r.lng!==''&&Number.isFinite(Number(r.lat))&&Number.isFinite(Number(r.lng))&&Math.abs(Number(r.lat))<=90&&Math.abs(Number(r.lng))<=180;
const imageType = t => /^image\/(jpeg|png|gif|webp|avif|bmp|heic|heif|tiff|x-icon)$/i.test(t||'');
const mediaType = t => imageType(t)||/^video\/[a-z0-9.+-]+$/i.test(t||'');
const fileLink = id => 'https://drive.google.com/open?id='+encodeURIComponent(id);
const author = r => r.createdByName||r.createdBy||'Unknown contributor';
const authorLine = r => '<div class="author">Added by '+e(author(r))+(r.createdAt?' · '+e(fmt(r.createdAt.slice(0,10))):'')+'</div>';
const tags = r => (r.tags||[]).map(t=>'<span class="tag">'+e(t)+'</span>').join('');
function status(s){$('#syncState').textContent=s}
function notice(s){$('#notice').textContent=s;$('#notice').hidden=!s}
function gateStatus(s){$('#gateStatus').textContent=s}
function formStatus(s){$('#formStatus').textContent=s;$('#formStatus').hidden=!s}
function showArchive(on){$('#gate').hidden=on;$('#archive').hidden=!on;for(const id of ['nav','refreshBtn','account','logoutBtn','addBtn','syncState']) $('#'+id).hidden=!on;space?.setActive(on)}
function assertSession(s){if(!token||s!==session||Date.now()>=expiresAt)throw Error('Your Google authorization expired. Sign in again.')}
function clearMedia(){for(const url of URLS.values()) URL.revokeObjectURL(url);URLS.clear();LOADING.clear();observer?.disconnect()}
function lock(message='Sign in with your Google account to open the archive.'){
  session++;security.closePicker();token='';user=null;pendingIdentity=null;accessState=null;setupBusy=false;reviewFiles=false;$('#accessSetup').hidden=true;$('#reviewAccess').disabled=false;$('#cancelAccess').disabled=false;rows=[];rawRows=[];editingId='';editingRevision='';placeSearchSeq++;mapRenderSeq++;placePositions.clear();placeRequests.clear();clearPendingFiles();chosenPlaceId='';openId='';busy=false;loading=false;boardDragging=false;clearTimeout(expiryTimer);clearMedia();
  if($('#memoryDialog').open)$('#memoryDialog').close();if($('#detailDialog').open)$('#detailDialog').close();
  $('#memoryForm').reset();$('#detailContent').replaceChildren();$('#search').value='';for(const id of ['tagFilter','yearFilter','authorFilter','markerFilter'])$('#'+id).value='';
  for(const id of ['timeline','gallery','placeList','board'])$('#'+id).replaceChildren();
  for(const p of pins)p.setMap(null);pins=[];if(map){map.setCenter({lat:20.5937,lng:78.9629});map.setZoom(4)}
  $('#summary').textContent='';$('#daysTogether').textContent='—';$('#syncState').textContent='';$('#filterDrawer').open=false;$('#accountName').textContent='';$('#initial').textContent='';$('#connectBtn').disabled=false;$('#saveMemory').disabled=false;
  showArchive(false);gateStatus(message);
}
async function request(url,options={},raw=false){
  const s=session;assertSession(s);
  const u=security.apiURL(url,options.method,C);
  const response=await fetch(u.href,{...options,headers:{...options.headers,Authorization:'Bearer '+token},cache:'no-store',redirect:'error',credentials:'omit'});
  if(s!==session)throw Error('Account switched or signed out.');
  if(response.status===401){lock('Google access expired. Please connect again.');throw Error('Google access expired.')}
  if(!response.ok){let message='';try{const a=await response.json();message=a.error?.message||''}catch{}throw Error('Google '+response.status+(message?': '+message:''))}
  if(raw)return response;
  if(response.status===204)return null;
  return response.json();
}
async function archiveFile(id, fields) {
  return request(DRIVE+'/'+encodeURIComponent(id)+'?'+new URLSearchParams({fields,supportsAllDrives:'true'}));
}
async function checkArchiveAccess(){
  const s=session;
  const [folder,sheet]=await Promise.all([
    archiveFile(C.folderId,'id,name,mimeType,trashed,isAppAuthorized,capabilities(canAddChildren)'),
    archiveFile(C.spreadsheetId,'id,name,mimeType,trashed,isAppAuthorized,capabilities(canEdit)')
  ]);
  assertSession(s);
  if(folder.id!==C.folderId||folder.trashed||folder.mimeType!=='application/vnd.google-apps.folder'||!folder.capabilities?.canAddChildren)
    throw Error('This Google account needs Editor access to the configured Drive folder.');
  if(sheet.id!==C.spreadsheetId||sheet.trashed||sheet.mimeType!=='application/vnd.google-apps.spreadsheet'||!sheet.capabilities?.canEdit)
    throw Error('This Google account needs Editor access to the configured spreadsheet.');
  accessState={folder:folder.isAppAuthorized===true,sheet:sheet.isAppAuthorized===true};
  $('#folderAccessName').textContent=folder.name||'Archive folder';
  $('#sheetAccessName').textContent=sheet.name||'Archive spreadsheet';
  $('#folderAccessStatus').textContent=accessState.folder?'Authorized':'Authorize required';
  $('#sheetAccessStatus').textContent=accessState.sheet?'Authorized':'Authorize required';
  $('#finishAccess').disabled=!(accessState.folder&&accessState.sheet);
  return accessState;
}
async function openConnectedArchive(){
  const s=session;
  if(!pendingIdentity||!accessState?.folder||!accessState?.sheet)throw Error('Authorize both archive files first.');
  // File access is validated by Google. With drive.file, Sheets write methods
  // are limited to a spreadsheet explicitly authorized for this app.
  await ensureSchema();
  await readRows();
  assertSession(s);
  user=pendingIdentity;pendingIdentity=null;
  $('#accessSetup').hidden=true;
  $('#accountName').textContent=user.name;$('#account').title=user.email;$('#initial').textContent=user.name.slice(0,1).toUpperCase();
  showArchive(true);notice('');render();status('Synced · '+new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}));
}
function setupButtons(disabled){
  for(const id of ['authorizeFolder','authorizeSheet','connectBtn','reviewAccess'])$('#'+id).disabled=disabled;
  $('#finishAccess').disabled=disabled||!(accessState?.folder&&accessState?.sheet);
}
async function authorizeArchiveFile(kind){
  if(setupBusy||!pendingIdentity||!token)return;
  const s=session;setupBusy=true;setupButtons(true);
  try{
    const selected=await security.selectArchiveFile(C,token,kind,()=>s===session&&!!token&&Date.now()<expiresAt);
    assertSession(s);
    if(!selected){gateStatus('Selection cancelled. Authorize both archive files to continue.');return;}
    const access=await checkArchiveAccess();
    if(!access[kind])throw Error('Google has not confirmed file authorization yet. Try selecting the exact archive file again.');
    gateStatus(access.folder&&access.sheet?'Both files authorized. Open your archive.':'Authorize the remaining archive file.');
  }catch(error){if(s===session)gateStatus(error.message)}
  finally{if(s===session){setupBusy=false;setupButtons(false)}}
}
$('#authorizeFolder').onclick=()=>authorizeArchiveFile('folder');
$('#authorizeSheet').onclick=()=>authorizeArchiveFile('sheet');
$('#cancelAccess').onclick=()=>lock('Signed out. Connect with Google when ready.');
$('#finishAccess').onclick=async()=>{
  if(setupBusy||!pendingIdentity)return;
  const s=session;setupBusy=true;setupButtons(true);
  try{await checkArchiveAccess();await openConnectedArchive()}
  catch(error){if(s===session)gateStatus('Could not open the archive. '+error.message+' Reauthorize the folder and spreadsheet.')}
  finally{if(s===session){setupBusy=false;setupButtons(false)}}
};
function initAuth(){
  if(tokenClient)return true;
  if(!window.google?.accounts?.oauth2){gateStatus('Google sign-in could not load. Check your connection, then try again.');return false}
  tokenClient=google.accounts.oauth2.initTokenClient({
    client_id:C.clientId,scope:SCOPES,include_granted_scopes:false,
    callback:async result=>{
      if(result.error){setupButtons(false);gateStatus('Google sign-in did not complete: '+result.error);return}
      if(!result.access_token){setupButtons(false);gateStatus('No Google access token was returned.');return}
      try{security.validateTokenScopes(result)}catch(error){lock(error.message);return}
      session++;const s=session;token=result.access_token;
      const lifetime=Number(result.expires_in);
      if(!Number.isFinite(lifetime)||lifetime<=5){lock('Google returned an invalid session lifetime. Connect again.');return}
      expiresAt=Date.now()+Math.min(lifetime,3600)*1000-5000;
      clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>{if(s===session)lock('Your Google session expired. Connect again to continue.')},Math.max(0,expiresAt-Date.now()));
      gateStatus('Checking account and archive file access…');
      try{
        const info=await request('https://openidconnect.googleapis.com/v1/userinfo');
        if(!info.email||!info.sub||info.email_verified!==true)throw Error('Google did not return a verified account identity.');
        pendingIdentity={name:info.given_name||info.name||info.email,email:info.email,id:info.sub};
        const access=await checkArchiveAccess();
        assertSession(s);
        if(access.folder&&access.sheet&&!reviewFiles){
          try{await openConnectedArchive();return}
          catch(error){if(s!==session)return;gateStatus('Could not open the archive. '+error.message+' Review file access below.')}
        }else gateStatus('Authorize the archive folder and spreadsheet in Google Picker. This does not change their sharing settings.');
        $('#accessSetup').hidden=false;
      }catch(error){if(s===session)lock('Could not open the shared archive. '+error.message+' Check that this account is a test user and has Editor access to both Drive and Sheets.')}
      finally{if(s===session)setupButtons(false)}
    },
    error_callback:err=>{setupButtons(false);gateStatus('Sign-in popup did not complete ('+err.type+'). Try again.')}
  });
  return true;
}
function connect(review=false){
  if(!initAuth())return;
  if(token)lock();
  reviewFiles=review;
  setupButtons(true);gateStatus('Waiting for Google sign-in…');
  try{tokenClient.requestAccessToken({prompt:'select_account',include_granted_scopes:false})}catch(err){setupButtons(false);gateStatus(err.message)}
}
$('#connectBtn').addEventListener('click',()=>connect());
$('#reviewAccess').addEventListener('click',()=>connect(true));
$('#logoutBtn').addEventListener('click',()=>{lock('Signed out. Connect with Google to open the archive again.')});
window.addEventListener('pageshow',event=>{if(event.persisted)lock('For your privacy, reconnect after returning to this page.')});
async function ensureSchema(){
  const url=SHEET+'/values/'+range('A1:W1');
  const response=await request(url+'?valueRenderOption=UNFORMATTED_VALUE');
  const header=response.values?.[0]||[];
  if(!header.length||header.every(v=>v==='')){
    const existing=await request(SHEET+'/values/'+range('A2:W')+'?valueRenderOption=UNFORMATTED_VALUE');
    if(existing.values?.some(r=>r.some(v=>v!=='')))throw Error('Records has data but no header. Use an empty Records tab or the documented schema.');
    await request(url+'?valueInputOption=RAW',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({values:[HEAD]})});
  }else if(header.length>=21&&header.length<=HEAD.length&&header.every((h,i)=>HEAD[i]===h)){
    // Append only the new headers, keeping every existing row and column intact.
    if(header.length<HEAD.length){
      const first=String.fromCharCode(65+header.length);
      const missing=HEAD.slice(header.length);
      await request(SHEET+'/values/'+range(first+'1:W1')+'?valueInputOption=RAW',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({values:[missing]})});
    }
  }else{
    throw Error('The Records header does not match this version. Do not overwrite existing data; check README.md.');
  }
}
function normalize(a){
  const r=Object.fromEntries(HEAD.map((h,i)=>[h,String(a[i]??'')]));
  try{const x=JSON.parse(r.tags||'[]');r.tags=Array.isArray(x)?x.map(String):[]}catch{r.tags=tagList(r.tags)}
  return r;
}
async function readRows(){
  const r=await request(SHEET+'/values/'+range('A2:W')+'?valueRenderOption=UNFORMATTED_VALUE');
  const parsed=(r.values||[]).map(normalize).filter(x=>x.id&&x.kind);
  rawRows=[...new Map(parsed.map(x=>[x.id,x])).values()];projectRows();
}
// Revisions are appended as independent rows. Resolve them onto the original event,
// retain its author and ID, and keep comments and attachments linked to that ID.
const EVENT_FIELDS=['title','date','time','location','lat','lng','placeId','tags','description'];
function projectRows(){
  const originals=new Map(rawRows.filter(r=>r.kind==='event').map(r=>[r.id,r]));
  const revisions=new Map();
  for(const r of rawRows)if(r.kind==='event_edit'&&originals.has(r.targetId))revisions.set(r.targetId,r);
  const events=new Map();
  for(const [id,orig] of originals){
    const revision=revisions.get(id),effective={...orig,_revision:revision?.id||id};
    if(revision){
      for(const field of EVENT_FIELDS)effective[field]=revision[field];
      effective._editedBy=author(revision);effective._editedAt=revision.createdAt;
    }
    events.set(id,effective);
  }
  rows=rawRows.filter(r=>r.kind!=='event_edit').map(r=>{
    if(r.kind==='event')return events.get(r.id);
    if(r.kind==='media'&&events.has(r.targetId)){
      const orig=originals.get(r.targetId),parent=events.get(r.targetId);
      // Explicitly independent attachments retain their own date and location.
      // Legacy event attachments that matched the original inherit its updated metadata.
      const inherited=r.style==='inheritEvent'||(r.style!=='independentMedia'&&r.date===orig.date&&r.location===orig.location&&String(r.lat)===String(orig.lat)&&String(r.lng)===String(orig.lng));
      if(inherited)return {...r,date:parent.date,time:parent.time,location:parent.location,lat:parent.lat,lng:parent.lng,placeId:parent.placeId};
    }
    return r;
  });
}
function eventChanged(a,b){return EVENT_FIELDS.some(k=>JSON.stringify(a[k]??'')!==JSON.stringify(b[k]??''))}
async function reviseEvent(id,revisionId,fields){
  await readRows();
  const current=rows.find(x=>x.id===id&&x.kind==='event');
  if(!current)throw Error('This event no longer exists.');
  if(current._revision!==revisionId)throw Error('Someone else updated this event. Close the form and reopen it to see their changes.');
  if(!eventChanged(current,fields))return false;
  await append([record({kind:'event_edit',targetId:id,...fields})]);
  return true;
}
async function refresh(silent=false){
  if(!user||!token||busy||loading||boardDragging||document.hidden)return;
  loading=true;const s=session;
  try{if(!silent)status('Refreshing…');await readRows();assertSession(s);render();status('Synced · '+new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}));if(!silent)notice('')}
  catch(error){if(s===session){status('Sync failed');notice('Could not refresh the shared archive. '+error.message)}}
  finally{if(s===session)loading=false}
}
$('#refreshBtn').onclick=()=>refresh();
setInterval(()=>refresh(true),30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(true)});
window.addEventListener('focus',()=>refresh(true));
function record(fields){return {id:newId(),kind:'',title:'',date:'',location:'',lat:'',lng:'',tags:[],description:'',driveFileId:'',mimeType:'',style:'',targetId:'',createdAt:new Date().toISOString(),createdBy:user.email,createdByName:user.name,createdById:user.id,fileName:'',fileSize:'',x:'',y:'',time:'',placeId:'',...fields}}
async function append(records){
  if(!records.length)return;
  const vals=records.map(r=>HEAD.map(h=>h==='tags'?JSON.stringify(r.tags||[]):r[h]??''));
  const s=session;
  try{
    await request(SHEET+'/values/'+range('A:W')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({values:vals})});
  }catch(error){
    // An interrupted response may still have committed. Check IDs before reporting failure.
    if(s!==session)throw error;
    try{await readRows();if(records.every(r=>rawRows.some(x=>x.id===r.id)))return}catch{}
    throw error;
  }
  assertSession(s);for(const r of records)if(!rawRows.some(x=>x.id===r.id))rawRows.push(r);projectRows();
}
function progress(n){$('#progress').hidden=false;$('#progress').value=n}
async function upload(file){
  const s=session;
  const mime=file.type;
  if(!mediaType(mime))throw Error('Unsupported file type: '+(mime||'unknown')+'. Choose an image or video, e.g. JPEG, PNG, MP4 or MOV.');
  if(file.size===0)throw Error('Empty file: '+file.name);
  const metadata={name:file.name,parents:[C.folderId],mimeType:mime};
  // Resumable upload session prevents holding the entire video in a multipart body.
  const init=await request(UPLOAD+'?uploadType=resumable&supportsAllDrives=true&fields=id,name,mimeType,size',{method:'POST',headers:{'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':mime,'X-Upload-Content-Length':String(file.size)},body:JSON.stringify(metadata)},true);
  const location=init.headers.get('Location');
  if(!location)throw Error('Google did not expose the upload session URL.');
  const u=security.uploadURL(location);
  const chunk=8*1024*1024;
  let offset=0;
  while(offset<file.size){
    assertSession(s);const end=Math.min(offset+chunk,file.size);
    const res=await fetch(u.href,{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':mime,'Content-Range':'bytes '+offset+'-'+(end-1)+'/'+file.size},body:file.slice(offset,end,mime),cache:'no-store',redirect:'error',credentials:'omit'});
    assertSession(s);
    if(res.status===308){
      const acknowledged=res.headers.get('Range');
      const next=acknowledged?Number(acknowledged.split('-').pop())+1:0;
      if(!Number.isFinite(next)||next<=offset||next>file.size)throw Error('Google did not acknowledge the uploaded chunk.');
      offset=next;progress(offset/file.size*100);continue;
    }
    if(res.status===401){lock('Google access expired during the upload. Sign in again and check Drive for the file.');throw Error('Google authorization expired.')}
    if(!res.ok)throw Error('Drive upload failed ('+res.status+'). Check available Drive storage and folder access.');
    const result=await res.json();if(!result.id)throw Error('Google did not return the uploaded file ID.');
    progress(100);return result;
  }
  throw Error('Drive did not confirm upload completion.');
}
// All optimization runs locally in the browser. The original File is not modified.
// Skip animations, formats we cannot safely decode, and any output that is not smaller.
async function staticPng(file){
  const data=new Uint8Array(await file.slice(0,Math.min(file.size,1024*1024)).arrayBuffer());
  if(data.length<8||data[0]!==137||data[1]!==80||data[2]!==78||data[3]!==71)return false;
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);
  for(let off=8;off+8<=data.length;){
    const size=view.getUint32(off,false),type=String.fromCharCode(...data.slice(off+4,off+8));
    if(type==='acTL')return false;
    if(type==='IDAT')return true; // acTL, if present, must precede IDAT.
    const next=off+12+size;if(next<=off||next>data.length)return false;off=next;
  }
  return false;
}
function renamedFile(blob,original,ext){
  let name=original.name.replace(/\.[^.]+$/,'')||'memory';
  return new File([blob],name+'.'+ext,{type:blob.type,lastModified:original.lastModified||Date.now()});
}
async function optimizePhoto(file){
  if(file.size<250000||!['image/jpeg','image/png'].includes(file.type))return file;
  let decoded,objectUrl='',canvas;
  try{
    if(file.type==='image/png'&&!await staticPng(file))return file;
    if(typeof createImageBitmap==='function'){
      try{decoded=await createImageBitmap(file,{imageOrientation:'from-image'})}catch{}
    }
    if(!decoded){
      objectUrl=URL.createObjectURL(file);const img=new Image();img.src=objectUrl;await img.decode();decoded=img;
    }
    const w=decoded.width||decoded.naturalWidth,h=decoded.height||decoded.naturalHeight;
    if(!w||!h)return file;
    const scale=Math.min(1,2048/Math.max(w,h)),width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
    canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const context=canvas.getContext('2d',{alpha:file.type==='image/png'});if(!context)return file;
    context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high';context.drawImage(decoded,0,0,width,height);
    const type=file.type==='image/png'?'image/webp':'image/jpeg';
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,type,file.type==='image/png'?.90:.84));
    if(!blob||blob.type!==type||blob.size<=0||blob.size>=file.size*.95)return file;
    return renamedFile(blob,file,type==='image/webp'?'webp':'jpg');
  }catch{return file}
  finally{decoded?.close?.();if(objectUrl)URL.revokeObjectURL(objectUrl);if(canvas){canvas.width=1;canvas.height=1}}
}
function waitMedia(element,event,ready,timeout=12000){
  if(ready())return Promise.resolve();
  return new Promise((resolve,reject)=>{
    let timer;const clean=()=>{clearTimeout(timer);element.removeEventListener(event,ok);element.removeEventListener('error',fail)};
    const ok=()=>{clean();resolve()},fail=()=>{clean();reject(Error('Media decoding failed.'))};
    element.addEventListener(event,ok,{once:true});element.addEventListener('error',fail,{once:true});timer=setTimeout(fail,timeout);
  });
}
function releaseVideo(video,url){
  if(video){try{video.pause();video.removeAttribute('src');video.load()}catch{}}
  if(url)URL.revokeObjectURL(url);
}
async function optimizeVideo(file,onProgress,alive){
  // This opt-in path only runs for short, relatively large files in supporting browsers.
  // Capture and verify an audio track; if audio cannot be checked, preserve the original.
  if(file.size<6000000||typeof MediaRecorder==='undefined'||typeof document.createElement!=='function')return file;
  let source,sourceUrl='',resultVideo,resultUrl='',capture,verifyCapture,recorder;
  try{
    source=document.createElement('video');
    const getStream=source.captureStream||source.mozCaptureStream;if(typeof getStream!=='function')return file;
    const mime=['video/mp4;codecs="avc1.42001f,mp4a.40.2"','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus'].find(t=>MediaRecorder.isTypeSupported(t));
    if(!mime)return file;
    source.preload='auto';source.muted=true;source.playsInline=true;sourceUrl=URL.createObjectURL(file);source.src=sourceUrl;
    await waitMedia(source,'loadeddata',()=>source.readyState>=2);
    const duration=source.duration;
    if(!Number.isFinite(duration)||duration<1||duration>60||!source.videoWidth||file.size*8/duration<2400000||!alive())return file;
    capture=getStream.call(source);
    if(!capture.getVideoTracks().length||!capture.getAudioTracks().length)return file;
    recorder=new MediaRecorder(capture,{mimeType:mime,videoBitsPerSecond:1600000,audioBitsPerSecond:128000});
    const chunks=[];
    const encoded=await new Promise((resolve,reject)=>{
      let done=false,timer,watch;
      const clean=()=>{clearTimeout(timer);clearInterval(watch);source.removeEventListener('ended',ended);source.removeEventListener('error',failed);source.removeEventListener('timeupdate',progressUpdate)};
      const finish=(error,blob)=>{if(done)return;done=true;clean();if(error){try{if(recorder.state!=='inactive')recorder.stop()}catch{}reject(error)}else resolve(blob)};
      const failed=()=>finish(Error('Video compression could not complete.'));
      const ended=()=>{try{if(recorder.state!=='inactive')recorder.stop()}catch{failed()}};
      const progressUpdate=()=>{if(!alive())return failed();onProgress(Math.min(99,source.currentTime/duration*100))};
      recorder.ondataavailable=ev=>{if(ev.data?.size)chunks.push(ev.data)};
      recorder.onerror=failed;
      recorder.onstop=()=>{const type=(recorder.mimeType||mime).split(';')[0];finish(null,new Blob(chunks,{type}))};
      source.addEventListener('ended',ended,{once:true});source.addEventListener('error',failed,{once:true});source.addEventListener('timeupdate',progressUpdate);
      timer=setTimeout(failed,(duration+20)*1000);watch=setInterval(()=>{if(!alive()||document.hidden)failed()},1000);
      try{recorder.start(1000);source.play().catch(failed)}catch{failed()}
    });
    if(!alive()||!source.ended||!encoded.size||encoded.size>=file.size*.90||!['video/mp4','video/webm'].includes(encoded.type))return file;
    // Validate browser decoding, clip duration, video dimensions and an audio track.
    resultVideo=document.createElement('video');resultVideo.preload='auto';resultVideo.muted=true;resultVideo.playsInline=true;
    resultUrl=URL.createObjectURL(encoded);resultVideo.src=resultUrl;
    await waitMedia(resultVideo,'loadeddata',()=>resultVideo.readyState>=2);
    if(!Number.isFinite(resultVideo.duration)||Math.abs(resultVideo.duration-duration)>Math.max(.75,duration*.05)||!resultVideo.videoWidth)return file;
    const checkStream=resultVideo.captureStream||resultVideo.mozCaptureStream;
    if(typeof checkStream!=='function')return file;
    verifyCapture=checkStream.call(resultVideo);
    if(!verifyCapture.getAudioTracks().length||!verifyCapture.getVideoTracks().length)return file;
    return renamedFile(encoded,file,encoded.type==='video/mp4'?'mp4':'webm');
  }catch{return file}
  finally{
    try{if(recorder&&recorder.state!=='inactive')recorder.stop()}catch{}
    for(const stream of [capture,verifyCapture])try{stream?.getTracks().forEach(t=>t.stop())}catch{}
    releaseVideo(source,sourceUrl);releaseVideo(resultVideo,resultUrl);
  }
}
async function optimizeForUpload(file,mode,videoEnabled,onProgress=()=>{},alive=()=>true){
  if(mode!=='saver'||!alive())return file;
  if(imageType(file.type))return optimizePhoto(file);
  if(videoEnabled&&file.type.startsWith('video/'))return optimizeVideo(file,onProgress,alive);
  return file;
}
function selectOptions(id,options,defaultText){
  const el=$('#'+id),v=el.value;
  el.replaceChildren(new Option(defaultText,''));
  for(const [value,label] of options)el.add(new Option(label,value));
  if([...el.options].some(o=>o.value===v))el.value=v;
}
function updateFilters(){
  const all=entries();
  selectOptions('tagFilter',[...new Set(all.flatMap(r=>r.tags||[]))].sort().map(t=>[t,t]),'All tags');
  selectOptions('yearFilter',[...new Set(all.map(r=>r.date.slice(0,4)).filter(Boolean))].sort().reverse().map(y=>[y,y]),'All time');
  selectOptions('authorFilter',[...new Map(all.map(r=>[r.createdById||r.createdBy,author(r)]))].filter(([k])=>k),'Both of us');
  selectOptions('markerFilter',[{id:ORIGIN_ID,title:'Big Bang',date:ORIGIN_DATE},...all.filter(r=>r.kind==='marker'&&r.date)].sort((a,b)=>a.date.localeCompare(b.date)).flatMap(r=>[['after:'+r.id,'After '+r.title],['before:'+r.id,'Before '+r.title]]),'Any milestone');
}
function matches(r){
  const q=$('#search').value.trim().toLowerCase(), t=$('#tagFilter').value,y=$('#yearFilter').value,a=$('#authorFilter').value,m=$('#markerFilter').value;
  const hay=[r.title,r.description,r.location,author(r),...(r.tags||[])].join(' ').toLowerCase();
  const [direction,id]=m.split(':'),marker=id===ORIGIN_ID?{date:ORIGIN_DATE}:rows.find(x=>x.id===id);
  if(marker&&(!r.date||(direction==='after'?r.date<marker.date:r.date>marker.date)))return false;
  return (!q||hay.includes(q))&&(!t||r.tags.includes(t))&&(!y||r.date.startsWith(y))&&(!a||(r.createdById||r.createdBy)===a);
}
const entries=()=>rows.filter(r=>!['comment','pin','layout','vito'].includes(r.kind));
const attachments=id=>rows.filter(r=>r.kind==='media'&&r.targetId===id);
function preview(r,small=false){
  if(!r.driveFileId)return '<div class="preview text'+(small?' placeholder-small':'')+'">'+e((r.description||'Text memory').slice(0,small?45:280))+'</div>';
  if(!imageType(r.mimeType))return '<div class="preview video'+(small?' placeholder-small':'')+'" aria-label="Video"></div>';
  if(Number(r.fileSize)>30*1024*1024)return '<div class="preview'+(small?' placeholder-small':'')+'">Open photo</div>';
  return '<div class="preview'+(small?' placeholder-small':'')+'" data-preview="'+e(r.driveFileId)+'" aria-label="Photo preview">Loading photo…</div>';
}
async function verifyArchiveMedia(id){
  const s=session;
  if(!rows.some(r=>r.kind==='media'&&r.driveFileId===id))throw Error('File is not indexed in the shared archive.');
  const file=await archiveFile(id,'id,mimeType,trashed,parents');
  if(file.id!==id||file.trashed||!mediaType(file.mimeType))throw Error('File is not a supported archive photo or video.');
  // Allow folders below the configured archive folder, but never download a
  // different private file if its ID was inserted into the Sheet.
  const queue=(file.parents||[]).map(id=>({id,depth:0}));
  const seen=new Set();
  while(queue.length&&seen.size<24){
    assertSession(s);
    const item=queue.shift();
    if(item.id===C.folderId)return file;
    if(seen.has(item.id)||item.depth>=12)continue;
    seen.add(item.id);
    const parent=await archiveFile(item.id,'id,mimeType,trashed,parents');
    if(parent.id!==item.id||parent.trashed||parent.mimeType!=='application/vnd.google-apps.folder')continue;
    for(const id of parent.parents||[])queue.push({id,depth:item.depth+1});
  }
  throw Error('File is outside the configured archive folder.');
}
async function blobUrl(id){
  if(URLS.has(id))return URLS.get(id);
  if(LOADING.has(id))return LOADING.get(id);
  const s=session;
  const p=(async()=>{await verifyArchiveMedia(id);assertSession(s);const res=await request(DRIVE+'/'+encodeURIComponent(id)+'?alt=media&supportsAllDrives=true',{},true);const blob=await res.blob();assertSession(s);const url=URL.createObjectURL(blob);URLS.set(id,url);return url})();
  LOADING.set(id,p);
  try{return await p}finally{if(LOADING.get(id)===p)LOADING.delete(id)}
}
function hydrate(){
  observer?.disconnect();
  const els=$$('[data-preview]');
  async function load(el){
    const id=el.dataset.preview;if(!id)return;delete el.dataset.preview;
    try{const url=await blobUrl(id);if(!el.isConnected||!user)return;const img=document.createElement('img');img.alt='Memory photo';img.src=url;img.onerror=()=>{el.textContent='Preview unavailable · open in Drive'};el.replaceChildren(img)}
    catch{if(el.isConnected)el.textContent='Preview unavailable · open in Drive'}
  }
  if('IntersectionObserver'in window){observer=new IntersectionObserver(items=>{for(const item of items)if(item.isIntersecting){observer.unobserve(item.target);load(item.target)}},{rootMargin:'250px'});els.forEach(el=>observer.observe(el))}
  else els.forEach(load);
}
function activateCards(root){
  root.querySelectorAll('[data-detail]').forEach(el=>{
    el.addEventListener('click',ev=>{if(!ev.target.closest('[data-edit]'))detail(el.dataset.detail)});
    if(el.tagName!=='BUTTON'){el.tabIndex=0;el.setAttribute('role','button');el.addEventListener('keydown',ev=>{if(ev.target===el&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();detail(el.dataset.detail)}})}
  });
}
function renderTimeline(){
  const list=entries().filter(r=>['event','media','marker'].includes(r.kind)&&(matches(r)||(r.kind==='event'&&attachments(r.id).some(matches)))).sort((a,b)=>timeSort(a).localeCompare(timeSort(b))||a.createdAt.localeCompare(b.createdAt));
  const origin={id:ORIGIN_ID,kind:'origin',date:ORIGIN_DATE,time:'00:00',createdAt:''};
  const items=[...list,origin].sort((a,b)=>timeSort(a).localeCompare(timeSort(b))||(a.kind==='origin'?-1:b.kind==='origin'?1:a.createdAt.localeCompare(b.createdAt)));
  const rail=$('#timeline'),previous=Number(rail.scrollLeft)||0;
  let out='',visible=0;
  for(const r of items){
    const date=e(fmtWhen(r));
    if(r.kind==='origin'){
      out+='<div class="timeline-slot origin-slot"><div class="slot-date">'+date+'</div><div class="slot-node"></div><button class="origin-card" type="button" id="originCard" aria-label="Big Bang, 3 September 2026"><span class="mini-bang">✦</span><strong>The Big Bang</strong><small>Our beginning</small></button></div>';
      continue;
    }
    if(r.kind==='marker'){
      visible++;
      out+='<div class="timeline-slot marker-slot"><div class="slot-date">'+date+'</div><div class="slot-node"></div><div class="marker '+(r.style==='solid'?'solid':'')+'" data-detail="'+e(r.id)+'"><span class="marker-icon">'+(r.style==='star'?'✳':'✧')+'</span><span class="marker-title">'+e(r.title)+'</span>'+authorLine(r)+'</div></div>';
      continue;
    }
    // Attached media appears in its parent when that event is visible; independent
    // filtered or differently dated media still has a card of its own.
    if(r.kind==='media'&&r.targetId&&list.some(x=>x.id===r.targetId&&x.kind==='event'&&matches(x))&&r.date===rows.find(x=>x.id===r.targetId)?.date)continue;
    visible++;
    const att=r.kind==='event'?attachments(r.id):r.kind==='media'?[r]:[];
    const media=att.find(x=>x.driveFileId)||att[0];
    const cover=media&&media.driveFileId?'<div class="thumb-grid">'+preview(media,true)+(att.length>1?'<span class="extra-media">+'+(att.length-1)+'</span>':'')+'</div>':'<div class="event-symbol" aria-hidden="true">'+(r.kind==='event'?'✧':'⋆')+'</div>';
    const title=r.title||'Untitled memory';
    out+='<div class="timeline-slot"><div class="slot-date">'+date+'</div><div class="slot-node"></div><article class="memory-card" data-detail="'+e(r.id)+'">'+cover+'<div class="card-body"><h3 class="card-title">'+e(title)+'</h3>'+(r.location?'<div class="card-location">⌖ '+e(r.location)+'</div>':'')+(r.description?'<div class="card-desc">'+e(r.description.slice(0,160))+'</div>':'')+(r.tags.length?'<div class="tags">'+tags(r)+'</div>':'')+'<div class="card-bottom">'+authorLine(r)+(r.kind==='event'?'<button type="button" class="event-edit-btn" data-edit="'+e(r.id)+'">Edit</button>':'')+'</div></div></article></div>';
  }
  if(!visible)out+='<div class="timeline-empty">No matching memories yet. Add a little moment to your universe.</div>';
  rail.innerHTML=out;rail.scrollLeft=previous;activateCards(rail);
  $('#originCard')?.addEventListener('click',()=>{space?.burst();$('#originBurst')?.scrollIntoView({block:'nearest',behavior:'smooth'})});
  $$('#timeline [data-edit]').forEach(b=>b.addEventListener('click',ev=>{ev.stopPropagation();editEvent(b.dataset.edit)}));
}
function renderGallery(){
  const all=entries().filter(r=>r.kind==='media'&&matches(r)).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.time||'').localeCompare(a.time||'')||b.createdAt.localeCompare(a.createdAt));
  $('#mediaCount').textContent='· '+all.length+' items · '+formatBytes(totalBytes(all))+' stored';
  $('#gallery').innerHTML=all.map(r=>'<article class="media-card" data-detail="'+e(r.id)+'">'+preview(r)+'<div class="media-caption"><strong>'+e(r.title)+'</strong><small>'+e(fmtWhen(r))+(r.location?' · '+e(r.location):'')+'</small><div class="tags">'+tags(r)+'</div>'+authorLine(r)+'</div></article>').join('')||'<div class="empty">No matching photos, videos or text yet.</div>';
  activateCards($('#gallery'));
}
async function loadMaps(){
  if(!C.mapsKey)return false;
  if(window.google?.maps?.Map)return true;
  if(mapsPromise)return mapsPromise;
  mapsPromise=new Promise((resolve,reject)=>{
    const callback='oursMapsReady';
    window[callback]=()=>{delete window[callback];resolve(true)};
    window.gm_authFailure=()=>{if($('#map'))$('#map').innerHTML='<div class="map-placeholder">Google Maps authorization failed. Check your API key, website restriction, API enablement and billing or demo-key eligibility.</div>';reject(Error('Google Maps authorization failed.'))};
    const script=document.createElement('script');script.async=true;
    script.src='https://maps.googleapis.com/maps/api/js?'+new URLSearchParams({key:C.mapsKey,loading:'async',callback,v:'quarterly'});
    script.onerror=()=>reject(Error('Google Maps could not load.'));
    document.head.append(script);
    setTimeout(()=>reject(Error('Google Maps did not respond.')),20000);
  });
  return mapsPromise;
}
async function placePosition(id){
  if(placePositions.has(id))return placePositions.get(id);
  if(placeRequests.has(id))return placeRequests.get(id);
  const s=session;
  const promise=(async()=>{
    const {Place}=await google.maps.importLibrary('places');
    const place=new Place({id});
    await place.fetchFields({fields:['location']});
    assertSession(s);
    if(!place.location)throw Error('Google Maps returned no coordinates for this place.');
    const position={lat:place.location.lat(),lng:place.location.lng()};
    placePositions.set(id,position);return position;
  })();
  placeRequests.set(id,promise);
  try{return await promise}finally{if(placeRequests.get(id)===promise)placeRequests.delete(id)}
}
async function renderMap(){
  const seq=++mapRenderSeq;
  // Attached photos inheriting an event's location do not need overlapping pins.
  const list=entries().filter(r=>['event','media','place'].includes(r.kind)&&(validCoord(r)||r.placeId)&&matches(r));
  const pinsList=list.filter(r=>!(r.kind==='media'&&r.targetId&&list.some(parent=>parent.kind==='event'&&parent.id===r.targetId&&((r.placeId&&r.placeId===parent.placeId)||(!r.placeId&&validCoord(r)&&String(r.lat)===String(parent.lat)&&String(r.lng)===String(parent.lng))))));
  $('#placeList').innerHTML=pinsList.map(r=>'<button class="place-item" data-detail="'+e(r.id)+'"><strong>'+e(r.location||r.title)+'</strong><small>'+e(r.title)+' · '+e(r.kind)+' · '+e(fmtWhen(r))+'</small>'+authorLine(r)+'</button>').join('')||'<div class="empty">Add a location pin or a memory with a saved place.</div>';
  activateCards($('#placeList'));
  if(!C.mapsKey){$('#map').innerHTML='<div class="map-placeholder">Google Maps is ready to configure. Add your restricted Maps API key in config.js. Your saved places are available in the list.</div>';return}
  const s=session;
  try{
    await loadMaps();assertSession(s);if(active!=='map'||seq!==mapRenderSeq)return;
    if(!map){
      map=new google.maps.Map($('#map'),{center:{lat:20.5937,lng:78.9629},zoom:4,colorScheme:'DARK',mapTypeControl:true,streetViewControl:false,fullscreenControl:true,gestureHandling:'cooperative'});
      map.addListener('click',ev=>{if(user&&!busy&&ev.latLng)openForm('place',{lat:ev.latLng.lat().toFixed(6),lng:ev.latLng.lng().toFixed(6)})});
    }
    const results=await Promise.allSettled(pinsList.map(async r=>({r,position:r.placeId?await placePosition(r.placeId):{lat:Number(r.lat),lng:Number(r.lng)}})));
    assertSession(s);if(active!=='map'||seq!==mapRenderSeq)return;
    pins.forEach(p=>p.setMap(null));pins=[];
    const bounds=new google.maps.LatLngBounds();let failed=0;
    for(const result of results){
      if(result.status!=='fulfilled'){failed++;continue}
      const {r,position}=result.value;bounds.extend(position);
      const marker=new google.maps.Marker({position,map,title:r.title,label:{text:r.kind==='place'?'P':r.kind==='event'?'E':'M',color:'white',fontWeight:'bold'}});
      marker.addListener('click',()=>detail(r.id));pins.push(marker);
    }
    if(pins.length===1){map.setCenter(bounds.getCenter());map.setZoom(14)}else if(pins.length>1)map.fitBounds(bounds,50);
    if(failed)$('#placeList').insertAdjacentHTML('beforeend','<p class="hint">Some saved places could not be resolved by Google Maps. Their entries still work.</p>');
  }catch(error){if(s===session&&active==='map'&&seq===mapRenderSeq)$('#map').innerHTML='<div class="map-placeholder">'+e(error.message)+' The saved location list still works.</div>'}
}
function latestLayout(id){return rows.filter(r=>r.kind==='layout'&&r.targetId===id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]}
function renderBoard(){
  if(boardDragging)return;
  const list=entries().filter(r=>r.kind==='note'&&matches(r));
  const pinned=rows.filter(r=>r.kind==='pin').map(p=>entries().find(r=>r.id===p.targetId)).filter(Boolean).filter(matches);
  const items=[...new Map([...list,...pinned].map(r=>[r.id,r])).values()];
  let size=600;
  $('#board').innerHTML=items.map((r,i)=>{
    const layout=latestLayout(r.id),x=layout&&Number.isFinite(+layout.x)?Math.min(490,Math.max(0,+layout.x)):15+(i%3)*212,y=layout&&Number.isFinite(+layout.y)?Math.min(10000,Math.max(0,+layout.y)):15+Math.floor(i/3)*260;
    size=Math.max(size,y+270);
    return '<article class="note" data-board="'+e(r.id)+'" style="left:'+x+'px;top:'+y+'px"><button type="button" class="drag-handle" aria-label="Drag to move this note">⠿</button><h3 data-detail="'+e(r.id)+'">'+e(r.title)+'</h3>'+(r.kind==='media'?preview(r):'<p>'+e(r.description.slice(0,380))+'</p>')+authorLine(r)+'</article>';
  }).join('')||'<div class="empty">A blank page. Add a note or pin a memory from its detail view.</div>';
  $('#board').style.minHeight=size+'px';activateCards($('#board'));
  $$('#board .drag-handle').forEach(handle=>handle.addEventListener('pointerdown',ev=>{
    if(busy||!user)return;ev.preventDefault();const note=handle.closest('.note'),startX=ev.clientX,startY=ev.clientY,left=note.offsetLeft,top=note.offsetTop;boardDragging=true;handle.setPointerCapture(ev.pointerId);
    const move=a=>{note.style.left=Math.min($('#board').clientWidth-note.offsetWidth,Math.max(0,left+a.clientX-startX))+'px';note.style.top=Math.min($('#board').clientHeight-60,Math.max(0,top+a.clientY-startY))+'px'};
    const end=async a=>{handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',end);handle.removeEventListener('pointercancel',cancel);boardDragging=false;
      if(a.type==='pointercancel'){renderBoard();return}
      busy=true;try{await append([record({kind:'layout',targetId:note.dataset.board,x:note.offsetLeft,y:note.offsetTop})]);status('Board synced')}catch(error){notice('Could not save board position: '+error.message)}finally{busy=false;renderBoard();hydrate()}
    };const cancel=end;handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',end);handle.addEventListener('pointercancel',cancel);
  }));
}
function updateVito(){
  const actions=rawRows.filter(r=>r.kind==='vito');
  space?.updateCare({pets:actions.filter(r=>r.style==='pet').length,feeds:actions.filter(r=>r.style==='feed').length});
}
async function careForVito(action){
  if(!user||!token)throw Error('Reconnect to care for Vito.');
  if(busy||!['pet','feed'].includes(action))throw Error('One little moment…');
  const s=session;busy=true;
  try{await append([record({kind:'vito',title:'Vito',style:action,date:dateToday()})]);assertSession(s);updateVito();status('Synced just now')}
  finally{if(s===session)busy=false}
}
space?.onCare(careForVito);
function render(){
  if(!user)return;
  const elapsed=Math.max(0,Math.round((Date.parse(dateToday()+'T00:00:00Z')-Date.parse(ORIGIN_DATE+'T00:00:00Z'))/86400000));
  $('#daysTogether').textContent=String(elapsed);
  updateVito();
  updateFilters();const all=entries(), events=all.filter(r=>r.kind==='event').length, media=all.filter(r=>r.kind==='media').length, places=all.filter(r=>r.kind==='place').length;
  $('#summary').textContent=events+' '+(events===1?'event':'events')+' · '+media+' '+(media===1?'memory':'media memories')+' · '+places+' saved '+(places===1?'place':'places');
  renderTimeline();renderGallery();renderBoard();if(active==='map')renderMap();hydrate();
  if($('#detailDialog').open&&openId)renderComments(openId);
}
function renderComments(id){
  const el=$('#comments');if(!el)return;
  const cs=rows.filter(r=>r.kind==='comment'&&r.targetId===id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
  el.innerHTML=cs.map(r=>'<div class="comment">'+e(r.description||r.title)+'<br><small>'+e(author(r))+' · '+e(fmt(r.createdAt.slice(0,10)))+'</small></div>').join('')||'<p class="hint">No comments yet.</p>';
}
function detail(id){
  const r=rows.find(x=>x.id===id);if(!r||!user)return;
  openId=id;
  const files=r.kind==='event'?attachments(id):r.kind==='media'?[r]:[];
  const fileCards=files.map(f=>'<div class="detail-file">'+(f.id!==r.id?'<button class="text-btn" data-detail="'+e(f.id)+'">'+e(f.title)+' ↗</button>':'')+(f.driveFileId?(imageType(f.mimeType)?preview(f):'<div class="preview video"></div>')+'<div class="row"><a class="quiet" href="'+fileLink(f.driveFileId)+'" target="_blank" rel="noopener noreferrer">Open file in Drive ↗</a>'+(!imageType(f.mimeType)&&Number(f.fileSize)<=150*1024*1024?'<button class="primary play" data-file="'+e(f.driveFileId)+'">▶ Load video</button>':'')+'</div>':'')+'</div>').join('');
  $('#detailContent').innerHTML='<div class="detail-body"><div class="detail-header"><div><div class="eyebrow">'+e(r.kind.toUpperCase())+' · '+e(fmtWhen(r))+'</div><h2>'+e(r.title)+'</h2></div><button class="close" data-close="detailDialog" aria-label="Close">×</button></div>'+authorLine(r)+(r._editedBy?'<div class="edit-note">Edited by '+e(r._editedBy)+' · '+e(fmt(r._editedAt.slice(0,10)))+'</div>':'')+(r.description?'<p style="white-space:pre-wrap">'+e(r.description)+'</p>':'')+(r.location||r.placeId?'<p>'+e(r.location||'Saved place')+(r.placeId?' · <a href="https://www.google.com/maps/search/?api=1&amp;query='+encodeURIComponent(r.location||'place')+'&amp;query_place_id='+encodeURIComponent(r.placeId)+'" target="_blank" rel="noopener noreferrer">Google Maps ↗</a>':validCoord(r)?' · '+e(r.lat)+', '+e(r.lng):'')+'</p>':'')+'<div class="tags">'+tags(r)+'</div><div class="detail-actions">'+(r.kind==='event'?'<button class="primary" id="editEvent">Edit event / add media</button>':'')+(!['note','marker'].includes(r.kind)?'<button class="text-btn" id="pinBoard">＋ Pin to whiteboard</button>':'')+'</div>'+fileCards+'<h3 style="font:19px var(--serif);margin-top:24px">Comments</h3><div id="comments"></div><form id="commentForm" class="comment-input"><textarea id="commentText" rows="2" placeholder="Leave a little note…" aria-label="Comment" maxlength="4000" required></textarea><button class="primary" id="postComment" type="submit">Post</button></form><p id="commentStatus" class="hint" role="status"></p></div>';
  if(!$('#detailDialog').open)$('#detailDialog').showModal();renderComments(id);activateCards($('#detailContent'));hydrate();
  $('#editEvent')?.addEventListener('click',()=>editEvent(id));
  $('#pinBoard')?.addEventListener('click',async()=>{
    if(rows.some(x=>x.kind==='pin'&&x.targetId===id)){ $('#commentStatus').textContent='Already pinned to your whiteboard.';return }
    if(busy)return;busy=true;try{await append([record({kind:'pin',targetId:id})]);render();$('#commentStatus').textContent='Pinned to your shared whiteboard.'}catch(error){$('#commentStatus').textContent=error.message}finally{busy=false}
  });
  $('#commentForm').addEventListener('submit',async ev=>{
    ev.preventDefault();const value=$('#commentText').value.trim();if(!value||busy)return;
    busy=true;$('#postComment').disabled=true;try{await append([record({kind:'comment',description:value,targetId:id,date:dateToday()})]);$('#commentText').value='';$('#commentStatus').textContent='Comment saved.';renderComments(id)}catch(error){if($('#commentStatus'))$('#commentStatus').textContent='Could not post: '+error.message}finally{busy=false;if($('#postComment'))$('#postComment').disabled=false}
  });
  $$('.play').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;btn.textContent='Loading…';try{const url=await blobUrl(btn.dataset.file);if(!btn.isConnected)return;const video=document.createElement('video');video.controls=true;video.playsInline=true;video.className='detail-media';video.src=url;btn.closest('.detail-file').prepend(video);btn.remove()}catch(error){if(btn.isConnected){btn.disabled=false;btn.textContent='Try video again';$('#commentStatus').textContent=error.message}}});
}
$('#detailDialog').addEventListener('close',()=>{openId='';$('#detailContent').replaceChildren()});
// Event editor: temporary selected files and Google Places results are never persisted
// locally. Only user-defined place labels and Google Place IDs go into the Sheet.
function clearPendingFiles(){
  for(const item of pendingFiles)if(item.url)URL.revokeObjectURL(item.url);
  pendingFiles=[];
}
function updateAttachmentGrid(){
  const existing=editingId?attachments(editingId):[];
  const old=$('#existingAttachments'),fresh=$('#pendingAttachments');
  old.hidden=!existing.length;old.innerHTML=existing.map(r=>'<div class="attachment-item">'+preview(r,true)+(r.driveFileId?'<a class="attachment-caption" href="'+fileLink(r.driveFileId)+'" target="_blank" rel="noopener noreferrer" title="'+e(r.fileName||r.title)+'">'+e(r.fileName||r.title)+'</a>':'<span class="attachment-caption">'+e(r.title)+'</span>')+(Number(r.fileSize)>0?'<span class="attachment-size">'+e(formatBytes(r.fileSize))+'</span>':'')+'</div>').join('');
  fresh.hidden=!pendingFiles.length;fresh.innerHTML=pendingFiles.map((item,i)=>'<div class="attachment-item">'+(item.url?'<img class="pending-thumb" src="'+e(item.url)+'" alt="Selected photo">':'<div class="pending-thumb">'+(imageType(item.file.type)?'Photo':'▶ Video')+'</div>')+'<button class="remove-file" type="button" data-remove-file="'+i+'" aria-label="Remove '+e(item.file.name)+'">×</button><span class="attachment-caption" title="'+e(item.file.name)+'">'+e(item.file.name)+'</span><span class="attachment-size">'+e(formatBytes(item.file.size))+'</span></div>').join('');
  $('#attachmentCount').textContent=[existing.length?existing.length+' saved':'',pendingFiles.length?pendingFiles.length+' new · '+formatBytes(pendingFiles.reduce((sum,item)=>sum+item.file.size,0)):''].filter(Boolean).join(' · ');
  $$('[data-remove-file]').forEach(btn=>btn.onclick=()=>{if(busy)return;const [item]=pendingFiles.splice(Number(btn.dataset.removeFile),1);if(item?.url)URL.revokeObjectURL(item.url);updateAttachmentGrid()});
  hydrate();
}
$('#file').addEventListener('change',()=>{
  if(busy){$('#file').value='';return}
  const invalid=[];
  for(const f of $('#file').files){
    if(!mediaType(f.type)||!f.size){invalid.push(f.name);continue}
    if(pendingFiles.some(x=>x.file.name===f.name&&x.file.size===f.size&&x.file.lastModified===f.lastModified))continue;
    pendingFiles.push({file:f,url:imageType(f.type)&&f.size<30*1024*1024?URL.createObjectURL(f):''});
  }
  $('#file').value='';
  formStatus(invalid.length?'Unsupported or empty files skipped: '+invalid.join(', '):'');updateAttachmentGrid();
});
function updateCompressionUI(){
  const saver=$('#compressionMode').value==='saver';
  $('#videoCompressLabel').hidden=!saver;$('#videoCompress').disabled=!saver;
  $('#compressionHint').textContent=!saver?'Upload exact original files, preserving their full quality and metadata.':$('#videoCompress').checked?'Supported photos are resized. Compatible videos up to 60 seconds may be re-encoded; keep this tab open while processing. Unsupported files retain original quality.':'Supported JPEG/PNG photos are reduced to a maximum 2048-pixel edge before upload when smaller. Videos and other formats retain original quality. Photo metadata may be removed.';
}
$('#compressionMode').onchange=updateCompressionUI;$('#videoCompress').onchange=updateCompressionUI;
function resetPlace(){
  placeSearchSeq++;chosenPlaceId='';$('#chosenPlace').hidden=true;$('#placeResults').hidden=true;$('#placeResults').replaceChildren();$('#placeStatus').textContent='';$('#searchPlace').disabled=false;$('#chosenPlaceName').textContent='';$('#chosenPlaceAddress').textContent='';
}
function choosePlace(place,query){
  chosenPlaceId=place.id;$('#chosenPlaceName').textContent=place.displayName||'Selected Google Maps place';$('#chosenPlaceAddress').textContent=(place.formattedAddress?place.formattedAddress+' · ':'')+'Google Maps';$('#chosenPlace').hidden=false;
  // The archive label is user-entered search text, not a copy of Google's business data.
  $('#location').value=query.slice(0,200);
  $('#lat').value='';$('#lng').value='';$('#manualCoordinates').open=false;
  $('#placeResults').hidden=true;$('#placeResults').replaceChildren();$('#placeStatus').textContent='Place selected. You can personalise its label.';
  if(place.location)placePositions.set(place.id,{lat:place.location.lat(),lng:place.location.lng()});
}
async function findPlaces(){
  if(busy||!user||!$('#memoryDialog').open)return;
  const query=$('#placeSearch').value.trim();if(!query){$('#placeStatus').textContent='Enter a place or address to search.';return}
  if(!C.mapsKey){$('#placeStatus').textContent='Google Maps is not configured. You can enter a label and coordinates instead.';return}
  const seq=++placeSearchSeq,s=session;
  $('#searchPlace').disabled=true;$('#placeResults').hidden=true;$('#placeResults').replaceChildren();$('#placeStatus').textContent='Searching Google Maps…';
  try{
    await loadMaps();assertSession(s);
    const {Place}=await google.maps.importLibrary('places');
    const {places}=await Place.searchByText({textQuery:query,fields:['id','displayName','formattedAddress','location'],maxResultCount:6});
    assertSession(s);if(seq!==placeSearchSeq||!$('#memoryDialog').open)return;
    if(!places?.length){$('#placeStatus').textContent='No matching places. Try adding a city or neighbourhood.';return}
    $('#placeStatus').textContent='Choose a result to link it to this memory.';
    $('#placeResults').replaceChildren();
    for(const place of places){
      if(!place.id)continue;
      const b=document.createElement('button');b.type='button';b.className='place-result';
      const title=document.createElement('strong');title.textContent=place.displayName||'Place';
      const address=document.createElement('small');address.textContent=place.formattedAddress||'';
      b.append(title,address);b.onclick=()=>{if(!busy&&seq===placeSearchSeq)choosePlace(place,query)};$('#placeResults').append(b);
    }
    const attr=document.createElement('div');attr.className='maps-attribution';attr.textContent='Google Maps';$('#placeResults').append(attr);$('#placeResults').hidden=false;
  }catch(error){if(s===session&&seq===placeSearchSeq)$('#placeStatus').textContent='Place search unavailable. Check that Places API (New) is enabled for your Maps key, or use a custom pin. '+(error.message||'')}
  finally{if(s===session&&seq===placeSearchSeq)$('#searchPlace').disabled=false}
}
$('#searchPlace').onclick=findPlaces;
$('#placeSearch').addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();findPlaces()}});
$('#clearPlace').onclick=()=>{if(busy)return;resetPlace()};
for(const id of ['lat','lng'])$('#'+id).addEventListener('input',()=>{if(chosenPlaceId){resetPlace();$('#placeStatus').textContent='Using your custom coordinates instead.'}});
function editEvent(id){
  const r=rows.find(x=>x.id===id&&x.kind==='event');if(!r||busy)return;
  if($('#detailDialog').open)$('#detailDialog').close();
  openForm('event',{...r,editId:id,editRevision:r._revision||id});
}
function openForm(kind='event',seed={}){
  if(!user||busy)return;
  clearPendingFiles();resetPlace();$('#memoryForm').reset();$('#compressionMode').value='saver';$('#videoCompress').checked=false;updateCompressionUI();
  editingId=seed.editId||'';editingRevision=seed.editRevision||'';
  $('#kind').value=kind;$('#date').value=kind==='media'?'':dateToday();
  const related=$('#related');related.replaceChildren(new Option('Standalone media',''));
  for(const r of entries().filter(x=>x.kind==='event'))related.add(new Option(r.title+' · '+fmtWhen(r),r.id));
  for(const key of ['title','date','time','location','lat','lng','description'])if(seed[key]!==undefined)$('#'+key).value=seed[key];
  if(seed.targetId)related.value=seed.targetId;if(seed.tags)$('#tags').value=seed.tags.join(', ');
  if(seed.placeId){chosenPlaceId=seed.placeId;$('#chosenPlaceName').textContent=seed.location||'Saved Google Maps place';$('#chosenPlaceAddress').textContent='Linked Google Maps place';$('#chosenPlace').hidden=false}
  $('#manualCoordinates').open=!chosenPlaceId&&validCoord({lat:$('#lat').value,lng:$('#lng').value});
  formStatus('');$('#progress').hidden=true;$('#saveMemory').disabled=false;updateForm();$('#memoryDialog').showModal();updateAttachmentGrid();
}
function updateForm(){
  const k=$('#kind').value;
  $('#modalTitle').textContent=editingId?'Edit event':{event:'Add an event',media:'Add some media',place:'Add a place pin',note:'Add a whiteboard note',marker:'Add a timeline marker'}[k];
  $('#kindLabel').hidden=!!editingId;$('#kind').disabled=!!editingId;$('#saveMemory').textContent=editingId?'Save changes':'Save to archive ↗';
  $('#titleText').textContent=k==='media'?'Title (optional)':'Title';$('#title').required=k!=='media';
  $('#tagText').textContent=k==='media'?'Tags (required)':'Tags';$('#tags').required=k==='media';
  $('#date').required=['event','marker'].includes(k);$('#timeLabel').hidden=!['event','media'].includes(k);$('#time').disabled=$('#timeLabel').hidden;
  $('#fileLabel').hidden=!['event','media'].includes(k);$('#file').disabled=$('#fileLabel').hidden;
  $('#markerStyleLabel').hidden=k!=='marker';$('#relatedLabel').hidden=k!=='media';
  $('#locationFields').hidden=['note','marker'].includes(k);
  for(const el of $$('#locationFields input'))el.disabled=$('#locationFields').hidden;
  // Custom coordinates are optional if a Google place is selected. Validate together on save.
  $('#lat').required=false;$('#lng').required=false;
}
$('#kind').onchange=()=>{updateForm();updateAttachmentGrid()};
$('#memoryDialog').addEventListener('close',()=>{clearPendingFiles();resetPlace();editingId='';editingRevision='';$('#existingAttachments').replaceChildren();$('#pendingAttachments').replaceChildren()});
$('#memoryForm').addEventListener('submit',async ev=>{
  ev.preventDefault();if(busy||!user)return;
  const kind=editingId?'event':$('#kind').value,title=$('#title').value.trim(),date=$('#date').value,time=$('#time').disabled?'':$('#time').value,tag=tagList($('#tags').value),description=$('#description').value.trim();
  const loc=$('#locationFields').hidden?'':$('#location').value.trim(),placeId=$('#locationFields').hidden?'':chosenPlaceId,lat=$('#locationFields').hidden||placeId?'':$('#lat').value,lng=$('#locationFields').hidden||placeId?'':$('#lng').value;
  const files=['media','event'].includes(kind)?pendingFiles.map(x=>x.file):[];
  if(kind==='media'&&!tag.length){formStatus('Add at least one tag to categorise your media.');return}
  if(kind==='media'&&!files.length&&!description){formStatus('Choose a photo/video or add text.');return}
  if(kind!=='media'&&!title){formStatus('Add a title.');return}
  if(['event','marker'].includes(kind)&&!date){formStatus('Choose a date.');return}
  if((lat!==''||lng!=='')&&!validCoord({lat,lng})){formStatus('Enter valid latitude and longitude together.');return}
  if(kind==='place'&&!placeId&&!validCoord({lat,lng})){formStatus('Search and select a Google Maps place or enter custom coordinates.');return}
  if(files.some(f=>!mediaType(f.type)||!f.size)){formStatus('Choose non-empty photos or videos (JPEG/PNG/MP4/MOV and supported formats).');return}
  const s=session;let saved=0,uploadedUnindexed=[],eventId=editingId,changed=false,savedBytes=0,optimizedCount=0,originalCount=0;
  const quality=$('#compressionMode').value,compressVideo=$('#videoCompress').checked&&!$('#videoCompress').disabled;
  busy=true;$('#saveMemory').disabled=true;formStatus('Saving to the shared archive…');status('Saving…');
  const shared={date,time,location:loc,lat,lng,placeId,tags:tag,description};const targetId=kind==='media'?$('#related').value:'';
  try{
    if(editingId){
      changed=await reviseEvent(editingId,editingRevision,{title,...shared});
      if(changed)saved++;
      editingRevision=rows.find(x=>x.id===editingId)?._revision||editingRevision;
    }else if(kind!=='media'||!files.length){
      const r=record({kind,title:title||'Text memory',...shared,style:kind==='marker'?$('#markerStyle').value:kind==='media'?'independentMedia':'',targetId});
      await append([r]);saved++;
      if(kind==='event'){
        eventId=r.id;
        // If a later attachment fails, resume against the existing event rather than creating a duplicate.
        editingId=r.id;editingRevision=r.id;updateForm();
      }
    }
    for(let i=0;i<files.length;i++){
      assertSession(s);const file=files[i];
      formStatus('Preparing '+(i+1)+' of '+files.length+': '+file.name);progress(0);
      const optimized=await optimizeForUpload(file,quality,compressVideo,n=>{if(s===session)progress(n)},()=>s===session&&!!token&&Date.now()<expiresAt);
      assertSession(s);
      const difference=file.size-optimized.size;
      formStatus('Uploading '+(i+1)+' of '+files.length+': '+optimized.name+' · '+formatBytes(optimized.size)+(difference>0?' ('+formatBytes(difference)+' smaller)':' · original'));progress(0);
      const info=await upload(optimized);uploadedUnindexed.push(info.id);
      const r=record({kind:'media',...shared,title:kind==='media'&&title&&files.length===1?title:file.name.replace(/\.[^.]+$/,''),description:kind==='event'?'':description,targetId:eventId||targetId,style:kind==='event'?'inheritEvent':'independentMedia',driveFileId:info.id,mimeType:info.mimeType||optimized.type,fileName:optimized.name,fileSize:String(optimized.size)});
      if(!r.tags.length)r.tags=['event'];
      await append([r]);uploadedUnindexed=uploadedUnindexed.filter(id=>id!==info.id);saved++;if(difference>0){savedBytes+=difference;optimizedCount++}else originalCount++;
      const idx=pendingFiles.findIndex(x=>x.file===file);if(idx>=0){const [item]=pendingFiles.splice(idx,1);if(item.url)URL.revokeObjectURL(item.url)}
      updateAttachmentGrid();
    }
    assertSession(s);$('#memoryDialog').close();
    const savedNotice=eventId?(saved?'Event saved'+(files.length?' · '+files.length+' new attachment'+(files.length===1?'':'s'):'')+'.':'No changes needed.'):'Saved '+saved+' '+(saved===1?'entry':'entries')+' to your shared archive.';
    const storageNotice=files.length?' '+(optimizedCount?formatBytes(savedBytes)+' saved across '+optimizedCount+' optimized file'+(optimizedCount===1?'':'s')+'. ':'')+(originalCount?originalCount+' file'+(originalCount===1?' kept':'s kept')+' at original size.':''):'';
    notice(savedNotice+storageNotice.trimEnd());
    status('Synced just now');switchView(kind==='place'?'map':kind==='note'?'board':kind==='media'?'media':'timeline');
    if(eventId)detail(eventId);
  }catch(error){
    if(s===session){
      const extra=uploadedUnindexed.length?' Some files reached Drive but may not be indexed. Check the shared folder and Records sheet before retrying.':'';
      formStatus((saved?'Saved '+saved+' entries before the error. ':'')+error.message+extra+' Successfully saved attachments are retained. Review the archive before retrying.');
      status('Save incomplete');render();updateAttachmentGrid();
    }
  }finally{if(s===session){busy=false;$('#saveMemory').disabled=false;$('#progress').hidden=true}}
});
function switchView(v){
  active=v;$('#filterDrawer').open=false;$$('.nav-btn').forEach(b=>{b.classList.toggle('active',b.dataset.view===v);b.setAttribute('aria-current',b.dataset.view===v?'page':'false')});
  $$('.view').forEach(el=>el.classList.toggle('active',el.id===v+'View'));render();
}
$$('.nav-btn').forEach(btn=>btn.onclick=()=>switchView(btn.dataset.view));
$('#addBtn').onclick=()=>openForm('event');$('#addMarker').onclick=()=>openForm('marker');$('#addPlace').onclick=()=>openForm('place');$('#addNote').onclick=()=>openForm('note');$('#addMedia').onclick=()=>openForm('media');
$('#search').oninput=render;for(const id of ['tagFilter','yearFilter','authorFilter','markerFilter'])$('#'+id).onchange=render;
$('#timelinePrev').onclick=()=>$('#timeline').scrollBy({left:-Math.max(210,$('#timeline').clientWidth*.72),behavior:'smooth'});
$('#timelineNext').onclick=()=>$('#timeline').scrollBy({left:Math.max(210,$('#timeline').clientWidth*.72),behavior:'smooth'});
$('#clearFilters').onclick=()=>{for(const id of ['search','tagFilter','yearFilter','authorFilter','markerFilter'])$('#'+id).value='';render()};
document.addEventListener('click',ev=>{const btn=ev.target.closest('[data-close]');if(btn){if(busy&&btn.dataset.close==='memoryDialog')return;$('#'+btn.dataset.close).close()}});
$('#memoryDialog').addEventListener('cancel',ev=>{if(busy)ev.preventDefault()});
showArchive(false);
})();
