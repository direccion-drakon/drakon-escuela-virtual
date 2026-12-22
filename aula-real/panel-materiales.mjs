import {createMaterialesBackend} from './aula-materiales.mjs?v=20261211-instructor';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function mountMateriales(host,supabase,context){
 const api=createMaterialesBackend(supabase),staff=context.rol==='instructor'||context.direccion_general;let live=true,busy=false,module=1,sessionFilter='all',rows=[],cursor=null,generation=0,objectUrl=null,requestId=crypto.randomUUID(),eventId=crypto.randomUUID(),fingerprint='',changeRequest=null;
 const pendingKey='drakon-aula-carga-pendiente';
 function restorePending(fp) {
  try {
   const pending=JSON.parse(sessionStorage.getItem(pendingKey));
   if(pending?.fingerprint===fp) return pending;
  } catch {}
  return null;
 }
 function savePending(value) {
  try {
   if(value) sessionStorage.setItem(pendingKey,JSON.stringify(value));
   else sessionStorage.removeItem(pendingKey);
  } catch {}
 }
 host.innerHTML='<h2>Anexos de las sesiones</h2><p data-status role="status"></p><label>Módulo<select data-module>'+Array.from({length:8},(_,i)=>'<option value="'+(i+1)+'">Módulo '+(i+1)+'</option>').join('')+'</select></label><label>Ver anexos de<select data-session-filter></select></label><button type="button" data-refresh>Actualizar anexos</button>'+(staff?'<form data-add><h3>Agregar material</h3><label>Lección<select name="session"><option value="">Todo el módulo</option></select></label><label>Título<input name="title" minlength="3" maxlength="150" required></label><label>Descripción<textarea name="description" maxlength="1500"></textarea></label><label>Material<select name="format"><option value="archivo">Archivo</option><option value="enlace">Enlace de video o recurso</option></select></label><label data-file>Archivo<input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp,video/mp4,video/webm,audio/mpeg,audio/mp4"></label><label data-url hidden>Enlace HTTPS<input name="url" type="url" maxlength="2000"></label><p>El aula muestra automáticamente la presentación, el logo y el cierre DRAKON en los videos nuevos. Sube el original sin editar. Los enlaces externos conservan su reproductor. Videos MP4 y WebM de hasta 512 MiB con carga reanudable. Si se interrumpe, vuelve a enviar el mismo archivo con los mismos datos. Otros archivos de hasta 25 MiB. El material se guarda como borrador para revisión de DG.</p><button type="submit">Agregar este material</button></form>':'')+'<section data-list></section><button type="button" data-more hidden>Ver materiales anteriores</button><section data-view hidden></section>';
 const q=s=>host.querySelector(s),say=t=>q('[data-status]').textContent=t;
 function lock(v){busy=v;host.querySelectorAll('input,select,textarea,button').forEach(x=>{if(!x.closest("[data-pdf-aula]"))x.disabled=v})}
 let closePdf=null;
 function clearView(){closePdf?.();closePdf=null;q('[data-view]').querySelector('video')?.pause();if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null}q('[data-view]').replaceChildren();q('[data-view]').hidden=true}
 function sessions(){
  const options=Array.from({length:8},(_,i)=>{
   const n=(module-1)*8+i+1;
   return '<option value="'+n+'">S'+String(n).padStart(2,'0')+'</option>';
  }).join('');
  q('[data-session-filter]').innerHTML='<option value="all">Todas las sesiones</option><option value="general">Anexos generales del módulo</option>'+options;
  if(staff)q('[name=session]').innerHTML='<option value="">Todo el módulo</option>'+options;
 }
 function category(m){
  if(m.mime?.startsWith('video/'))return 1;
  if(m.mime==='application/pdf')return 2;
  if(m.formato==='enlace'){
   try{
    const url=new URL(m.enlace);
    if(['youtu.be','youtube.com','www.youtube.com','m.youtube.com','vimeo.com','player.vimeo.com'].includes(url.hostname)||/\.(mp4|webm)$/i.test(url.pathname))return 1;
    if(/\.pdf$/i.test(url.pathname))return 2;
   }catch{}
  }
  if(m.mime?.startsWith('image/')&&/^mapa(?:s)?\s+visual(?:es)?\b/i.test(m.titulo.trim()))return 0;
  return 3;
 }
 function render(){
  const opened=new Set(Array.from(q('[data-list]').querySelectorAll('details[open]'), item=>item.dataset.group));
  const labels=['Mapas visuales','Videos','PDF','Otros anexos'];
  const groups=new Map();
  for(const m of rows){
   const session=m.sesion??0;
   if(!groups.has(session))groups.set(session,labels.map(()=>[]));
   groups.get(session)[category(m)].push(m);
  }
  const card=m=>'<article class="resource-card"><h5>'+esc(m.titulo)+'</h5>'+(staff?'<p>'+esc(m.estado)+'</p>':'')+(m.descripcion?'<p>'+esc(m.descripcion)+'</p>':'')+(m.formato==='enlace'&&category(m)!==2?'<a href="'+esc(m.enlace)+'" target="_blank" rel="noopener noreferrer">Abrir recurso</a>':m.estado==='subiendo'?'<p>Carga por completar. Vuelve a enviar el mismo archivo para reintentar.</p>':'<button type="button" data-open="'+esc(m.id)+'">Consultar archivo</button>')+(context.direccion_general?'<p><button type="button" data-state="publicado" data-id="'+esc(m.id)+'">Publicar para alumnos</button> <button type="button" data-state="archivado" data-id="'+esc(m.id)+'">Archivar</button></p>':'')+'</article>';
  q('[data-list]').innerHTML=[...groups.entries()].sort(([a],[b])=>a-b).map(([session,items])=>{
   const title=session?'Sesión S'+String(session).padStart(2,'0'):'Anexos generales del módulo';
   const key='session-'+session;
   const open=sessionFilter!=='all'||opened.has(key);
   const categories=items.map((group,i)=>{
    if(!group.length)return '';
    const categoryKey=key+'-type-'+i;
    return '<details class="resource-card" data-group="'+categoryKey+'"'+(opened.has(categoryKey)?' open':'')+'><summary><strong>'+labels[i]+'</strong></summary>'+group.map(card).join('')+'</details>';
   }).join('');
   return '<details class="resource-card" data-group="'+key+'"'+(open?' open':'')+'><summary><strong>'+title+'</strong></summary>'+categories+'</details>';
  }).join('')||'<p>No hay anexos disponibles para esta selección.</p>';
  q('[data-more]').hidden=!cursor;
 }
 async function load(append=false){if(!live||busy)return;const seq=++generation;lock(true);say('Consultando material…');try{const d=await api.list(module,{publishedOnly:!staff,cursor:append?cursor:null,session:sessionFilter==='all'?undefined:sessionFilter==='general'?null:Number(sessionFilter)});if(!live||seq!==generation)return;rows=append?[...rows,...d.rows]:d.rows;cursor=d.next;render();say('Anexos actualizados.')}catch(e){if(live&&seq===generation)say(e.message)}finally{if(live&&seq===generation)lock(false)}}
 q('[data-module]').onchange=()=>{if(busy)return;module=Number(q('[data-module]').value);sessionFilter='all';rows=[];cursor=null;clearView();sessions();render();load()};q('[data-refresh]').onclick=()=>load();q('[data-more]').onclick=()=>load(true);
 sessions();
 q('[data-session-filter]').onchange=()=>{sessionFilter=q('[data-session-filter]').value;rows=[];cursor=null;clearView();render();load()};
 if(staff){q('[name=format]').onchange=()=>{const link=q('[name=format]').value==='enlace';q('[data-file]').hidden=link;q('[data-url]').hidden=!link};q('[data-add]').onsubmit=async e=>{e.preventDefault();if(busy||!e.target.reportValidity())return;const file=q('[name=file]').files[0],link=q('[name=format]').value==='enlace';const payload={module,session:q('[name=session]').value?Number(q('[name=session]').value):null,title:q('[name=title]').value,description:q('[name=description]').value,file:link?null:file,url:link?q('[name=url]').value.trim():null};const fp=JSON.stringify({...payload,file:file&&!link?{name:file.name,size:file.size,type:file.type,lastModified:file.lastModified}:null});if(fp!==fingerprint){const pending=restorePending(fp);fingerprint=fp;requestId=pending?.requestId||crypto.randomUUID();eventId=pending?.eventId||crypto.randomUUID();if(file&&!link)savePending({fingerprint,requestId,eventId})}lock(true);say('Agregando material…');try{await api.add({id:requestId,eventId,...payload,onProgress:(sent,total)=>{if(live&&total)say('Cargando video… '+Math.floor(sent*100/total)+' %')}});if(!live)return;e.target.reset();q('[data-file]').hidden=false;q('[data-url]').hidden=true;fingerprint='';if(file&&!link)savePending(null);lock(false);await load();say('Material agregado como borrador. Puedes agregar otro cuando quieras.')}catch(err){if(live)say(err.message)}finally{if(live)lock(false)}}}
 q('[data-list]').onclick=async e=>{if(busy)return;const state=e.target.closest('[data-state]'),open=e.target.closest('[data-open]');if(state){const payload={id:state.dataset.id,state:state.dataset.state};const fp=JSON.stringify(payload);if(!changeRequest||changeRequest.fp!==fp)changeRequest={fp,id:crypto.randomUUID()};lock(true);try{await api.state({eventId:changeRequest.id,...payload});if(!live)return;changeRequest=null;clearView();lock(false);await load()}catch(err){if(live)say(err.message)}finally{if(live)lock(false)}}else if(open){const m=rows.find(x=>x.id===open.dataset.open);if(!m)return;lock(true);try{const video=m.mime?.startsWith('video/'),pdf=category(m)===2;
let resource;
if(pdf&&m.formato==='enlace'){
 const url=new URL(m.enlace);
 if(url.protocol!=='https:')throw Error('El enlace del PDF debe usar HTTPS.');
 const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer'});
 if(!response.ok)throw Error('No se pudo consultar el PDF.');
 resource=await response.blob();
}else resource=video?await api.videoUrl(m.ruta):await api.openFile(m.ruta);
if(!live)return;clearView();if(!video&&!pdf)objectUrl=URL.createObjectURL(resource);const box=q('[data-view]');box.hidden=false;const title=document.createElement('h3');title.textContent=m.titulo;box.append(title);box.style.cssText='min-width:0;max-width:100%;scroll-margin-top:100px;overflow-wrap:anywhere';
if(pdf){closePdf=mostrarPdf(box,resource,m.titulo)}else{const tag=m.mime.startsWith('image/')?'img':m.mime.startsWith('video/')?'video':m.mime.startsWith('audio/')?'audio':'iframe',view=document.createElement(tag);view.src=(video?resource:objectUrl)+(tag==='iframe'?'#toolbar=0':'');view.style.maxWidth='100%';if(tag==='img')view.alt=m.titulo;if(tag==='iframe'){view.title=m.titulo;view.style.width='100%';view.style.height='70vh'}if(tag==='video'||tag==='audio'){view.controls=true;view.setAttribute('controlsList','nodownload')}box.append(video?videoDrakon(view,m,module):view)}const close=document.createElement('button');close.textContent='Cerrar recurso';close.type='button';close.onclick=()=>{clearView();open.focus({preventScroll:true});open.scrollIntoView({block:'center'})};box.append(close);box.scrollIntoView({block:'start',behavior:'smooth'})}catch(err){if(live)say(err.message)}finally{if(live)lock(false)}}};
 await load();return {destroy(){live=false;generation++;clearView();host.replaceChildren()}};
}

// El máster S15 contiene las tres partes en el propio archivo.
function videoDrakon(video,m,modulo){
 video.playsInline=true;
 video.preload='metadata';
 if(m.id==='fc3ea7e0-f7be-4cb1-bd8b-8458c6d871d0')return video;
 const el=(tag,css,text)=>{const e=document.createElement(tag);e.style.cssText=css;if(text)e.textContent=text;return e};
 const frame=el('div','position:relative;isolation:isolate;background:#0c0c0d;color:#fff8ed;max-width:900px;margin:12px auto;overflow:hidden;border-radius:10px');
 const logo=css=>{const img=el('img',css+';clip-path:circle(48%);object-fit:contain;margin:0!important');img.src='logo-drakon.png';img.alt='Grupo DRAKON';return img};
 const stamp=logo('position:absolute;top:3%;right:2%;width:9%!important;height:auto;opacity:.88;pointer-events:none');
 const panel=el('div','position:absolute;inset:0;overflow:auto;display:flex;flex-direction:column;align-items:center;justify-content:safe center;gap:clamp(4px,1vw,12px);padding:3%;text-align:center;background:radial-gradient(ellipse at top,#302617,#0c0c0d 80%);box-shadow:inset 0 0 0 1px #916c35');
 const mark=logo('width:22%!important;height:38%;flex-shrink:1;min-height:30px');
 const label=el('strong','color:#efc676;font-size:clamp(10px,1.7vw,16px);letter-spacing:.12em');
 const title=el('strong','font-size:clamp(15px,3vw,30px);line-height:1.2;overflow-wrap:anywhere;max-width:100%');
 const play=el('button','padding:7px 16px;background:#efc676;color:#16130e;border:0;border-radius:8px;min-height:36px','Reproducir clase');
 play.type='button';
 video.style.cssText='width:100%;height:auto;display:block;min-height:200px;background:black;aspect-ratio:auto 16/9';
 video.controls=false;
 video.setAttribute('controlsList','nodownload nofullscreen');
 video.disablePictureInPicture=true;
 const full=el('button','display:block;margin:5px auto;padding:8px','Pantalla completa');full.type='button';
 const wrap=el('div','max-width:900px;margin:auto;background:#0c0c0d');
 panel.append(mark,label,title,play);frame.append(video,stamp,panel);wrap.append(frame);
 if(wrap.requestFullscreen&&document.fullscreenEnabled){
  wrap.append(full);
  full.onclick=async()=>{try{if(document.fullscreenElement===wrap)await document.exitFullscreen();else await wrap.requestFullscreen()}catch{full.textContent='Pantalla completa no disponible'}};
  wrap.onfullscreenchange=()=>{const on=document.fullscreenElement===wrap;full.textContent=on?'Salir de pantalla completa':'Pantalla completa';video.style.maxHeight=on?'calc(100dvh - 70px)':''};
 }
 function slate(end){
  panel.style.display='flex';stamp.hidden=true;video.controls=false;
  label.textContent=end?'GRUPO DRAKON':'MÓDULO '+(m.modulo||modulo)+(m.sesion?'  /  SESIÓN '+String(m.sesion).padStart(2,'0'):'');
  title.textContent=end?'La barbería no solo se aprende… también se certifica.':m.titulo;
  play.textContent=end?'Volver a ver':'Reproducir clase';
  if(mark.animate&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)mark.animate([{opacity:.2,transform:'scale(.82)'},{opacity:1,transform:'scale(1)'}],{duration:900,easing:'ease-out'});
 }
 play.onclick=async()=>{try{if(video.ended)video.currentTime=0;await video.play()}catch{play.textContent='Reintentar reproducción'}};
 video.onplaying=()=>{panel.style.display='none';stamp.hidden=false;video.controls=true};
 video.onended=()=>slate(true);
 video.onerror=()=>{slate(false);title.textContent='Video no disponible. Cierra el recurso y vuelve a abrirlo.';play.hidden=true};
 slate(false);
 return wrap;
}

function mostrarPdf(box,blob,title){
 const root=document.createElement('div');
 root.dataset.pdfAula='';
 root.style.cssText='max-width:100%;min-width:0;margin:12px auto;overflow:hidden;background:#f3efe6;color:#221e18;border:1px solid #beae8c;border-radius:12px';
 root.innerHTML='<div role="group" aria-label="Páginas del PDF" style="display:flex;align-items:center;justify-content:space-between;gap:4px;padding:6px;background:#1b1917;color:#fff"><button type="button" data-prev aria-label="Página anterior">‹</button><span data-count aria-live="polite">Cargando…</span><button type="button" data-next aria-label="Página siguiente">›</button></div><div data-scroll tabindex="0" style="max-height:67dvh;overflow:auto;overscroll-behavior-x:contain"><canvas role="img" style="display:block;max-width:none;margin:auto"></canvas></div><div data-message role="status" style="text-align:center;padding:6px">Preparando documento…</div><div role="group" aria-label="Tamaño del documento" style="display:flex;gap:6px;align-items:center;justify-content:center;padding:6px"><button type="button" data-minus aria-label="Reducir">−</button><button type="button" data-fit>Ajustar</button><button type="button" data-plus aria-label="Ampliar">+</button></div>';
 box.append(root);
 const q=s=>root.querySelector(s),scroll=q('[data-scroll]'),msg=q('[data-message]'),count=q('[data-count]');
 const prev=q('[data-prev]'),next=q('[data-next]'),minus=q('[data-minus]'),plus=q('[data-plus]'),fit=q('[data-fit]');
 for(const b of root.querySelectorAll('button'))b.style.cssText='width:auto;min-width:44px;min-height:44px;margin:0;padding:6px 12px;font-size:18px;background:#e1bf73;color:#17140f;border:0;border-radius:8px';
 let disposed=false,task,doc,pageNo=1,zoom=1,render,seq=0,width=0,timer;
 function controls(){
  for(const [button,off] of [[prev,pageNo===1],[next,pageNo===doc?.numPages],[minus,zoom<=1],[plus,zoom>=3],[fit,zoom===1]]){
   button.disabled=!doc||off;button.style.opacity=button.disabled?'.48':'1';
  }
  fit.textContent=zoom===1?'Ajustado':'Ajustar · '+Math.round(zoom*100)+'%';
 }
 function error(){msg.hidden=false;msg.textContent='No fue posible mostrar esta página. Cierra el recurso y vuelve a consultarlo.'}
 async function draw(reset=true){
  if(disposed||!doc||!scroll.clientWidth)return;
  const id=++seq,n=pageNo;
  render?.cancel();controls();
  count.textContent='Página '+n+' de '+doc.numPages;
  msg.hidden=false;msg.textContent='Cargando página…';
  const canvas=q('canvas');canvas.style.visibility='hidden';
  try{
   const page=await doc.getPage(n);
   if(disposed||id!==seq)return;
   const base=page.getViewport({scale:1});
   width=scroll.clientWidth;
   const cssWidth=width*zoom,cssHeight=cssWidth*base.height/base.width;
   const ratio=Math.min(Math.max(1.5,window.devicePixelRatio||1),3,Math.sqrt(4800000/(cssWidth*cssHeight)),4096/Math.max(cssWidth,cssHeight));
   const viewport=page.getViewport({scale:cssWidth*ratio/base.width});
   const fresh=document.createElement('canvas');
   fresh.width=Math.ceil(viewport.width);fresh.height=Math.ceil(viewport.height);
   fresh.style.cssText='display:block;margin:auto;max-width:none!important;width:'+cssWidth+'px!important;height:'+cssHeight+'px!important';
   fresh.setAttribute('role','img');fresh.setAttribute('aria-label',title+' · '+count.textContent);
   render=page.render({canvasContext:fresh.getContext('2d',{alpha:false}),viewport});
   await render.promise;
   if(disposed||id!==seq)return;
   canvas.replaceWith(fresh);canvas.width=canvas.height=0;
   if(reset)scroll.scrollTop=scroll.scrollLeft=0;
   msg.hidden=true;page.cleanup();root.dataset.page=String(n);
  }catch(e){if(!disposed&&id===seq)error()}
 }
 prev.onclick=()=>{if(pageNo>1){pageNo--;draw()}};
 next.onclick=()=>{if(pageNo<doc?.numPages){pageNo++;draw()}};
 plus.onclick=()=>{zoom=Math.min(3,zoom+.5);draw(false)};
 minus.onclick=()=>{zoom=Math.max(1,zoom-.5);draw(false)};
 fit.onclick=()=>{zoom=1;draw()};
 const observer=new ResizeObserver(()=>{if(scroll.clientWidth&&width!==scroll.clientWidth){clearTimeout(timer);timer=setTimeout(()=>draw(false),160)}});
 observer.observe(scroll);controls();
 (async()=>{
  const base=new URL('/vendor/pdfjs-4.10.38/',location.origin);
  const pdf=await import(new URL('pdf.min.mjs',base).href);
  if(disposed)return;
  pdf.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',base).href;
  const data=new Uint8Array(await blob.arrayBuffer());if(disposed)return;
  task=pdf.getDocument({data,isEvalSupported:false,enableXfa:false,standardFontDataUrl:new URL('standard_fonts/',base).href});
  doc=await task.promise;if(!disposed)await draw();
 })().catch(()=>{if(!disposed)error()});
 return ()=>{disposed=true;seq++;clearTimeout(timer);observer.disconnect();render?.cancel();task?.destroy().catch(()=>{});const c=q('canvas');if(c)c.width=c.height=0};
}
