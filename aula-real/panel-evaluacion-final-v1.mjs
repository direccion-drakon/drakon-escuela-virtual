import {notifyModuleChange} from './aula-eventos-v1.mjs';

const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({
 '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[char]));

export async function mountEvaluacionFinal(host, supabase, context) {
 if(!context.habilitado || !['alumno','instructor'].includes(context.rol) && !context.direccion_general) {
  host.hidden=true;
  return {destroy(){}};
 }
 const staff=context.direccion_general||context.rol==='instructor';
 host.innerHTML='<h2>'+(staff?'Evaluaciones finales por revisar':'Evaluación final por unidad')+
  '</h2><p data-final-status role="status"></p><button type="button" data-final-refresh>Actualizar</button><div data-final-body></div>';
 const status=host.querySelector('[data-final-status]');
 const refresh=host.querySelector('[data-final-refresh]');
 const body=host.querySelector('[data-final-body]');
 let live=true,busy=false,last='',snapshot,selected,studentRequest;
 let initialAccess;

 function message(text) { if(live)status.textContent=text; }
 async function rpc(name,args) {
  const {data,error}=await supabase.rpc(name,args);
  if(error)throw Error(error.message||'No se pudo completar la operación.');
  return data;
 }

 function renderStudent(units) {
  const choice=units.find(x=>x.modulo===selected&&x.disponible)||
   units.find(x=>x.disponible&&!x.aprobado)||units.find(x=>x.disponible);
  if(!choice) {
   body.textContent='Aún no hay unidades disponibles para tu cuenta.';
   return;
  }
  selected=choice.modulo;
  const e=choice.entrega;
  const info=choice.aprobado?'Unidad aprobada.':
   e?.estado==='pendiente'?'Entrega recibida. Tu instructor ya puede revisarla.':
   e?.estado==='ajustes'?'Tu instructor pidió ajustes. Puedes enviar una nueva respuesta.':
   'Responde al terminar de estudiar la unidad. Al enviar, tu entrega aparecerá en el panel del instructor.';
  body.innerHTML='<label>Unidad<select data-final-unit>'+units.map(u=>
   '<option value="'+u.modulo+'"'+(u.modulo===selected?' selected':'')+
   (u.disponible?'':' disabled')+'>Módulo '+u.modulo+(u.disponible?'':' · Bloqueado')+'</option>'
  ).join('')+'</select></label><p>'+escapeHtml(info)+'</p>'+
  (e?.observacion?'<p><strong>Comentarios del instructor</strong> '+escapeHtml(e.observacion)+'</p>':'')+
  (choice.aprobado&&choice.modulo<8?'<button type="button" data-final-reload>Actualizar acceso a las lecciones</button>':'')+
  (!choice.aprobado&&e?.estado!=='pendiente'&&Array.isArray(choice.preguntas)?
   '<form data-final-submit>'+choice.preguntas.map((q,i)=>
    '<label>'+escapeHtml(q)+'<textarea name="r'+i+'" rows="3" minlength="3" maxlength="2000" required></textarea></label>'
   ).join('')+'<button type="submit">Entregar al instructor</button></form>':'');
 }

 function renderStaff(deliveries) {
  const count=deliveries.length;
  body.innerHTML='<p>'+count+(count===100?' (primeras 100)':'')+' entregas pendientes de revisar.</p>'+
   deliveries.map(d=>'<details class="resource-card" data-final-entry="'+escapeHtml(d.id)+'"><summary>'+
    escapeHtml(d.nombre)+' · Módulo '+d.modulo+'</summary>'+
    d.preguntas.map((q,i)=>'<p><strong>'+escapeHtml(q)+'</strong></p><p style="white-space:pre-wrap">'+escapeHtml(d.respuestas[i])+'</p>').join('')+
    '<form data-final-review="'+escapeHtml(d.id)+'"><label>Resultado<select name="outcome" required>'+
    '<option value="">Elige el resultado</option><option value="aprobada">Aprobar unidad</option><option value="ajustes">Pedir ajustes</option>'+
    '</select></label><label data-final-confirm hidden><input type="checkbox" name="confirm"> Verifiqué los criterios de evaluación y las prácticas que aplican a esta unidad.</label>'+
    '<label>Comentarios para el alumno<textarea name="note" rows="3" minlength="3" maxlength="1000" required></textarea></label>'+
    '<button type="submit">Registrar revisión</button></form></details>').join('');
 }

 async function load(passive=false) {
  if(!live||busy)return;
  if(passive&&(document.hidden||body.querySelector('details[open], form[data-final-submit] textarea:focus')||
    body.querySelector('form[data-final-submit] textarea')&&Array.from(body.querySelectorAll('textarea')).some(x=>x.value)))return;
  busy=true;refresh.disabled=true;
  try{
   const data=await rpc('aula_final_unidad_panel');
   if(!live)return;
   if(!staff){
    const accessible=data.unidades.filter(x=>x.disponible).length;
    if(initialAccess!==undefined&&accessible>initialAccess){
     message('Tu instructor aprobó la evaluación. Ya tienes acceso a la siguiente unidad. Actualiza las lecciones desde el módulo aprobado.');
     notifyModuleChange(supabase,context.id);
    }
    initialAccess=accessible;
   }
   const serialized=JSON.stringify(data);
   if(serialized!==last){
    snapshot=data;last=serialized;
    if(staff){
     renderStaff(data.entregas);
     message(data.entregas.length?'Hay entregas para revisar.':'Todavía no hay entregas pendientes.');
    }else renderStudent(data.unidades);
   }
  }catch(error){message(error.message)}
  finally{busy=false;if(live)refresh.disabled=false}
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
  if(event.target.closest('[data-final-reload]'))location.reload();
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
    const result=await rpc('aula_final_unidad_revisar',{
     p_entrega:form.dataset.finalReview,p_aprobar:approve,p_observacion:String(fields.get('note')).trim()
    });
    success=approve?(result.modulo<8?'Unidad aprobada. El alumno puede acceder a la siguiente.':'Última unidad aprobada.'):'Se enviaron los comentarios para que el alumno corrija su entrega.';
    notifyModuleChange(supabase,result.alumno);
   }else{
    const answers=[0,1,2].map(i=>String(fields.get('r'+i)).trim());
    if(answers.some(answer=>answer.length<3))throw Error('Completa las tres respuestas.');
    const key=JSON.stringify([moduleAtSend,answers]);
    if(!studentRequest||studentRequest.key!==key)studentRequest={key,id:crypto.randomUUID()};
    await rpc('aula_final_unidad_entregar',{p_id:studentRequest.id,p_modulo:moduleAtSend,p_respuestas:answers});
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
 const timer=setInterval(()=>load(true),30000);
 return {destroy(){live=false;clearInterval(timer);host.replaceChildren();}};
}
