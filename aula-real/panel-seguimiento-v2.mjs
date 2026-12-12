import {observeModuleChanges} from './aula-eventos-v1.mjs';
import {createSeguimientoBackend} from './aula-seguimiento.mjs';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const session=n=>'S'+String(n).padStart(2,'0');
// No crea otra sesión ni toma el rol de parámetros URL. Usa el cliente autenticado del aula.
export async function mountSeguimiento(host,supabase){
 if(!host||typeof host.querySelector!=='function')throw new Error('Falta el contenedor de seguimiento.');
 host.classList.add('aula-seguimiento');const api=createSeguimientoBackend(supabase);let live=true,generation=0,student=null,busy=false,context,refreshQueued=false;
 host.innerHTML='<h2>Avance del alumno</h2><p data-status role="status">Verificando tu cuenta…</p><div data-content hidden></div>';
 const status=host.querySelector('[data-status]'),content=host.querySelector('[data-content]');
 const q=s=>content.querySelector(s),say=t=>status.textContent=t;
 const registration=supabase.auth.onAuthStateChange?.((event,session)=>{if(event==='SIGNED_OUT'||(context&&session?.user?.id&&session.user.id!==context.id)){live=false;generation++;student=null;content.replaceChildren();content.hidden=true;say('La sesión cambió. Vuelve a entrar para consultar tu avance.')}});
 const unobserve=observeModuleChanges(supabase,id=>{if(live&&id===student){if(busy)refreshQueued=true;else load()}});
 const destroy=()=>{unobserve();live=false;generation++;registration?.data?.subscription?.unsubscribe();host.replaceChildren()};
 const date=t=>new Date(t).toLocaleString('es-MX',{timeZone:'America/Mexico_City'});
 function lock(value){busy=value;content.querySelectorAll('select,button').forEach(element=>element.disabled=value)}
 async function load(){
  if(!live||!student||busy)return;const seq=++generation,sid=student;lock(true);say('Consultando el avance…');
  try{const [state,history]=await Promise.all([api.state(sid),api.sessionHistory(sid)]);if(seq!==generation||student!==sid)return;
   q('[data-modules]').innerHTML=state.modulos.map(m=>'<article class="aula-modulo"><h4>Módulo '+m.modulo+'</h4><p>'+(!m.disponible?'Bloqueado por módulos anteriores'+(m.aprobado?' · aprobación previa conservada en el historial':''):m.aprobado?'Aprobado con evaluación y revisión del instructor':'Disponible · cierre pendiente')+'</p></article>').join('');
   q('[data-readings]').textContent=history.lecturas?.length?'Lecciones que el alumno marcó como revisadas: '+history.lecturas.map(l=>session(l.sesion)).join(', '):'Todavía no hay lecturas marcadas como revisadas.';
   say('Avance actualizado. El acceso al siguiente módulo depende de la aprobación práctica del módulo actual.');
  }catch(e){if(seq===generation)say(e.message)}finally{if(seq===generation){lock(false);if(refreshQueued&&live){refreshQueued=false;load()}}}
 }
 try{
  context=await api.context();if(!live)return {destroy};if(!context.habilitado){say('El aula nueva sigue en preparación. Tu cuenta fue verificada; el seguimiento se habilitará al concluir la revisión.');return {destroy}}
  const staff=context.rol==='instructor'||context.direccion_general;
  if(!staff&&context.rol!=='alumno'){say('Tu cuenta no tiene acceso a este seguimiento.');return {destroy}}
  const students=staff?await api.students():[{id:context.id,nombre:'Mi avance'}];
  if(!live)return {destroy};if(!students.length){say('Todavía no tienes alumnos asignados. Dirección General administra las asignaciones.');return {destroy}}
  content.innerHTML='<label>Alumno<select data-student>'+students.map(s=>'<option value="'+escape(s.id)+'">'+escape(s.nombre)+'</option>').join('')+'</select></label><button type="button" data-refresh>Actualizar</button><section><h3>Resumen de módulos</h3><div class="aula-modulos" data-modules></div><p data-readings></p></section>';content.hidden=false;student=students[0].id;
  q('[data-student]').onchange=()=>{if(busy)return;student=q('[data-student]').value;load()};q('[data-refresh]').onclick=()=>load();
  await load();return {refresh:()=>load(),destroy};
 }catch(e){say(e.message||'No fue posible verificar tu acceso.');content.hidden=true;return {destroy}}
}
