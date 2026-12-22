import {notifyModuleChange,observeModuleChanges} from './aula-eventos-v1.mjs';

const checklist=[["Organiza la estación y distingue material limpio y usado","Identifica y usa las herramientas según la actividad autorizada","Comprueba y comunica las condiciones de seguridad"],["Recibe al cliente y confirma el servicio","Describe el cabello sin inventar observaciones","Prepara la cabellera y plantea una recomendación coherente"],["Secciona y mantiene una guía","Conecta zonas en el corte básico autorizado","Comprueba simetría, largos y acabado"],["Conserva la estructura del corte clásico","Adapta la ejecución a la referencia acordada","Revisa el resultado y registra lo observado"],["Respeta la altura acordada para el fade","Comprueba la continuidad y la simetría","Revisa el acabado y corrige solo lo autorizado"],["Identifica las condiciones antes de preparar la piel","Organiza la estación y el equipo para las actividades habilitadas","Explica qué observó y qué debe quedar pendiente"],["Confirma una propuesta actual con el cliente","Aplica corte o estilizado según las actividades habilitadas","Comprueba y explica el acabado final"],["Confirma el servicio y documenta su resultado","Reacondiciona la estación según las tareas autorizadas","Organiza registros y comunica pendientes"]];
const observationGuides=[
 [
  "S08 · Preparar la estación completa",
  "Pide al alumno que recorra y presente su estación. Observa cómo revisa el equipo, separa el material limpio del usado y explica qué está listo, qué falta y a quién avisaría.",
  "Registra los componentes observados y los pendientes. Una falla crítica de seguridad obliga a detener la práctica. Una foto de la estación no acredita las tareas pendientes."
 ],
 [
  "S16 · Recepción, diagnóstico y preparación",
  "Observa al alumno con su modelo asignado desde la recepción hasta la propuesta acordada. Comprueba que el diagnóstico, la preparación autorizada y las fichas correspondan al mismo servicio.",
  "Registra qué componentes ejecutó el alumno y cuáles quedaron pendientes o se interrumpieron. La observación de un compañero no cuenta como ejecución propia."
 ],
 [
  "S24 · Corte completo básico",
  "Observa un corte individual completo. Comprueba que el alumno mantenga la guía, conecte las zonas y revise los largos, la simetría y el acabado antes de cerrar el servicio.",
  "Vincula la ficha al alumno y al corte observado. Una foto final solo muestra el resultado. Detén la práctica si detectas una falla crítica de higiene o seguridad."
 ],
 [
  "S32 · Dos cortes clásicos completos",
  "Observa ambos cortes por separado. Comprueba que cada servicio tenga su propio acuerdo, que el alumno conserve la estructura clásica y que reacondicione la estación entre servicios.",
  "Registra el resultado de cada corte por separado. Si falta el segundo, déjalo pendiente. La práctica se realiza sin navaja."
 ],
 [
  "S40 · Dos degradados completos",
  "Observa dos degradados individuales. En cada uno comprueba la altura acordada, la continuidad de la transición y la simetría. Verifica el reacondicionamiento entre servicios y la mejora aplicada en el segundo.",
  "Anota el resultado de cada servicio y qué mejoró el alumno. El acabado de nuca se hace con detalladora eléctrica. El pase de navaja queda pendiente."
 ],
 [
  "S48 · Integración de rasurado, barba y bigote",
  "La ejecución presencial de esta integradora está restringida. En la revisión conceptual, pide al alumno que explique cómo distinguiría la preparación, el resultado y el reacondicionamiento del puesto.",
  "Registra la revisión conceptual y deja la práctica como pendiente por restricción. Una demostración con detalladora no acredita el rasurado completo."
 ],
 [
  "S56 · Servicio completo de corte",
  "Observa un servicio individual desde la recepción y el diagnóstico hasta el corte, el acabado, la presentación y el reacondicionamiento. Durante la evaluación intervén solo por seguridad y da la devolución al cierre.",
  "Vincula el resultado a la ficha del servicio. Registra las intervenciones de seguridad y deja las correcciones para una recuperación formativa separada."
 ],
 [
  "S64 · Cierre integrador de dos servicios",
  "La ejecución presencial de esta integradora está restringida. En la revisión conceptual, pide al alumno que explique qué servicio corresponde a cada modelo y qué evidencia tendría que reunir por separado.",
  "Conserva la práctica como pendiente por restricción. La asistencia y la revisión conceptual se registran por separado de los resultados prácticos."
 ]
];
const renderObservationGuide=index=>{
 const [practice,observe,record]=observationGuides[index];
 return '<h4>Guía de observación del módulo completo</h4><p>Práctica integradora · <strong>'+escapeHtml(practice.replace(/^S\d+ · /,''))+'</strong></p>'+
  '<p><strong>Qué observar</strong> '+escapeHtml(observe)+'</p>'+
  '<p><strong>Qué registrar</strong> '+escapeHtml(record)+'</p>';
};
const practiceLevels=[['logrado','Logrado','Cumple el criterio durante la práctica observada.'],['en_proceso','En proceso','Lo realiza parcialmente o aún necesita apoyo.'],['no_observado','No observado','La práctica observada no permitió comprobar el criterio.']];
const formatScore=({aciertos,total})=>aciertos+' de '+total+' aciertos ('+Math.round(100*aciertos/total)+' %)';
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({
 '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[char]));

export async function mountEvaluacionFinal(host, supabase, context, {mode='practica',onPractice}={}) {
 if(!context.habilitado || !['alumno','instructor'].includes(context.rol) && !context.direccion_general) {
  host.hidden=true;
  return {destroy(){}};
 }
 const staff=context.direccion_general||context.rol==='instructor';
 host.innerHTML='<h2>'+(staff?(mode==='teoria'?'Evaluaciones de conocimientos':'Evaluación práctica del módulo'):'Evaluación final por unidad')+
  '</h2><p data-final-status role="status"></p><button type="button" data-final-refresh>Actualizar</button><div data-final-body></div>';
 const status=host.querySelector('[data-final-status]');
 const refresh=host.querySelector('[data-final-refresh]');
 const body=host.querySelector('[data-final-body]');
 const gradeView=staff&&mode==='teoria';
 const practiceView=staff&&mode==='practica';
 if(staff&&mode==='practica'){
  const choices=document.createElement('nav');
  choices.setAttribute('aria-label','Apartados de evaluación práctica');
  choices.style.cssText='display:flex;flex-wrap:wrap;gap:.5rem;margin:1rem 0';
  choices.innerHTML='<button type="button" data-open-evaluation>Registrar evaluación</button>'+
   '<button type="button" data-open-instructions>Instrucciones del instructor</button>';
  const registration=document.createElement('section');
  registration.setAttribute('aria-label','Registrar evaluación de un módulo completo');
  const title=document.createElement('h3');
  title.textContent='Registrar evaluación de un módulo completo';
  status.before(choices,registration);
  registration.append(title,status,refresh,body);
  const guide=document.createElement('section');
  guide.setAttribute('aria-label','Instrumentos de evaluación práctica');
  guide.innerHTML='<h3>Guía de observación y lista de cotejo</h3>'+
   '<label>Elige el módulo para consultar su guía y lista de cotejo<select>'+checklist.map((_,i)=>'<option value="'+i+'">Módulo '+(i+1)+'</option>').join('')+'</select></label>'+
   '<div data-observation-guide></div>'+
   '<h4>Criterios de la lista de cotejo</h4><ol></ol>'+
   '<h4>Cómo marcar cada criterio</h4><dl>'+practiceLevels.map(([,label,description])=>'<dt>'+label+'</dt><dd>'+description+'</dd>').join('')+'</dl>'+
   '<p>Para aprobar el módulo completo, marca los tres criterios como Logrado en la ficha del alumno, en Registrar evaluación.</p>';
  const moduleSelect=guide.querySelector('select');
  const criteriaList=guide.querySelector('ol');
  const observation=guide.querySelector('[data-observation-guide]');
  function showCriteria(){
   const index=Number(moduleSelect.value);
   observation.innerHTML=renderObservationGuide(index);
   criteriaList.innerHTML=checklist[index].map(criterion=>'<li>'+escapeHtml(criterion)+'</li>').join('');
  }
  moduleSelect.onchange=showCriteria;
  showCriteria();
  registration.after(guide);
  const registerButton=choices.querySelector('[data-open-evaluation]');
  const instructionButton=choices.querySelector('[data-open-instructions]');
  function showPracticeSection(showInstructions){
   guide.hidden=!showInstructions;
   registration.hidden=showInstructions;
   registerButton.setAttribute('aria-pressed',String(!showInstructions));
   instructionButton.setAttribute('aria-pressed',String(showInstructions));
  }
  registerButton.onclick=()=>showPracticeSection(false);
  instructionButton.onclick=()=>showPracticeSection(true);
  showPracticeSection(false);
 }
 let studentFilter=null, rosterKey='';
 const roster=document.createElement('select');
 let studentGuide;
 if(practiceView){
  studentGuide=document.createElement('section');
  studentGuide.setAttribute('aria-label','Guía y lista de cotejo del módulo seleccionado');
  studentGuide.hidden=true;
  studentGuide.innerHTML='<label>Módulo de la guía<select>'+checklist.map((_,i)=>
   '<option value="'+i+'">Módulo '+(i+1)+'</option>').join('')+'</select></label>'+
   '<div data-guide-content></div><h4>Lista de cotejo · Consulta</h4><ol></ol>';
  const moduleChoice=studentGuide.querySelector('select');
  function renderStudentGuide(){
   const index=Number(moduleChoice.value);
   studentGuide.querySelector('[data-guide-content]').innerHTML=renderObservationGuide(index);
   studentGuide.querySelector('ol').innerHTML=checklist[index].map(criterion=>'<li>'+escapeHtml(criterion)+'</li>').join('');
  }
  moduleChoice.onchange=renderStudentGuide;
  renderStudentGuide();
  body.before(studentGuide);
 }
 if(staff){
  roster.dataset.finalStudent='';
  const label=document.createElement('label');
  label.textContent='Alumno';
  label.append(roster);
  status.before(label);
  roster.onchange=()=>{
   studentFilter=roster.value||null;
   if(studentGuide)studentGuide.hidden=!studentFilter;
   if(practiceView&&snapshot){showStaffDeliveries(snapshot);return;}
   last='';
   body.replaceChildren();
   message('Consultando calificaciones…');
   load();
  };
 }
 let live=true,busy=false,last='',snapshot,selected,studentRequest;
 let initialAccess, theoryRace=0;

 function message(text) { if(live)status.textContent=text; }
 async function rpc(name,args) {
  const {data,error}=await supabase.rpc(name,args);
  if(error)throw Error(error.message||'No se pudo completar la operación.');
  return data;
 }

 async function renderStudent(units) {
  const choice=units.find(x=>x.modulo===selected&&x.disponible)||
   units.find(x=>x.disponible&&!x.aprobado)||units.find(x=>x.disponible);
  if(!choice) {
   body.textContent='Aún no hay unidades disponibles para tu cuenta.';
   return;
  }
  selected=choice.modulo;
  const token=++theoryRace;
  const e=choice.entrega;
  const pending=choice.pendientes_lectura||[];
  const blocked=!choice.aprobado&&e?.estado!=='pendiente'&&pending.length>0;
  const info=blocked?'Evaluación bloqueada. Necesitas 8 respuestas correctas y 8 lecciones revisadas.':choice.aprobado?'Unidad aprobada.':
   e?.estado==='pendiente'?'Entrega recibida. Tu instructor ya puede revisarla.':
   e?.estado==='ajustes'?'Tu instructor pidió ajustes. Puedes enviar una nueva respuesta.':
   'Responde al terminar de estudiar la unidad. Al enviar, tu entrega aparecerá en el panel del instructor.';
  body.innerHTML='<label>Unidad<select data-final-unit>'+units.map(u=>
   '<option value="'+u.modulo+'"'+(u.modulo===selected?' selected':'')+
   (u.disponible?'':' disabled')+'>Módulo '+u.modulo+(u.disponible?'':' · Bloqueado')+'</option>'
  ).join('')+'</select></label><p>'+escapeHtml(info)+'</p>'+
  (blocked?'<section class="help" data-gate aria-live="polite"><h3>'+ (8-pending.length)+' de 8 sesiones completas</h3>'+
   '<p>En cada lección, responde correctamente la prueba de lectura y pulsa «Marcar lección como revisada». Si fallaste, elige «Corregir respuesta».</p><ul>'+
   pending.map(x=>{
    const todo=[];
    if(x.prueba)todo.push(x.corregir?'Corregir la respuesta de lectura':'Responder correctamente la prueba de lectura');
    if(x.revision)todo.push('Marcar la lección como revisada');
    return '<li><strong>S'+String(x.sesion).padStart(2,'0')+'</strong> · '+todo.join(' · ')+'</li>';
   }).join('')+
   '</ul><button disabled type="button">Evaluación bloqueada</button></section>':'')+
  (e?.teoria?'<p>Calificación de conocimientos: '+formatScore(e.teoria)+'.</p>':'')+
  (e?.observacion?'<p><strong>Comentarios del instructor</strong> '+escapeHtml(e.observacion)+'</p>':'')+

  (!blocked&&!choice.aprobado&&e?.estado!=='pendiente'&&Array.isArray(choice.preguntas)?
   '<form data-final-submit><div data-theory-questions><p>Cargando preguntas de opción múltiple…</p></div>'+choice.preguntas.map((q,i)=>
    '<label>'+escapeHtml(q)+'<textarea name="r'+i+'" rows="3" minlength="3" maxlength="2000" required></textarea></label>'
   ).join('')+'<button type="submit" disabled>Entregar al instructor</button></form>':'');
  const objective=body.querySelector('[data-theory-questions]');
  if(!objective)return;
  try{
   const questions=await rpc('aula_teoria_unidad_preguntas',{p_modulo:selected});
   if(!live||token!==theoryRace)return;
   if(!Array.isArray(questions)||questions.length!==8)throw Error('El cuestionario de esta unidad no está disponible.');
   objective.innerHTML='<h3>Opción múltiple</h3>'+questions.map((q,i)=>'<fieldset><legend>'+escapeHtml(q.question)+'</legend>'+
    q.options.map((value,k)=>'<label><input type="radio" name="t'+i+'" value="'+k+'" required> '+escapeHtml(value)+'</label>').join('')+
    '</fieldset>').join('')+'<h3>Preguntas abiertas</h3>';
   objective.closest('form').querySelector('button').disabled=false;
  }catch(error){if(live&&token===theoryRace)objective.textContent=error.message;}

 }

 function renderStaff(deliveries,history=[]) {
  const count=deliveries.length;
  const description=mode==='teoria'?'<p>Consulta el puntaje que calcula el Aula al recibir la evaluación final de cada módulo.</p>':'<p>Evalúa el desempeño del alumno en el conjunto del módulo, después de que aplique lo aprendido en el taller.</p>';
  body.innerHTML=description+(count?'<p>'+count+(count===100?' (primeras 100)':'')+' entregas pendientes de revisar.</p>':'')+
   deliveries.map(d=>'<details class="resource-card" data-final-entry="'+escapeHtml(d.id)+'" data-final-alumno="'+escapeHtml(d.alumno_id)+'"><summary>'+
    escapeHtml(d.nombre)+' · Módulo '+d.modulo+'</summary>'+
    (d.teoria?'<p><strong>Calificación automática</strong> '+formatScore(d.teoria)+'.</p>':'<p>Entrega anterior sin calificación automática.</p>')+
    d.preguntas.map((q,i)=>'<p><strong>'+escapeHtml(q)+'</strong></p><p style="white-space:pre-wrap">'+escapeHtml(d.respuestas[i])+'</p>').join('')+
    (mode==='teoria'?'':('<form data-final-review="'+escapeHtml(d.id)+'"><h3>Evaluación práctica del módulo completo</h3>'+renderObservationGuide(d.modulo-1)+'<h4>Lista de cotejo</h4>'+
    checklist[d.modulo-1].map((criterion,i)=>'<label>'+escapeHtml(criterion)+'<select name="c'+i+'" required><option value="">Selecciona</option>'+practiceLevels.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('')+'</select></label>').join('')+
    '<label>Fecha, registro o referencia de la práctica observada<input name="practiceEvidence" minlength="3" maxlength="300" required></label><label>Resultado<select name="outcome" required>'+
    '<option value="">Elige el resultado</option><option value="aprobada">Aprobar unidad</option><option value="ajustes">Pedir ajustes</option>'+
    '</select></label><label data-final-confirm hidden><input type="checkbox" name="confirm"> Verifiqué los criterios de evaluación y las prácticas que aplican a esta unidad.</label>'+
    '<label>Comentarios para el alumno<textarea name="note" rows="3" minlength="3" maxlength="1000" required></textarea></label>'+
    '<button type="submit">Registrar revisión</button></form>'))+'</details>').join('')+
   (mode==='teoria'&&history.length?'<h3>Calificaciones revisadas</h3><ul>'+history.map(d=>'<li>'+escapeHtml(d.nombre)+' · Módulo '+d.modulo+' · '+(d.teoria?formatScore(d.teoria):'sin calificación automática')+' · '+(d.estado==='aprobada'?'Aprobada':'Ajustes solicitados')+'</li>').join('')+'</ul>':'');
 }

 function renderStudentGrades(grades){
  const student=grades.alumnos.find(s=>s.id===studentFilter);
  if(!student){body.textContent='Selecciona un alumno asignado.';return;}
  const statuses={pendiente:'Entregada · por revisar',aprobada:'Aprobada',ajustes:'Ajustes solicitados'};
  body.innerHTML='<h3>'+escapeHtml(student.nombre||student.correo)+'</h3><table><caption>Última evaluación de conocimientos por módulo</caption>'+
   '<thead><tr><th scope="col">Módulo</th><th scope="col">Calificación automática</th><th scope="col">Estado de la entrega</th></tr></thead><tbody>'+
   grades.modulos.map(m=>'<tr><th scope="row">Módulo '+m.modulo+'</th><td>'+
    (m.teoria?formatScore(m.teoria):'—')+'</td><td>'+escapeHtml(statuses[m.estado]||'Sin entrega en línea')+'</td></tr>').join('')+'</tbody></table>'+
   (onPractice&&grades.modulos.some(m=>m.estado==='pendiente')?'<button type="button" data-go-practice>Ir a evaluación práctica</button>':'');
 }
 function showStaffDeliveries(data){
  const deliveries=practiceView&&studentFilter?data.entregas.filter(entry=>entry.alumno_id===studentFilter):data.entregas;
  renderStaff(deliveries,data.historial);
  message(deliveries.length?'Hay entregas para revisar.':gradeView
   ?'Cuando un alumno entregue su evaluación final, aquí aparecerán sus aciertos y su porcentaje.'
   :studentFilter?'Este alumno no tiene entregas de conocimientos pendientes de evaluación práctica.':'Selecciona un alumno para consultar sus entregas pendientes.');
 }
 async function load(passive=false) {
  if(!live||busy)return;
  if(passive&&(document.hidden||body.querySelector('details[open], form[data-final-submit] textarea:focus')||
    body.querySelector('form[data-final-submit] textarea')&&Array.from(body.querySelectorAll('textarea')).some(x=>x.value)))return;
  busy=true;refresh.disabled=true;if(staff)roster.disabled=true;
  try{
   const [data,grades]=await Promise.all([
    gradeView&&studentFilter?null:rpc('aula_final_unidad_panel_docente'),
    staff?rpc('aula_calificaciones_por_alumno',{p_alumno:gradeView?studentFilter:null}):null
   ]);
   if(!live)return;
   if(grades){
    const key=JSON.stringify(grades.alumnos);
    if(key!==rosterKey){
     rosterKey=key;
     roster.innerHTML='<option value="">Todos los alumnos asignados</option>'+grades.alumnos.map(s=>
      '<option value="'+escapeHtml(s.id)+'">'+escapeHtml((s.nombre||'Alumno')+(s.correo?' · '+s.correo:''))+'</option>').join('');
     roster.value=studentFilter||'';
    }
    if(!grades.alumnos.length){
     message('Aún no tienes alumnos asignados.');
     body.replaceChildren();
     return;
    }
    if(gradeView&&studentFilter){
     const serialized=JSON.stringify(grades.modulos);
     if(serialized!==last){
      renderStudentGrades(grades);
      message('');
      last=serialized;
     }
     return;
    }
   }
   if(!staff){
    const accessible=data.unidades.filter(x=>x.disponible).length;
    if(initialAccess!==undefined&&accessible>initialAccess){
     message('Tu instructor aprobó la evaluación. Ya puedes seleccionar la siguiente unidad en Lecciones.');
     notifyModuleChange(supabase,context.id);
    }
    initialAccess=accessible;
   }
   const serialized=JSON.stringify(data);
   if(serialized!==last){
    snapshot=data;last=serialized;
    if(staff){
     showStaffDeliveries(data);
    }else renderStudent(data.unidades);
   }
  }catch(error){message(error.message)}
  finally{busy=false;if(live){refresh.disabled=false;if(staff)roster.disabled=false;}}
 }

 body.addEventListener('change',event=>{
  const target=event.target;
  if(target.matches('[data-final-unit]')){
   selected=Number(target.value);
   studentRequest=null;
   renderStudent(snapshot.unidades);
  }else if(target.name==='outcome'){
   const confirmation=target.form.querySelector('[data-final-confirm]');
   const checkbox=confirmation.querySelector('input');
   confirmation.hidden=target.value!=='aprobada';
   checkbox.required=target.value==='aprobada';
   checkbox.checked=false;
  }
 });
 body.addEventListener('click',event=>{
  if(event.target.closest('[data-go-practice]'))onPractice?.(studentFilter);
 });
 body.addEventListener('submit',async event=>{
  const form=event.target;
  if(!form.matches('[data-final-submit], [data-final-review]'))return;
  event.preventDefault();
  if(!live||busy||!form.reportValidity())return;
  const fields=new FormData(form);
  const buttons=Array.from(form.querySelectorAll('button,select,textarea,input'));
  const moduleAtSend=selected;
  const unit=body.querySelector('[data-final-unit]');
  if(unit)buttons.push(unit);
  buttons.forEach(button=>button.disabled=true);
  busy=true;
  let finished=false;
  let success='';
  try{
   if(form.matches('[data-final-review]')){
    const approve=fields.get('outcome')==='aprobada';
    if(approve&&fields.get('confirm')===null)throw Error('Confirma que revisaste los criterios de la unidad.');
    const result=await rpc('aula_final_unidad_practica',{
     p_entrega:form.dataset.finalReview,p_aprobar:approve,p_observacion:String(fields.get('note')).trim(),p_cotejo:[0,1,2].map(i=>fields.get('c'+i)),p_evidencia:fields.get('practiceEvidence'),p_criterios:checklist[snapshot.entregas.find(d=>d.id===form.dataset.finalReview).modulo-1]
    });
    success=approve?(result.modulo<8?'Unidad aprobada. El alumno puede acceder a la siguiente.':'Última unidad aprobada.'):'Se enviaron los comentarios para que el alumno corrija su entrega.';
    notifyModuleChange(supabase,result.alumno);
   }else{
    const answers=[0,1,2].map(i=>String(fields.get('r'+i)).trim());
    if(answers.some(answer=>answer.length<3))throw Error('Completa las tres respuestas.');
    const options=Array.from({length:8},(_,i)=>Number(fields.get('t'+i)));
    const key=JSON.stringify([moduleAtSend,answers,options]);
    if(!studentRequest||studentRequest.key!==key)studentRequest={key,id:crypto.randomUUID()};
    await rpc('aula_final_unidad_entregar_calificada',{p_id:studentRequest.id,p_modulo:moduleAtSend,p_respuestas:answers,p_opciones:options});
    studentRequest=null;
    success='Evaluación entregada. Ya aparece como pendiente para tu instructor.';
   }
   finished=true;
   last='';
  }catch(error){message(error.message)}
  finally{
   busy=false;
   if(live) buttons.forEach(button=>button.disabled=false);
  }
  if(finished){await load();message(success)}
 });
 const stopReading=staff?null:observeModuleChanges(supabase,id=>{
  if(live&&context.id===id&&body.querySelector('[data-gate]'))load(true);
 });
 refresh.onclick=()=>load();
 await load();
 const refreshWhenVisible=()=>{if(!document.hidden)load(true);};
 document.addEventListener('visibilitychange',refreshWhenVisible);
 window.addEventListener('focus',refreshWhenVisible);
 const timer=setInterval(()=>load(true),staff?30000:10000);
 return {destroy(){live=false;stopReading?.();clearInterval(timer);document.removeEventListener('visibilitychange',refreshWhenVisible);window.removeEventListener('focus',refreshWhenVisible);host.replaceChildren();}};
}
