import {renderStudyDiagram} from './aula-ilustraciones-v2.mjs';
import {renderVisualReview} from './aula-visuales-v1.mjs';
import {notifyModuleChange, observeModuleChanges} from './aula-eventos-v1.mjs';
import {createLeccionesBackend} from './aula-lecciones.mjs';import {createSeguimientoBackend} from './aula-seguimiento.mjs';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const prose=x=>esc(String(x??'').replace(/\\n/g,'\n')).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
export async function mountLecciones(host,supabase,context,{preview=false,guide=false}={}){
 const staff=!preview&&(context.rol==='instructor'||context.direccion_general);if(!staff&&!context.habilitado){host.hidden=true;return {destroy(){host.replaceChildren()}}}const api=createLeccionesBackend(supabase),course=createSeguimientoBackend(supabase);let live=true,busy=false,generation=0,index,module=1,current,attemptId=crypto.randomUUID(),lastAnswer=null,readId=crypto.randomUUID();host.innerHTML='<h2>Lecciones de los ocho módulos</h2><p data-status role="status">Consultando las lecciones…</p><div data-body hidden></div>';const status=host.querySelector('[data-status]'),body=host.querySelector('[data-body]'),q=s=>body.querySelector(s),say=t=>status.textContent=t;
 let stopObserving;
 let refreshingAccess=false;
 async function refreshAccess(){
  if(!live||refreshingAccess)return;
  refreshingAccess=true;
  try{
   const fresh=await api.index();
   if(!live)return;
   index=fresh;
   if(!busy)lock(false);
  }catch(error){if(live)say(error.message)}finally{refreshingAccess=false}
 }
 function lock(v){busy=v;body.querySelectorAll('button,select,input').forEach(x=>x.disabled=v);if(!v&&preview)q('[data-lesson]')?.querySelectorAll('button,input').forEach(x=>x.disabled=true);if(!v&&index){q('[data-module]')?.querySelectorAll('option').forEach(x=>x.disabled=!index.modulos.find(m=>m.modulo===Number(x.value)).disponible);q('[data-session]')?.querySelectorAll('option').forEach(x=>{const s=index.modulos.find(m=>m.modulo===module).sesiones.find(s=>s.sesion===Number(x.value));x.disabled=!staff&&s.estado!=='publicado'})}}
 function sessions(){const m=index.modulos.find(m=>m.modulo===module);q('[data-session]').innerHTML=m.sesiones.map(s=>'<option value="'+s.sesion+'"'+(!staff&&s.estado!=='publicado'?' disabled':'')+'>S'+String(s.sesion).padStart(2,'0')+' · '+esc(s.titulo)+'</option>').join('');const first=m.sesiones.find(s=>staff||s.estado==='publicado');if(first)q('[data-session]').value=first.sesion;return Boolean(first)}
 async function load(){if(!live||busy)return;const seq=++generation;lock(true);say('Consultando la lección…');q('[data-lesson]').replaceChildren();try{current=await api.lesson(Number(q('[data-session]').value));if(!live||seq!==generation)return;attemptId=crypto.randomUUID();readId=crypto.randomUUID();lastAnswer=null;const s=current.alumno,t=current.instructor,p=current.pregunta;
 q('[data-lesson]').innerHTML='<article class="reading"><p class="eyebrow">Módulo '+current.modulo+' · S'+String(current.sesion).padStart(2,'0')+'</p><h3>'+esc(s.title)+'</h3>'+(staff?'<p class="critical">Preparación del instructor · '+(current.estado==='publicado'?'Versión publicada':'Contenido en revisión, sin habilitación académica para alumnos')+'</p>':'')+((s.restricted||s.conceptualOnly)&&!s.scope?'<p class="critical">Consulta la lectura y resuelve las actividades de revisión. En esta sesión no realices la práctica presencial.</p>':'')+(!staff?'<section class="help"><h4>Estudia en casa</h4><p>Lee la lección y resuelve los casos o ejercicios de reflexión por tu cuenta. Haz una práctica en casa solo cuando la sesión la indique expresamente. Las actividades de taller y los ejercicios sobre modelos corresponden a la clase presencial.</p><h4>Prepara tus apuntes</h4><p>Anota qué aprendiste, qué dudas te quedaron y qué quieres practicar en el taller. Lleva tus apuntes a clase. Sube evidencia en Mis trabajos solo si la actividad te la solicita.</p></section>':'')+(s.parts||[]).map(([heading,text])=>((heading==='Ejercicio en casa'||(current.sesion===1&&heading==='Estudia en casa'))&&(s.lamina||s.visualCasa)?'<figure data-inline-sheet hidden style="margin:1.5rem 0"></figure>':'')+'<section><h4>'+esc(heading)+'</h4><p style="white-space:pre-wrap">'+prose(text)+'</p></section>').join('')+(s.scope?'<p class="critical">'+prose(s.scope)+'</p>':'')+'</article>'+(staff&&t?'<details class="help"><summary>Guía del instructor</summary><p>'+prose(t.scope||'')+'</p><h4>Qué observar</h4><ol>'+(t.criteria||[]).map(x=>'<li>'+prose(x)+'</li>').join('')+'</ol><p class="critical">'+prose(t.critical||'')+'</p><h4>Cómo acompañar</h4><p style="white-space:pre-wrap">'+prose(t.correction||'')+'</p><p style="white-space:pre-wrap">'+prose(t.note||'')+'</p></details>':'')+(p?'<section><h3>Comprueba la lectura</h3><p>'+esc(p.question)+'</p>'+(staff?'<ol type="A">'+p.options.map((x,n)=>'<li>'+esc(x)+(n===p.answer?' · Respuesta docente':'')+'</li>').join('')+'</ol><p>Vista de preparación: no registra intentos a nombre del alumno.</p>':'<form data-check>'+p.options.map((x,n)=>'<label class="checklabel"><input type="radio" name="answer" value="'+n+'" required>'+esc(x)+'</label>').join('')+'<button type="submit">Comprobar mi respuesta</button></form><p data-result role="status"></p>')+'<p>Comprender la lectura no acredita la práctica ni aprueba el módulo.</p></section>':'')+(!staff?'<button type="button" data-read>Marcar lección como revisada</button><p data-read-status role="status"></p>':'');
 const sheet=q('[data-inline-sheet]');
 if(sheet&&s.visualCasa&&!s.lamina){
  const text=document.createElement('figcaption');
  text.textContent='Observa cómo se relacionan los elementos antes de resolver el ejercicio.';
  const img=document.createElement('img');
  img.alt=s.visualCasa.titulo+': '+s.visualCasa.nodos.map(([name,detail])=>name+' — '+detail).join('; ');
  img.style.cssText='display:block;width:100%;max-width:720px;height:auto;margin:0 auto 0.8rem';
  renderStudyDiagram(s.visualCasa,current.modulo,current.sesion).then(src=>{
   if(!live||seq!==generation)return;
   img.src=src;
   sheet.append(img,text);
   sheet.hidden=false;
  }).catch(()=>{
   if(!live||seq!==generation)return;
   text.textContent=img.alt;
   sheet.append(text);
   sheet.hidden=false;
  });
 }
 if(sheet&&s.lamina){
  const {ruta,titulo,consigna}=s.lamina;
  const artwork=document.createElement('div');
  artwork.style.cssText='position:relative;width:100%;max-width:620px;margin:0 auto 0.8rem';
  artwork.hidden=true;
  const label=document.createElement('h4');
  label.textContent=titulo;
  const caption=document.createElement('figcaption');
  caption.textContent=consigna;
  sheet.append(label,artwork,caption);
  sheet.hidden=false;
  supabase.storage.from('aula-recursos').createSignedUrl(ruta,3600).then(({data,error})=>{
   if(!live||seq!==generation)return;
   if(error||!data?.signedUrl)throw Error('Lámina no disponible');
   const img=document.createElement('img');
   img.alt=titulo;
   img.decoding='async';
   img.style.cssText='display:block;width:100%;height:auto;max-width:none!important;margin:0!important';
   img.onerror=()=>{artwork.hidden=true;caption.textContent='No se pudo cargar la lámina. '+consigna;};
   img.src=data.signedUrl;
   artwork.append(img);
   artwork.hidden=false;
  }).catch(()=>{if(live&&seq===generation)caption.textContent='No se pudo cargar la lámina. '+consigna;});
 }
 if(guide){
  const sheet=q('[data-lesson]');
  for(const node of Array.from(sheet.children))if(!node.matches('details.help'))node.remove();
  const detail=sheet.querySelector('details.help');
  if(detail)detail.open=true;
  else sheet.textContent='No hay guía docente para esta sesión.';
 }
 if(staff&&t?.visualReview){const visualHost=document.createElement('div');q('[data-lesson]').append(visualHost);renderVisualReview(visualHost,t.visualReview);}
 if(!staff&&!preview&&p)q('[data-check]').onsubmit=async e=>{e.preventDefault();if(busy||!e.target.reportValidity())return;const value=Number(q('[name=answer]:checked').value);if(value!==lastAnswer){attemptId=crypto.randomUUID();lastAnswer=value}lock(true);try{const r=await api.check({id:attemptId,session:current.sesion,version:p.version,answer:value});if(!live)return;q('[data-result]').textContent=r.correcta?'La respuesta coincide con la lectura. Continúa con la actividad del instructor.':'Vuelve a la lectura y prueba otra respuesta. El intento queda en tu historial.';attemptId=crypto.randomUUID()}catch(err){if(live)q('[data-result]').textContent=err.message}finally{if(live)lock(false)}};
 if(!staff&&!preview)q('[data-read]').onclick=async()=>{if(busy)return;lock(true);try{await course.markReading({id:readId,session:current.sesion,version:current.version});if(live){q('[data-read-status]').textContent='Lección marcada como revisada. El módulo sigue requiriendo evaluación y revisión del instructor.';notifyModuleChange(supabase,context.id)}}catch(err){if(live)q('[data-read-status]').textContent=err.message}finally{if(live)lock(false)}};
 say(staff?'Contenido para preparación. Se mantienen las restricciones y decisiones pendientes.':'Lección consultada con tu cuenta.');
 }catch(e){if(live&&seq===generation)say(e.message)}finally{if(live&&seq===generation)lock(false)}}
 try{index=await api.index();if(!live)return {destroy};body.innerHTML='<label>Módulo<select data-module>'+index.modulos.map(m=>'<option value="'+m.modulo+'"'+(!m.disponible?' disabled':'')+'>Módulo '+m.modulo+' · '+esc(m.titulo)+'</option>').join('')+'</select></label><label>Lección<select data-session></select></label><div data-lesson></div>';body.hidden=false;q('[data-module]').onchange=()=>{if(busy)return;module=Number(q('[data-module]').value);if(sessions())load();else{q('[data-lesson]').replaceChildren();say('Las lecciones del módulo siguen en revisión.')}};q('[data-session]').onchange=()=>load();if(!staff&&!preview)stopObserving=observeModuleChanges(supabase,id=>{if(id===context.id)refreshAccess()});if(sessions())await load();else say('Las lecciones del módulo siguen en revisión.');return {destroy};}catch(e){say(e.message);return {destroy}}
 function destroy(){live=false;generation++;stopObserving?.();host.replaceChildren()}
}
