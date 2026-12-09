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

export async function mountConstancias(host,supabase,c){
 host.innerHTML='<h2>Constancia de conclusión</h2><p>Requisitos autorizados por DG: ocho módulos con evaluación aprobada y revisión favorable del instructor; prácticas y evidencias obligatorias completas y verificadas; revisión y autorización final del expediente por DG. La emisión real permanece deshabilitada. Un borrador no es constancia emitida ni certificación CONOCER.</p><p data-status role="status"></p><div data-body></div>';const status=host.querySelector('[data-status]'),body=host.querySelector('[data-body]');let live=true,busy=false,student,request=crypto.randomUUID();const api=createComunicacionBackend(supabase),course=createSeguimientoBackend(supabase);
 if(!c.habilitado){status.textContent='El aula sigue en preparación. No se generan borradores ni constancias.';return {destroy(){live=false;host.replaceChildren()}}}
 async function load(){if(!live)return;busy=true;body.querySelectorAll('button,select').forEach(x=>x.disabled=true);try{const items=await api.certificates(student);if(!live)return;body.querySelector('[data-list]').innerHTML=items.map(r=>'<article class="entry"><h3>BORRADOR · SIN VALIDEZ</h3><p>'+esc(r.nombre)+'</p><p>Curso de Barbería Profesional · ocho módulos</p><p>'+esc(r.vigente?(r.autorizado_dg?'Base de evaluaciones vigente.':'Base de evaluaciones vigente; prácticas, evidencias y autorización final pendientes de verificar.'):'La base cambió tras otra evaluación. Requiere revisión nueva.')+'</p><p>'+esc(new Date(r.creado_en).toLocaleString('es-MX'))+'</p>'+(c.direccion_general&&r.vigente?(r.autorizado_dg?'<p>Autorización de Dirección General registrada.</p>':reviewForm(r.id)):'')+'</article>').join('')||'<p>Todavía no hay borradores.</p>';status.textContent='El borrador requiere las ocho dobles aprobaciones. No verifica por sí solo prácticas, evidencias ni autorización final; la emisión real sigue deshabilitada.'}catch(e){if(live)status.textContent=e.message}finally{busy=false;if(live)body.querySelectorAll('button,select').forEach(x=>x.disabled=false)}}
 body.addEventListener('submit', async event => {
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
