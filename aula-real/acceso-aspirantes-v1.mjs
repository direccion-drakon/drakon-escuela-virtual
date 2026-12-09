import {config} from './config.mjs';
const api=window.supabase.createClient(config.url,config.publishableKey);
const q=id=>document.getElementById(id);
const acceso=q('acceso');
const aviso=q('aviso');
const formal=q('formal');
const etiquetas={alineacion:'Alineación',capacitacion:'Capacitación',evaluacion:'Evaluación',concluido:'Concluido'};
async function rpc(nombre,parametros){
 const {data,error}=await api.rpc(nombre,parametros);
 if(error) throw error;
 return data;
}
async function refrescar(){
 const {data}=await api.auth.getUser();
 const usuario=data?.user;
 acceso.hidden=!!usuario;
 q('salir').hidden=!usuario;
 if(formal) formal.hidden=!usuario;
 if(!q('proceso'))return;
 q('proceso').hidden=true;
 q('gestion').hidden=true;
 if(!usuario)return;
 const panel=await api.rpc('certificacion_dg_panel');
 if(!panel.error){
  q('gestion').hidden=false;
  q('interesados').replaceChildren();
  for(const persona of panel.data??[]){
   const li=document.createElement('li');
   const btn=document.createElement('button');
   btn.type='button';
   btn.textContent=persona.nombre+' · '+etiquetas[persona.etapa]+(persona.activo?' · Autorizado':' · Suspendido');
   btn.onclick=()=>{
    const form=q('guardarCert').elements;
    form.nombre.value=persona.nombre;
    form.correo.value=persona.correo;
    form.etapa.value=persona.etapa;
    form.activo.checked=persona.activo;
   };
   li.append(btn);q('interesados').append(li);
  }
  return;
 }
 const perfil=await rpc('certificacion_mi_acceso');
 if(!perfil){aviso.textContent='Dirección General aún no ha autorizado este correo para Certificación.';return;}
 q('proceso').hidden=false;
 q('bienvenida').textContent='Te damos la bienvenida, '+perfil.nombre;
 q('etapa').textContent='Etapa asignada: '+etiquetas[perfil.etapa];
}
q('salir').onclick=async()=>{await api.auth.signOut({scope:'local'});aviso.textContent='Sesión cerrada.';await refrescar();};
acceso.addEventListener('submit',async e=>{
 e.preventDefault();
 aviso.textContent='';
 const boton=e.submitter;
 const {correo,contrasena,curp}=acceso.elements;
 const cred={email:correo.value.trim(),password:contrasena.value};
 boton.disabled=true;
 try{
  const alta=boton.value==='crear';
  const {data,error}=alta?await api.auth.signUp({...cred,options:{emailRedirectTo:location.origin+location.pathname}}):await api.auth.signInWithPassword(cred);
  contrasena.value='';
  if(error)throw error;
  if(alta&&!data.session){aviso.textContent='Revisa tu correo para confirmar la cuenta. Al volver podrás continuar con tu CURP.';return;}
  if(formal&&curp?.value)formal.elements.curp.value=curp.value;
  await refrescar();
 }catch(error){aviso.textContent=error.message;}
 finally{boton.disabled=false;}
});
formal?.addEventListener('submit',async e=>{
 e.preventDefault();
 e.submitter.disabled=true;
 try{
  await rpc('completar_inscripcion_formal',{p_curp:formal.elements.curp.value.trim().toUpperCase()});
  formal.reset();formal.hidden=true;
  aviso.textContent='Inscripción enviada. Dirección General revisará tu expediente.';
 }catch(error){aviso.textContent=error.message;}
 finally{e.submitter.disabled=false;}
});
q('guardarCert')?.addEventListener('submit',async e=>{
 e.preventDefault();e.submitter.disabled=true;
 const form=e.currentTarget;
 const {nombre,correo,etapa,activo}=form.elements;
 try{
  await rpc('certificacion_dg_guardar',{p_nombre:nombre.value,p_correo:correo.value,p_etapa:etapa.value,p_activo:activo.checked});
  form.reset();await refrescar();aviso.textContent='Acceso actualizado.';
 }catch(error){aviso.textContent=error.message;}
 finally{e.submitter.disabled=false;}
});
refrescar().catch(error=>{aviso.textContent=error.message;});
