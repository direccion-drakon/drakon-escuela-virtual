import {config} from './aula-real/config.mjs';
const form=document.getElementById('prerregistroAlumno'), status=document.getElementById('prerregistroEstado');
if(form)form.addEventListener('submit',async(e)=>{
 e.preventDefault();let b=form.querySelector('button');b.disabled=true;status.textContent='Enviando solicitud…';
 try{
 const r=await fetch(config.url+'/functions/v1/ingreso-alumno',{method:'POST',headers:{'Content-Type':'application/json',apikey:config.publishableKey},body:JSON.stringify({action:'prerregistrar',canal:'web',nombre:form.elements.nombre.value,correo:form.elements.correo.value})});
 const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'No se pudo registrar.');
 status.textContent='Solicitud recibida. Dirección General revisará el prerregistro. Si procede, recibirás una invitación por correo.';form.reset();
 }catch(err){status.textContent=err.message||'No se pudo conectar.'}finally{b.disabled=false}
});
