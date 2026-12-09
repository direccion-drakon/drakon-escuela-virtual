import {descargarConstanciaPdf} from './constancia-pdf-v1.mjs';
import {createComunicacionBackend} from './aula-comunicacion.mjs';import {createSeguimientoBackend} from './aula-seguimiento.mjs';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function reviewForm(id) {
 return '<form data-authorize="' + esc(id) + '">' +
  '<fieldset><legend>Revisión final de Dirección General</legend>' +
  '<label><input type="checkbox" name="practicas" required> Prácticas obligatorias completas y verificadas</label>' +
  '<label><input type="checkbox" name="evidencias" required> Evidencias obligatorias completas y verificadas</label>' +
  '<label>Referencia del expediente <input name="referencia" required minlength="5" maxlength="300"></label>' +
  '<button type="submit">Registrar autorización</button></fieldset></form>';
}

function emitForm(id) {
 return '<form data-emit="' + esc(id) + '">' +
  '<label>Periodo de formación <input name="periodo" minlength="3" maxlength="90" required></label>' +
  '<label>Instructor responsable <input name="instructor" minlength="3" maxlength="90" required></label>' +
  '<button type="submit">Emitir y descargar PDF</button></form>';
}

export async function mountConstancias(host,supabase,c){
 host.innerHTML='<h2>Constancia de conclusión</h2><p>Requisitos autorizados por DG: ocho módulos con evaluación aprobada y revisión favorable del instructor; prácticas y evidencias obligatorias completas y verificadas; revisión y autorización final del expediente por DG. La constancia acredita la formación del centro. La certificación CONOCER tiene su propio proceso.</p><p data-status role="status"></p><div data-body></div>';const status=host.querySelector('[data-status]'),body=host.querySelector('[data-body]');let live=true,busy=false,student,request=crypto.randomUUID();const api=createComunicacionBackend(supabase),course=createSeguimientoBackend(supabase);
 if(!c.habilitado){status.textContent='El aula sigue en preparación. No se generan borradores ni constancias.';return {destroy(){live=false;host.replaceChildren()}}}
 async function load(){if(!live)return;busy=true;body.querySelectorAll('button,select').forEach(x=>x.disabled=true);try{const items=await api.certificates(student);if(!live)return;
 const emitted=new Map();
 if(c.direccion_general||c.rol!=='instructor'){
  await Promise.all(items.filter(r=>r.vigente).map(async r=>{
   const {data,error}=await supabase.rpc('aula_descargar_constancia',{p_borrador:r.id});
   if(error) throw error;
   if(data) emitted.set(r.id,data);
  }));
 }
 if(!live)return;
 body.querySelector('[data-list]').innerHTML=items.map(r=>emitted.has(r.id)
  ? '<article class="entry"><h3>'+esc(emitted.get(r.id).prueba?'Prueba sin validez':'Constancia emitida')+'</h3><p>'+esc(emitted.get(r.id).nombre)+'</p><p>'+esc(emitted.get(r.id).folio)+'</p><button type="button" data-download="'+esc(r.id)+'">Descargar PDF</button></article>'
  : '<article class="entry"><h3>BORRADOR · SIN VALIDEZ</h3><p>'+esc(r.nombre)+'</p><p>Curso de Barbería Profesional · ocho módulos</p><p>'+esc(r.vigente?(r.autorizado_dg?'Base de evaluaciones vigente.':'Base de evaluaciones vigente; prácticas, evidencias y autorización final pendientes de verificar.'):'La base cambió tras otra evaluación. Requiere revisión nueva.')+'</p><p>'+esc(new Date(r.creado_en).toLocaleString('es-MX'))+'</p>'+(c.direccion_general&&r.vigente?(r.autorizado_dg?'<p>Autorización de Dirección General registrada.</p>'+emitForm(r.id):reviewForm(r.id)):'')+'</article>').join('')||'<p>Todavía no hay borradores.</p>';status.textContent='Constancias actualizadas.'}catch(e){if(live)status.textContent=e.message}finally{busy=false;if(live)body.querySelectorAll('button,select').forEach(x=>x.disabled=false)}}
 body.addEventListener('click', async event => {
  const control=event.target.closest('[data-download]');
  if(!control||busy) return;
  control.disabled=true;
  try {
   const {data,error}=await supabase.rpc('aula_descargar_constancia',{p_borrador:control.dataset.download});
   if(error) throw error;
   if(!data) throw new Error('Constancia no disponible.');
   if(live) await descargarConstanciaPdf(data);
  } catch(error) {
   if(live) status.textContent=error.message;
  } finally {
   if(live) control.disabled=false;
  }
 });
 body.addEventListener('submit', async event => {
  const emit=event.target;
  if(emit.matches('[data-emit]')){
   event.preventDefault();
   if(!c.direccion_general||busy||!emit.reportValidity()) return;
   const fields=new FormData(emit);
   busy=true;
   body.querySelectorAll('button,select').forEach(control=>control.disabled=true);
   try {
    const {data,error}=await supabase.rpc('aula_emitir_constancia',{
     p_borrador:emit.dataset.emit,
     p_periodo:String(fields.get('periodo')??'').trim(),
     p_instructor:String(fields.get('instructor')??'').trim()
    });
    if(error) throw error;
    if(!live) return;
    try { await descargarConstanciaPdf(data); }
    catch(error) {
     await load();
     if(live) status.textContent='La constancia se registró. Puedes volver a descargar el PDF. '+error.message;
     return;
    }
    await load();
   } catch(error) {
    if(live) status.textContent=error.message;
   } finally {
    busy=false;
    if(live) body.querySelectorAll('button,select').forEach(control=>control.disabled=false);
   }
   return;
  }
  const form=event.target;
  if(!form.matches('[data-authorize]')) return;
  event.preventDefault();
  if(!c.direccion_general||busy||!form.reportValidity()) return;
  const fields=new FormData(form);
  busy=true;
  body.querySelectorAll('button,select').forEach(control=>control.disabled=true);
  try {
   const {error}=await supabase.rpc('aula_autorizar_constancia',{
    p_borrador:form.dataset.authorize,
    p_practicas_verificadas:fields.has('practicas'),
    p_evidencias_verificadas:fields.has('evidencias'),
    p_referencia:String(fields.get('referencia')??'').trim()
   });
   if(error) throw error;
   await load();
  } catch(error) {
   if(live) status.textContent=error.message;
  } finally {
   busy=false;
   if(live) body.querySelectorAll('button,select').forEach(control=>control.disabled=false);
  }
 });

 try{const students=c.rol==='instructor'||c.direccion_general?await course.students():[{id:c.id,nombre:'Mi constancia'}];if(!live)return {destroy};if(!students.length){status.textContent='Todavía no hay alumnos asignados.';return {destroy}}student=students[0].id;body.innerHTML='<label>Alumno<select data-student>'+students.map(a=>'<option value="'+esc(a.id)+'">'+esc(a.nombre)+'</option>').join('')+'</select></label>'+(c.direccion_general?'<button type="button" data-create>Preparar borrador para revisión</button>':'')+'<div data-list></div>';body.querySelector('[data-student]').onchange=()=>{student=body.querySelector('[data-student]').value;request=crypto.randomUUID();load()};if(c.direccion_general)body.querySelector('[data-create]').onclick=async()=>{if(busy)return;busy=true;body.querySelectorAll('button,select').forEach(x=>x.disabled=true);try{await api.prepareCertificate(request,student);request=crypto.randomUUID();await load()}catch(e){if(live)status.textContent=e.message}finally{busy=false;if(live)body.querySelectorAll('button,select').forEach(x=>x.disabled=false)}};await load();return {destroy};}catch(e){if(live)status.textContent=e.message;return {destroy}}
 function destroy(){live=false;host.replaceChildren()}
}
