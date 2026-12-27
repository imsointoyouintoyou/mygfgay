(() => {
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const C = window.OURS_CONFIG;
const SCOPES = ['openid','https://www.googleapis.com/auth/userinfo.email','https://www.googleapis.com/auth/userinfo.profile','https://www.googleapis.com/auth/drive','https://www.googleapis.com/auth/spreadsheets'].join(' ');
const HEAD = ['id','kind','title','date','location','lat','lng','tags','description','driveFileId','mimeType','style','targetId','createdAt','createdBy','createdByName','createdById','fileName','fileSize','x','y'];
const SHEET = 'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(C.spreadsheetId);
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const range = s => encodeURIComponent("'" + C.sheetTab.replace(/'/g,"''") + "'!" + s);
const URLS = new Map(), LOADING = new Map();
let token='', tokenClient, expiresAt=0, expiryTimer, session=0, user=null, rows=[], active='timeline', busy=false, loading=false, openId='', map, pins=[], mapsPromise, observer, boardDragging=false;
const dateToday = () => {const d=new Date(); return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const newId = () => crypto.randomUUID();
const fmt = d => !d?'Undated':(/^\d{4}-\d{2}-\d{2}$/.test(d)?new Date(d+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):String(d));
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
function showArchive(on){$('#gate').hidden=on;$('#archive').hidden=!on;for(const id of ['nav','refreshBtn','account','logoutBtn','addBtn']) $('#'+id).hidden=!on}
function assertSession(s){if(!token||s!==session||Date.now()>=expiresAt)throw Error('Your Google authorization expired. Sign in again.')}
function clearMedia(){for(const url of URLS.values()) URL.revokeObjectURL(url);URLS.clear();LOADING.clear();observer?.disconnect()}
function lock(message='Sign in with your Google account to open the archive.'){
  session++;token='';user=null;rows=[];openId='';busy=false;loading=false;boardDragging=false;clearTimeout(expiryTimer);clearMedia();
  if($('#memoryDialog').open)$('#memoryDialog').close();if($('#detailDialog').open)$('#detailDialog').close();
  $('#memoryForm').reset();$('#detailContent').replaceChildren();$('#search').value='';for(const id of ['tagFilter','yearFilter','authorFilter','markerFilter'])$('#'+id).value='';
  for(const id of ['timeline','gallery','placeList','board'])$('#'+id).replaceChildren();
  for(const p of pins)p.setMap(null);pins=[];if(map){map.setCenter({lat:20.5937,lng:78.9629});map.setZoom(4)}
  $('#summary').textContent='';$('#accountName').textContent='';$('#initial').textContent='';$('#connectBtn').disabled=false;$('#saveMemory').disabled=false;
  showArchive(false);gateStatus(message);
}
async function request(url,options={},raw=false){
  const s=session;assertSession(s);
  const u=new URL(url);
  if(u.protocol!=='https:'||!['www.googleapis.com','sheets.googleapis.com','openidconnect.googleapis.com'].includes(u.hostname))throw Error('Unexpected API endpoint.');
  const response=await fetch(u.href,{...options,headers:{...options.headers,Authorization:'Bearer '+token},cache:'no-store'});
  if(s!==session)throw Error('Account switched or signed out.');
  if(response.status===401){lock('Google access expired. Please connect again.');throw Error('Google access expired.')}
  if(!response.ok){let message='';try{const a=await response.json();message=a.error?.message||''}catch{}throw Error('Google '+response.status+(message?': '+message:''))}
  if(raw)return response;
  if(response.status===204)return null;
  return response.json();
}
function initAuth(){
  if(tokenClient)return true;
  if(!window.google?.accounts?.oauth2){gateStatus('Google sign-in could not load. Check your connection, then try again.');return false}
  tokenClient=google.accounts.oauth2.initTokenClient({
    client_id:C.clientId,scope:SCOPES,
    callback:async result=>{
      if(result.error){$('#connectBtn').disabled=false;gateStatus('Google sign-in did not complete: '+result.error);return}
      if(!result.access_token){$('#connectBtn').disabled=false;gateStatus('No Google access token was returned.');return}
      if(!google.accounts.oauth2.hasGrantedAllScopes(result,...SCOPES.split(' '))){$('#connectBtn').disabled=false;gateStatus('Please approve the requested Drive, Sheets and identity permissions to use the archive.');return}
      session++;const s=session;token=result.access_token;expiresAt=Date.now()+Number(result.expires_in||3600)*1000-5000;
      clearTimeout(expiryTimer);expiryTimer=setTimeout(()=>{if(s===session)lock('Your Google session expired. Connect again to continue.')},Math.max(0,expiresAt-Date.now()));
      gateStatus('Checking account and shared archive access…');
      try{
        const info=await request('https://openidconnect.googleapis.com/v1/userinfo');
        if(!info.email||!info.sub||info.email_verified===false)throw Error('Google did not return a verified account identity.');
        const folder=await request(DRIVE+'/'+encodeURIComponent(C.folderId)+'?fields=id,name,mimeType,trashed,capabilities(canAddChildren)&supportsAllDrives=true');
        if(folder.trashed||folder.mimeType!=='application/vnd.google-apps.folder'||!folder.capabilities?.canAddChildren)throw Error('This account needs Editor access to the archive folder.');
        user={name:info.given_name||info.name||info.email,email:info.email,id:info.sub};
        await ensureSchema();await readRows();
        assertSession(s);
        $('#accountName').textContent=user.name;$('#account').title=user.email;$('#initial').textContent=user.name.slice(0,1).toUpperCase();
        showArchive(true);notice('');render();status('Synced · '+new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}));
      }catch(error){if(s===session)lock('Could not open the shared archive. '+error.message+' Check that this account is a test user and has Editor access to both Drive and Sheets.')}
      finally{$('#connectBtn').disabled=false}
    },
    error_callback:err=>{$('#connectBtn').disabled=false;gateStatus('Sign-in popup did not complete ('+err.type+'). Try again.')}
  });
  return true;
}
$('#connectBtn').addEventListener('click',()=>{
  if(!initAuth())return;
  $('#connectBtn').disabled=true;gateStatus('Waiting for Google sign-in…');
  try{tokenClient.requestAccessToken({prompt:'select_account'})}catch(err){$('#connectBtn').disabled=false;gateStatus(err.message)}
});
$('#logoutBtn').addEventListener('click',()=>{lock('Signed out. Connect with Google to open the archive again.')});
async function ensureSchema(){
  const url=SHEET+'/values/'+range('A1:U1');
  const response=await request(url+'?valueRenderOption=UNFORMATTED_VALUE');
  const header=response.values?.[0]||[];
  if(!header.length||header.every(v=>v==='')){
    const existing=await request(SHEET+'/values/'+range('A2:U')+'?valueRenderOption=UNFORMATTED_VALUE');
    if(existing.values?.some(r=>r.some(v=>v!=='')))throw Error('Records has data but no header. Use an empty Records tab or the documented schema.');
    await request(url+'?valueInputOption=RAW',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({values:[HEAD]})});
  }else if(HEAD.some((h,i)=>header[i]!==h)||header.length!==HEAD.length){
    throw Error('The Records header does not match this version. Do not overwrite existing data; check README.md.');
  }
}
function normalize(a){
  const r=Object.fromEntries(HEAD.map((h,i)=>[h,String(a[i]??'')]));
  try{const x=JSON.parse(r.tags||'[]');r.tags=Array.isArray(x)?x.map(String):[]}catch{r.tags=tagList(r.tags)}
  return r;
}
async function readRows(){
  const r=await request(SHEET+'/values/'+range('A2:U')+'?valueRenderOption=UNFORMATTED_VALUE');
  const parsed=(r.values||[]).map(normalize).filter(x=>x.id&&x.kind);
  rows=[...new Map(parsed.map(x=>[x.id,x])).values()];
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
function record(fields){return {id:newId(),kind:'',title:'',date:'',location:'',lat:'',lng:'',tags:[],description:'',driveFileId:'',mimeType:'',style:'',targetId:'',createdAt:new Date().toISOString(),createdBy:user.email,createdByName:user.name,createdById:user.id,fileName:'',fileSize:'',x:'',y:'',...fields}}
async function append(records){
  if(!records.length)return;
  const vals=records.map(r=>HEAD.map(h=>h==='tags'?JSON.stringify(r.tags||[]):r[h]??''));
  const s=session;
  try{
    await request(SHEET+'/values/'+range('A:U')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({values:vals})});
  }catch(error){
    // An interrupted response may still have committed. Check IDs before reporting failure.
    if(s!==session)throw error;
    try{await readRows();if(records.every(r=>rows.some(x=>x.id===r.id)))return}catch{}
    throw error;
  }
  assertSession(s);for(const r of records)if(!rows.some(x=>x.id===r.id))rows.push(r);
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
  const u=new URL(location);
  if(u.protocol!=='https:'||u.hostname!=='www.googleapis.com')throw Error('Unexpected upload session host.');
  const chunk=8*1024*1024;
  let offset=0;
  while(offset<file.size){
    assertSession(s);const end=Math.min(offset+chunk,file.size);
    const res=await fetch(u.href,{method:'PUT',headers:{Authorization:'Bearer '+token,'Content-Type':mime,'Content-Range':'bytes '+offset+'-'+(end-1)+'/'+file.size},body:file.slice(offset,end,mime),cache:'no-store'});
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
function selectOptions(id,options,defaultText){
  const el=$('#'+id),v=el.value;
  el.replaceChildren(new Option(defaultText,''));
  for(const [value,label] of options)el.add(new Option(label,value));
  if([...el.options].some(o=>o.value===v))el.value=v;
}
function updateFilters(){
  const all=rows.filter(r=>!['comment','layout','pin'].includes(r.kind));
  selectOptions('tagFilter',[...new Set(all.flatMap(r=>r.tags||[]))].sort().map(t=>[t,t]),'All tags');
  selectOptions('yearFilter',[...new Set(all.map(r=>r.date.slice(0,4)).filter(Boolean))].sort().reverse().map(y=>[y,y]),'All time');
  selectOptions('authorFilter',[...new Map(all.map(r=>[r.createdById||r.createdBy,author(r)]))].filter(([k])=>k),'Both of us');
  selectOptions('markerFilter',all.filter(r=>r.kind==='marker'&&r.date).sort((a,b)=>a.date.localeCompare(b.date)).flatMap(r=>[['after:'+r.id,'After '+r.title],['before:'+r.id,'Before '+r.title]]),'Any milestone');
}
function matches(r){
  const q=$('#search').value.trim().toLowerCase(), t=$('#tagFilter').value,y=$('#yearFilter').value,a=$('#authorFilter').value,m=$('#markerFilter').value;
  const hay=[r.title,r.description,r.location,author(r),...(r.tags||[])].join(' ').toLowerCase();
  const [direction,id]=m.split(':'),marker=rows.find(x=>x.id===id);
  if(marker&&(!r.date||(direction==='after'?r.date<marker.date:r.date>marker.date)))return false;
  return (!q||hay.includes(q))&&(!t||r.tags.includes(t))&&(!y||r.date.startsWith(y))&&(!a||(r.createdById||r.createdBy)===a);
}
const entries=()=>rows.filter(r=>!['comment','pin','layout'].includes(r.kind));
const attachments=id=>rows.filter(r=>r.kind==='media'&&r.targetId===id);
function preview(r,small=false){
  if(!r.driveFileId)return '<div class="preview text'+(small?' placeholder-small':'')+'">'+e((r.description||'Text memory').slice(0,small?45:280))+'</div>';
  if(!imageType(r.mimeType))return '<div class="preview video'+(small?' placeholder-small':'')+'" aria-label="Video"></div>';
  if(Number(r.fileSize)>30*1024*1024)return '<div class="preview'+(small?' placeholder-small':'')+'">Open photo</div>';
  return '<div class="preview'+(small?' placeholder-small':'')+'" data-preview="'+e(r.driveFileId)+'" aria-label="Photo preview">Loading photo…</div>';
}
async function blobUrl(id){
  if(URLS.has(id))return URLS.get(id);
  if(LOADING.has(id))return LOADING.get(id);
  const s=session;
  const p=(async()=>{const res=await request(DRIVE+'/'+encodeURIComponent(id)+'?alt=media&supportsAllDrives=true',{},true);const blob=await res.blob();assertSession(s);const url=URL.createObjectURL(blob);URLS.set(id,url);return url})();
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
    el.addEventListener('click',()=>detail(el.dataset.detail));
    if(el.tagName!=='BUTTON'){el.tabIndex=0;el.setAttribute('role','button');el.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();detail(el.dataset.detail)}})}
  });
}
function renderTimeline(){
  const list=entries().filter(r=>['event','media','marker'].includes(r.kind)&&(matches(r)||(r.kind==='event'&&attachments(r.id).some(matches)))).sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||a.createdAt.localeCompare(b.createdAt));
  let out='',last='';
  for(const r of list){
    const year=r.date?r.date.slice(0,4):'Undated';if(year!==last){out+='<div class="year-label">'+e(year)+'</div>';last=year}
    if(r.kind==='marker'){out+='<div class="marker '+(r.style==='solid'?'solid':'')+'" data-detail="'+e(r.id)+'">'+(r.style==='star'?'✳ ':'')+e(r.title)+' · '+e(fmt(r.date))+'</div>';continue}
    const att=r.kind==='event'?attachments(r.id).slice(0,3):[r].filter(x=>x.kind==='media');
    // Attached media appears in its parent card when the parent is shown; standalone or filtered media still appears on its own.
    if(r.kind==='media'&&r.targetId&&list.some(x=>x.id===r.targetId&&x.kind==='event'&&matches(x))&&r.date===rows.find(x=>x.id===r.targetId)?.date)continue;
    out+='<article class="memory-card" data-detail="'+e(r.id)+'"><div><div class="card-date">'+e(fmt(r.date))+(r.location?' · '+e(r.location):'')+'</div><h3 class="card-title">'+e(r.title)+'</h3><div class="card-desc">'+e(r.description.slice(0,240))+'</div><div class="tags">'+tags(r)+'</div>'+authorLine(r)+'</div>'+(att.length?'<div class="thumb-grid">'+att.map(x=>preview(x,true)).join('')+'</div>':'')+'</article>';
  }
  $('#timeline').innerHTML=out||'<div class="empty">No matching memories. Add something you want to keep.</div>';activateCards($('#timeline'));
}
function renderGallery(){
  const all=entries().filter(r=>r.kind==='media'&&matches(r)).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||b.createdAt.localeCompare(a.createdAt));
  $('#mediaCount').textContent='· '+all.length;
  $('#gallery').innerHTML=all.map(r=>'<article class="media-card" data-detail="'+e(r.id)+'">'+preview(r)+'<div class="media-caption"><strong>'+e(r.title)+'</strong><small>'+e(fmt(r.date))+(r.location?' · '+e(r.location):'')+'</small><div class="tags">'+tags(r)+'</div>'+authorLine(r)+'</div></article>').join('')||'<div class="empty">No matching photos, videos or text yet.</div>';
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
async function renderMap(){
  const list=entries().filter(r=>['event','media','place'].includes(r.kind)&&validCoord(r)&&matches(r));
  $('#placeList').innerHTML=list.map(r=>'<button class="place-item" data-detail="'+e(r.id)+'"><strong>'+e(r.location||r.title)+'</strong><small>'+e(r.title)+' · '+e(r.kind)+' · '+e(fmt(r.date))+'</small>'+authorLine(r)+'</button>').join('')||'<div class="empty">Add a location pin or a memory with coordinates.</div>';
  activateCards($('#placeList'));
  if(!C.mapsKey){$('#map').innerHTML='<div class="map-placeholder">Google Maps is ready to configure. Add your restricted Maps API key in config.js. Your saved places are available in the list.</div>';return}
  const s=session;
  try{
    await loadMaps();assertSession(s);if(active!=='map')return;
    if(!map){
      map=new google.maps.Map($('#map'),{center:{lat:20.5937,lng:78.9629},zoom:4,mapTypeControl:true,streetViewControl:true,fullscreenControl:true,gestureHandling:'cooperative'});
      map.addListener('click',ev=>{if(user&&!busy&&ev.latLng)openForm('place',{lat:ev.latLng.lat().toFixed(6),lng:ev.latLng.lng().toFixed(6)})});
    }
    pins.forEach(p=>p.setMap(null));pins=[];
    const bounds=new google.maps.LatLngBounds();
    for(const r of list){
      const position={lat:Number(r.lat),lng:Number(r.lng)};bounds.extend(position);
      const marker=new google.maps.Marker({position,map,title:r.title,label:{text:r.kind==='place'?'P':r.kind==='event'?'E':'M',color:'white',fontWeight:'bold'}});
      marker.addListener('click',()=>detail(r.id));pins.push(marker);
    }
    if(list.length===1){map.setCenter(bounds.getCenter());map.setZoom(14)}else if(list.length>1)map.fitBounds(bounds,50);
  }catch(error){if(s===session&&active==='map')$('#map').innerHTML='<div class="map-placeholder">'+e(error.message)+' The saved location list still works.</div>'}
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
function render(){
  if(!user)return;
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
  const fileCards=files.map(f=>'<div class="detail-file">'+(f.id!==r.id?'<button class="text-btn" data-detail="'+e(f.id)+'">'+e(f.title)+' ↗</button>':'')+(f.driveFileId?(imageType(f.mimeType)?preview(f):'<div class="preview video"></div>')+'<div class="row"><a class="quiet" href="'+fileLink(f.driveFileId)+'" target="_blank" rel="noopener noreferrer">Open original in Drive ↗</a>'+(!imageType(f.mimeType)&&Number(f.fileSize)<=150*1024*1024?'<button class="primary play" data-file="'+e(f.driveFileId)+'">▶ Load video</button>':'')+'</div>':'')+'</div>').join('');
  $('#detailContent').innerHTML='<div class="detail-body"><div class="detail-header"><div><div class="eyebrow">'+e(r.kind.toUpperCase())+' · '+e(fmt(r.date))+'</div><h2>'+e(r.title)+'</h2></div><button class="close" data-close="detailDialog" aria-label="Close">×</button></div>'+authorLine(r)+(r.description?'<p style="white-space:pre-wrap">'+e(r.description)+'</p>':'')+(r.location?'<p>'+e(r.location)+(validCoord(r)?' · '+e(r.lat)+', '+e(r.lng):'')+'</p>':'')+'<div class="tags">'+tags(r)+'</div>'+fileCards+'<div class="detail-actions">'+(r.kind==='event'?'<button class="text-btn" id="attachMedia">＋ Add media to event</button>':'')+(!['note','marker'].includes(r.kind)?'<button class="text-btn" id="pinBoard">＋ Pin to whiteboard</button>':'')+'</div><h3 style="font:19px var(--serif);margin-top:24px">Comments</h3><div id="comments"></div><form id="commentForm" class="comment-input"><textarea id="commentText" rows="2" placeholder="Leave a little note…" aria-label="Comment" maxlength="4000" required></textarea><button class="primary" id="postComment" type="submit">Post</button></form><p id="commentStatus" class="hint" role="status"></p></div>';
  if(!$('#detailDialog').open)$('#detailDialog').showModal();renderComments(id);activateCards($('#detailContent'));hydrate();
  $('#attachMedia')?.addEventListener('click',()=>{$('#detailDialog').close();openForm('media',{targetId:id,date:r.date,location:r.location,lat:r.lat,lng:r.lng,tags:r.tags})});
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
function openForm(kind='event',seed={}){
  if(!user||busy)return;
  $('#memoryForm').reset();$('#kind').value=kind;$('#date').value=kind==='media'?'':dateToday();
  const related=$('#related');related.replaceChildren(new Option('Standalone media',''));
  for(const r of entries().filter(x=>x.kind==='event'))related.add(new Option(r.title+' · '+fmt(r.date),r.id));
  for(const key of ['title','date','location','lat','lng'])if(seed[key]!==undefined)$('#'+key).value=seed[key];
  if(seed.targetId)related.value=seed.targetId;if(seed.tags)$('#tags').value=seed.tags.join(', ');
  formStatus('');$('#progress').hidden=true;$('#saveMemory').disabled=false;updateForm();$('#memoryDialog').showModal();
}
function updateForm(){
  const k=$('#kind').value;$('#modalTitle').textContent={event:'Add an event',media:'Add some media',place:'Add a place pin',note:'Add a whiteboard note',marker:'Add a timeline marker'}[k];
  $('#titleText').textContent=k==='media'?'Title (optional)':'Title';$('#title').required=k!=='media';
  $('#tagText').textContent=k==='media'?'Tags (required)':'Tags';$('#tags').required=k==='media';
  $('#date').required=['event','marker'].includes(k);
  $('#fileLabel').hidden=!['event','media'].includes(k);$('#file').disabled=$('#fileLabel').hidden;
  $('#markerStyleLabel').hidden=k!=='marker';$('#relatedLabel').hidden=k!=='media';
  $('#locationFields').hidden=['note','marker'].includes(k);
  $('#lat').required=k==='place';$('#lng').required=k==='place';
  for(const el of $$('#locationFields input'))el.disabled=$('#locationFields').hidden;
}
$('#kind').onchange=updateForm;
$('#memoryForm').addEventListener('submit',async ev=>{
  ev.preventDefault();if(busy||!user)return;
  const kind=$('#kind').value,title=$('#title').value.trim(),date=$('#date').value,tag=tagList($('#tags').value),description=$('#description').value.trim();
  const loc=$('#locationFields').hidden?'':$('#location').value.trim(),lat=$('#locationFields').hidden?'':$('#lat').value,lng=$('#locationFields').hidden?'':$('#lng').value;
  const files=['media','event'].includes(kind)?[...$('#file').files]:[];
  if(kind==='media'&&!tag.length){formStatus('Add at least one tag to categorise your media.');return}
  if(kind==='media'&&!files.length&&!description){formStatus('Choose a photo/video or add text.');return}
  if(kind!=='media'&&!title){formStatus('Add a title.');return}
  if((lat!==''||lng!=='')&&!validCoord({lat,lng})){formStatus('Enter valid latitude and longitude together.');return}
  if(kind==='place'&&!validCoord({lat,lng})){formStatus('Place pins need valid coordinates.');return}
  if(files.some(f=>!mediaType(f.type)||!f.size)){formStatus('Choose non-empty photos or videos (JPEG/PNG/MP4/MOV and supported formats).');return}
  const s=session;let saved=0,uploadedUnindexed=[];
  busy=true;$('#saveMemory').disabled=true;formStatus('Saving to the shared archive…');status('Saving…');
  const shared={date,location:loc,lat,lng,tags:tag,description};let eventId='',targetId=kind==='media'?$('#related').value:'';
  try{
    if(kind!=='media'||!files.length){
      const r=record({kind,title:title||'Text memory',...shared,style:kind==='marker'?$('#markerStyle').value:'',targetId});
      await append([r]);saved++;if(kind==='event')eventId=r.id;
    }
    for(let i=0;i<files.length;i++){
      assertSession(s);const file=files[i];formStatus('Uploading '+(i+1)+' of '+files.length+': '+file.name);progress(0);
      const info=await upload(file);uploadedUnindexed.push(info.id);
      const r=record({kind:'media',...shared,title:kind==='media'&&title&&files.length===1?title:file.name.replace(/\.[^.]+$/,''),description:kind==='event'?'':description,targetId:eventId||targetId,driveFileId:info.id,mimeType:info.mimeType||file.type,fileName:file.name,fileSize:file.size});
      // An attached file still has a category even when the event had none.
      if(!r.tags.length)r.tags=['event'];
      await append([r]);uploadedUnindexed=uploadedUnindexed.filter(id=>id!==info.id);saved++;
    }
    assertSession(s);$('#memoryDialog').close();notice('Saved '+saved+' '+(saved===1?'entry':'entries')+' to your shared archive.');status('Synced just now');switchView(kind==='place'?'map':kind==='note'?'board':kind==='media'?'media':'timeline');
  }catch(error){
    if(s===session){
      const extra=uploadedUnindexed.length?' Some files reached Drive but may not be indexed. Check the shared folder and Records sheet before retrying.':'';
      formStatus('Saved '+saved+' entries before the error. '+error.message+extra+' Close this form and check the archive before uploading the rest, to avoid duplicates.');
      status('Save incomplete');render();
    }
  }finally{if(s===session){busy=false;$('#saveMemory').disabled=false;$('#progress').hidden=true}}
});
function switchView(v){
  active=v;$$('.nav-btn').forEach(b=>{b.classList.toggle('active',b.dataset.view===v);b.setAttribute('aria-current',b.dataset.view===v?'page':'false')});
  $$('.view').forEach(el=>el.classList.toggle('active',el.id===v+'View'));render();
}
$$('.nav-btn').forEach(btn=>btn.onclick=()=>switchView(btn.dataset.view));
$('#addBtn').onclick=()=>openForm('event');$('#addMarker').onclick=()=>openForm('marker');$('#addPlace').onclick=()=>openForm('place');$('#addNote').onclick=()=>openForm('note');$('#addMedia').onclick=()=>openForm('media');
$('#search').oninput=render;for(const id of ['tagFilter','yearFilter','authorFilter','markerFilter'])$('#'+id).onchange=render;
$('#clearFilters').onclick=()=>{for(const id of ['search','tagFilter','yearFilter','authorFilter','markerFilter'])$('#'+id).value='';render()};
document.addEventListener('click',ev=>{const btn=ev.target.closest('[data-close]');if(btn){if(busy&&btn.dataset.close==='memoryDialog')return;$('#'+btn.dataset.close).close()}});
$('#memoryDialog').addEventListener('cancel',ev=>{if(busy)ev.preventDefault()});
showArchive(false);
})();
