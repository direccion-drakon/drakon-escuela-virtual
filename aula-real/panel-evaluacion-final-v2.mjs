import {notifyModuleChange} from './aula-eventos-v1.mjs';

const checklist=[["Organiza la estación y distingue material limpio y usado","Identifica y usa las herramientas según la actividad autorizada","Comprueba y comunica las condiciones de seguridad"],["Recibe al cliente y confirma el servicio","Describe el cabello sin inventar observaciones","Prepara la cabellera y plantea una recomendación coherente"],["Secciona y mantiene una guía","Conecta zonas en el corte básico autorizado","Comprueba simetría, largos y acabado"],["Conserva la estructura del corte clásico","Adapta la ejecución a la referencia acordada","Revisa el resultado y registra lo observado"],["Respeta la altura acordada para el fade","Comprueba la continuidad y la simetría","Revisa el acabado y corrige solo lo autorizado"],["Identifica las condiciones antes de preparar la piel","Organiza la estación y el equipo para las actividades habilitadas","Explica qué observó y qué debe quedar pendiente"],["Confirma una propuesta actual con el cliente","Aplica corte o estilizado según las actividades habilitadas","Comprueba y explica el acabado final"],["Confirma el servicio y documenta su resultado","Reacondiciona la estación según las tareas autorizadas","Organiza registros y comunica pendientes"]];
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
 if(staff&&mode==='practica'){
  const guide=document.createElement('section');
  guide.setAttribute('aria-label','Instrumentos de evaluación práctica');
  guide.innerHTML='<h3>Guía de observación y lista de cotejo</h3>'+
   '<label>Módulo<select>'+checklist.map((_,i)=>'<option value="'+i+'">Módulo '+(i+1)+'</option>').join('')+'</select></label>'+
   '<p>Observa al alumno en el taller después de que aplique lo aprendido en el módulo. Usa los criterios para valorar su desempeño en el conjunto del módulo y anota la fecha o referencia de la práctica.</p>'+
   '<h4>Criterios de la lista de cotejo</h4><ol></ol>'+
   '<h4>Cómo marcar cada criterio</h4><dl>'+practiceLevels.map(([,label,description])=>'<dt>'+label+'</dt><dd>'+description+'</dd>').join('')+'</dl>'+
   '<p>Para aprobar el módulo, los tres criterios deben quedar como Logrado. Cuando el alumno entregue su evaluación de conocimientos, abre su ficha en Entregas para evaluar y registra ahí el resultado.</p>'+
   '<h3>Entregas para evaluar</h3>';
  const moduleSelect=guide.querySelector('select');
  const criteriaList=guide.querySelector('ol');
  function showCriteria(){
   criteriaList.innerHTML=checklist[Number(moduleSelect.value)].map(criterion=>'<li>'+escapeHtml(criterion)+'</li>').join('');
  }
  moduleSelect.onchange=showCriteria;
  showCriteria();
  status.before(guide);
 }
 let studentFilter=null, rosterKey='';
 const roster=document.createElement('select');
 if(gradeView){
  const label=document.createElement('label');
  label.textContent='Alumno';
  label.append(roster);
  refresh.before(label);
  roster.onchange=()=>{
   studentFilter=roster.value||null;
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
  const info=choice.aprobado?'Unidad aprobada.':
   e?.estado==='pendiente'?'Entrega recibida. Tu instructor ya puede revisarla.':
   e?.estado==='ajustes'?'Tu instructor pidió ajustes. Puedes enviar una nueva respuesta.':
   'Responde al terminar de estudiar la unidad. Al enviar, tu entrega aparecerá en el panel del instructor.';
  body.innerHTML='<label>Unidad<select data-final-unit>'+units.map(u=>
   '<option value="'+u.modulo+'"'+(u.modulo===selected?' selected':'')+
   (u.disponible?'':' disabled')+'>Módulo '+u.modulo+(u.disponible?'':' · Bloqueado')+'</option>'
  ).join('')+'</select></label><p>'+escapeHtml(info)+'</p>'+
  (e?.teoria?'<p>Calificación de conocimientos: '+formatScore(e.teoria)+'.</p>':'')+
  (e?.observacion?'<p><strong>Comentarios del instructor</strong> '+escapeHtml(e.observacion)+'</p>':'')+

  (!choice.aprobado&&e?.estado!=='pendiente'&&Array.isArray(choice.preguntas)?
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
    (mode==='teoria'?'':('<form data-final-review="'+escapeHtml(d.id)+'"><h3>Guía de observación y lista de cotejo del módulo completo</h3>'+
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
 async function load(passive=false) {
  if(!live||busy)return;
  if(passive&&(document.hidden||body.querySelector('details[open], form[data-final-submit] textarea:focus')||
    body.querySelector('form[data-final-submit] textarea')&&Array.from(body.querySelectorAll('textarea')).some(x=>x.value)))return;
  busy=true;refresh.disabled=true;if(gradeView)roster.disabled=true;
  try{
   const [data,grades]=await Promise.all([
    gradeView&&studentFilter?null:rpc('aula_final_unidad_panel_docente'),
    gradeView?rpc('aula_calificaciones_por_alumno',{p_alumno:studentFilter}):null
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
    if(studentFilter){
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
     renderStaff(data.entregas,data.historial);
     message(data.entregas.length?'Hay entregas para revisar.':mode==='teoria'?'Cuando un alumno entregue su evaluación final, aquí aparecerán sus aciertos y su porcentaje.':'Todavía no hay entregas pendientes.');
    }else renderStudent(data.unidades);
   }
  }catch(error){message(error.message)}
  finally{busy=false;if(live){refresh.disabled=false;if(gradeView)roster.disabled=false;}}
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
 refresh.onclick=()=>load();
 await load();
 const refreshWhenVisible=()=>{if(!document.hidden)load(true);};
 document.addEventListener('visibilitychange',refreshWhenVisible);
 window.addEventListener('focus',refreshWhenVisible);
 const timer=setInterval(()=>load(true),staff?30000:10000);
 return {destroy(){live=false;clearInterval(timer);document.removeEventListener('visibilitychange',refreshWhenVisible);window.removeEventListener('focus',refreshWhenVisible);host.replaceChildren();}};
}
