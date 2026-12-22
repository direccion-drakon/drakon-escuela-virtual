import {mountPanelInstructor} from './aula-real/panel-instructor-v1.mjs?v=20261212-avance';
import {mountEvaluacionFinal} from './aula-real/panel-evaluacion-final-v2.mjs?v=20261212-guia-por-alumno';
import {mountInvitaciones} from './aula-real/panel-invitaciones.mjs';
import {mountIndicaciones} from './aula-real/panel-indicaciones.mjs';
import {mountConstancias} from './aula-real/panel-constancias-v5.mjs';
import {mountLecciones} from './aula-real/panel-lecciones-v3.mjs?v=20261212-avance';
import {mountDiario} from './aula-real/panel-diario-v2.mjs?v=20261212-cierre-modulo';
import {createPasswordActions} from './aula-real/aula-password.mjs';
import {mountMateriales} from './aula-real/panel-materiales.mjs?v=20261214-drakon-s15';
import {mountCierre} from './aula-real/panel-cierre-v2.mjs?v=20261212-recuadro-historial';
import {config} from './aula-real/config.mjs';
import {mountSeguimiento} from './aula-real/panel-seguimiento-v2.mjs?v=20261212-cierre-modulo';
import {mountTrabajos} from './aula-real/panel-trabajos-v1.mjs';
import {mountPersonal} from './aula-real/panel-personal.mjs';
const accesos = new Map([
  ['alumno', 'Alumno'],
  ['instructor', 'Instructor'],
  ['administracion', 'Administración'],
]);
const acceso = new URLSearchParams(location.search).get('acceso');
const nombreAcceso = accesos.get(acceso);
if (nombreAcceso) {
  document.getElementById('tituloCuenta').textContent = 'Acceso de ' + nombreAcceso;
  document.title = nombreAcceso + ' · DRAKON';
}
const saludo=document.getElementById('saludoCuenta');
const login=document.getElementById('login'),logout=document.getElementById('logout'),status=document.getElementById('accountStatus'),personal=document.getElementById('personal'),tracking=document.getElementById('seguimiento');
const passwordForm=document.getElementById('passwordForm'),passwordMessage=document.getElementById('passwordMessage'),choosePassword=document.getElementById('choosePassword'),requestPassword=document.getElementById('requestPassword');
let passwords,passwordMode=false,changingPassword=false;
let api,agenda,components=[],generation=0,identity=null;
function clear(){agenda?.clear();if(nombreAcceso) document.getElementById('tituloCuenta').textContent='Acceso de '+nombreAcceso;saludo.hidden=true;saludo.textContent='';components.forEach(x=>x?.destroy());components=[];personal.replaceChildren();tracking.replaceChildren();personal.hidden=tracking.hidden=true}
async function refresh(){const seq=++generation;clear();login.hidden=false;logout.hidden=true;status.textContent='Verificando tu cuenta…';try{const {data,error}=await api.auth.getUser();if(seq!==generation)return;if(error||!data?.user){identity=null;choosePassword.hidden=true;passwordForm.hidden=true;status.textContent='Inicia sesión con tu cuenta del centro.';return}identity=data.user.id;document.getElementById('passwordAccount').textContent='Cuenta: '+data.user.email;choosePassword.hidden=false;const ingreso=await api.rpc('drakon_ingreso_estado');if(seq!==generation)return;if(!ingreso.error&&ingreso.data&&ingreso.data.estado!=='completa'){location.replace('ficha-inscripcion.html');return}if(passwordMode){passwordForm.hidden=false;login.hidden=true;logout.hidden=false;status.textContent='Correo verificado. Elige tu contraseña.';return}if (acceso === 'administracion') {
  const {data: perfil, error: fallo} = await api.from('perfiles')
    .select('rol, autorizado').eq('id', identity).single();
  if (seq !== generation) return;
  login.hidden = true;
  logout.hidden = false;
  if (!fallo && perfil?.rol === 'administrador' && perfil.autorizado === true) {
    location.replace('administracion.html');
    return;
  }
  status.textContent = 'Para entrar a Administración, cierra sesión e ingresa con una cuenta de administrador autorizada.';
  return;
}
const r=await api.rpc('aula_contexto');if(seq!==generation)return;logout.hidden=false;login.hidden=true;if(r.error){status.textContent=r.error.code==='PGRST202'?'Tu cuenta está verificada. La conexión del aula sigue en preparación.':'Tu cuenta todavía no tiene acceso autorizado al aula.';return}const c=r.data;
if (nombreAcceso && (c.rol !== acceso || c.direccion_general)) {
  status.textContent = 'Para entrar aquí, cierra sesión e ingresa con una cuenta de ' + nombreAcceso.toLowerCase() + '.';
  return;
}
if (nombreAcceso) document.getElementById('tituloCuenta').textContent = 'Panel de ' + nombreAcceso;
status.textContent=(c.direccion_general?'Dirección General':c.rol==='instructor'?'Instructor':'Alumno')+' · Cuenta autorizada'+(c.habilitado?'':' · Aula nueva en preparación');
const nombrePerfil=await api.from('perfiles').select('nombre_completo').eq('id',c.id).maybeSingle();
if(seq!==generation)return;
const nombre=nombrePerfil.data?.nombre_completo?.trim();
saludo.textContent='Te damos la bienvenida, '+(nombre&&nombre!=='Usuario nuevo'?nombre:data.user.email);
saludo.hidden=false;
agenda?.refresh();
if(c.rol==='alumno'&&!c.direccion_general){
 tracking.hidden=false;
 const materialsHost=document.createElement('section');tracking.append(materialsHost);const materialPanel=await mountMateriales(materialsHost,api,c);if(seq!==generation){materialPanel?.destroy();return}components.push(materialPanel);
 const trabajos=document.createElement('section');
 tracking.append(trabajos);
 components.push(mountTrabajos(trabajos,api,c.id));
}
if(c.direccion_general){personal.hidden=false;const nav=document.createElement('nav');for(const [href,nombre] of [['administracion.html','Administración'],['certificacion.html','Certificación'],['partners.html','Panel de asociados']]){const link=document.createElement('a');link.href=href;link.textContent=nombre;nav.append(link,document.createTextNode(' · '));}nav.lastChild.remove();personal.append(nav);const inviteHost=document.createElement('section');personal.append(inviteHost);const invitations=await mountInvitaciones(inviteHost,api,c);if(seq!==generation){invitations?.destroy();return}components.push(invitations);const own=document.createElement('section');personal.append(own);const component=await mountPersonal(own,api);if(seq!==generation){component?.destroy();return}components.push(component)}tracking.hidden=false;
if(c.rol==='instructor'&&!c.direccion_general){
 const panelHost=document.createElement('section');
 tracking.append(panelHost);
 const combine=(...mounts)=>async section=>{
  const mounted=[];
  let cancelled=false;
  const controller={destroy(){cancelled=true;for(const part of mounted)part?.destroy();section.replaceChildren();}};
  for(const mount of mounts){
   if(seq!==generation||cancelled)break;
   const child=document.createElement('section');
   section.append(child);
   const part=await mount(child);
   if(seq!==generation||cancelled){part?.destroy();break;}
   mounted.push(part);
  }
  return controller;
 };
 const view=await mountPanelInstructor(panelHost,[
  ['Vista del alumno',combine(
   child=>mountLecciones(child,api,c,{preview:true}),
   child=>mountMateriales(child,api,{...c,rol:'alumno',direccion_general:false}))],
  ['Guía del instructor',combine(
   child=>mountLecciones(child,api,c,{guide:true}),
   child=>mountMateriales(child,api,c),
   child=>mountIndicaciones(child,api,c))],
  ['Evaluación de conocimientos',child=>mountEvaluacionFinal(child,api,c,{mode:'teoria',onPractice:async id=>{
   const section=await view.open(3);
   section?.querySelector('[data-open-evaluation]')?.click();
   const student=section?.querySelector('[data-final-student]');
   if(student&&Array.from(student.options).some(option=>option.value===id)){
    student.value=id;
    student.dispatchEvent(new Event('change'));
   }
   const item=Array.from(section?.querySelectorAll('[data-final-alumno]')||[]).find(entry=>entry.dataset.finalAlumno===id);
   if(item){item.open=true;item.querySelector('summary')?.focus();}
  }})],
  ['Evaluación práctica del módulo',combine(
   child=>mountEvaluacionFinal(child,api,c,{mode:'practica'}),
   child=>mountCierre(child,api,{readOnly:true}),
   child=>mountSeguimiento(child,api))],
  ['Asistencia y observación del taller',child=>mountDiario(child,api,c)],
  ['Seguimiento de lecturas',child=>mountHistorialLecturas(child,api,c)]
 ]);
 if(seq!==generation){view?.destroy();return;}
 components.push(view);
 return;
}
const lessonHost=document.createElement('section');tracking.append(lessonHost);const lessons=await mountLecciones(lessonHost,api,c);if(seq!==generation){lessons?.destroy();return}components.push(lessons);const finalHost=document.createElement('section');tracking.append(finalHost);const unitFinal=await mountEvaluacionFinal(finalHost,api,c);if(seq!==generation){unitFinal?.destroy();return}components.push(unitFinal);const studentView=c.rol==='alumno'&&!c.direccion_general;const progressHost=document.createElement('section');if(!studentView)tracking.append(progressHost);const progress=await mountSeguimiento(progressHost,api);if(seq!==generation){progress?.destroy();return}components.push(progress);const closeHost=document.createElement('section');tracking.append(closeHost);const close=await mountCierre(closeHost,api);if(seq!==generation){close?.destroy();return}components.push(close);if(c.rol!=='alumno'||c.direccion_general){const materialsHost=document.createElement('section');tracking.append(materialsHost);const materialPanel=await mountMateriales(materialsHost,api,c);if(seq!==generation){materialPanel?.destroy();return}components.push(materialPanel);}const dailyHost=document.createElement('section');tracking.append(dailyHost);const dailyPanel=await mountDiario(dailyHost,api,c);if(seq!==generation){dailyPanel?.destroy();return}components.push(dailyPanel);const messageHost=document.createElement('section');tracking.append(messageHost);const messages=await mountIndicaciones(messageHost,api,c);if(seq!==generation){messages?.destroy();return}components.push(messages);const certHost=document.createElement('section');tracking.append(certHost);const certificates=await mountConstancias(certHost,api,c);if(seq!==generation){certificates?.destroy();return}components.push(certificates);if(studentView)tracking.append(progressHost);
}catch(e){if(seq===generation)status.textContent='No se pudo comprobar el acceso. Revisa tu conexión y vuelve a intentar.'}}
async function start(){try{if(!window.supabase?.createClient)throw Error('SDK no disponible');api=window.supabase.createClient(config.url,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});agenda=window.DrakonAgenda?.mount(api,document.getElementById("agendaDia"));passwords=createPasswordActions(api,location.origin);api.auth.onAuthStateChange((event,session)=>{if(event==='PASSWORD_RECOVERY'){passwordMode=true;setTimeout(()=>refresh(),0)}if(event==='SIGNED_OUT'||(identity&&session?.user?.id!==identity)){generation++;identity=null;clear();passwordMode=false;passwordForm.hidden=true;choosePassword.hidden=true;login.hidden=false;logout.hidden=true;status.textContent='Sesión cerrada.'}if(event==='USER_UPDATED'&&!changingPassword)setTimeout(()=>refresh(),0)});requestPassword.onclick=async()=>{if(!login.elements.email.reportValidity())return;requestPassword.disabled=true;passwordMessage.textContent='Enviando instrucciones a tu correo…';try{passwordMessage.textContent=await passwords.request(login.elements.email.value)}catch(e){passwordMessage.textContent=e.message}finally{requestPassword.disabled=false}};choosePassword.onclick=()=>{passwordMode=true;refresh()};document.getElementById('cancelPassword').onclick=()=>{passwordMode=false;passwordForm.reset();passwordForm.hidden=true;refresh()};passwordForm.onsubmit=async e=>{e.preventDefault();if(changingPassword||!passwordForm.reportValidity())return;changingPassword=true;passwordForm.querySelectorAll('button').forEach(x=>x.disabled=true);try{passwordMessage.textContent=await passwords.save(passwordForm.elements.newPassword.value,passwordForm.elements.confirmPassword.value);passwordForm.reset();passwordMode=false;passwordForm.hidden=true;await refresh()}catch(err){passwordMessage.textContent=err.message}finally{passwordForm.reset();changingPassword=false;passwordForm.querySelectorAll('button').forEach(x=>x.disabled=false)}};login.onsubmit=async e=>{e.preventDefault();if(!login.reportValidity())return;const button=login.querySelector('button'),password=login.elements.password;button.disabled=true;status.textContent='Entrando…';try{const {error}=await api.auth.signInWithPassword({email:login.elements.email.value.trim(),password:password.value});password.value='';if(error)status.textContent='No se pudo iniciar sesión. Revisa tu correo y contraseña.';else await refresh()}catch{status.textContent='No se pudo conectar. Inténtalo nuevamente.'}finally{password.value='';button.disabled=false}};logout.onclick=async()=>{logout.disabled=true;try{const {error}=await api.auth.signOut({scope:'local'});if(error)throw error;generation++;identity=null;clear();passwordMode=false;passwordForm.hidden=true;choosePassword.hidden=true;login.hidden=false;logout.hidden=true;status.textContent='Sesión cerrada.'}catch{status.textContent='No se pudo cerrar la sesión. Inténtalo nuevamente.'}finally{logout.disabled=false}};await refresh()}catch{status.textContent='No se pudo cargar el acceso. Recarga la página.'}}
if(document.readyState==='complete')start();else window.addEventListener('load',start,{once:true});

async function mountHistorialLecturas(host,client,ctx){
 let active=true,seq=0,rows=[],catalog=[];
 const el=(type,text)=>{const e=document.createElement(type);if(text!=null)e.textContent=text;return e};
 const status=el('p'),results=el('div'),filters=el('div'),refresh=el('button','Actualizar');
 status.setAttribute('role','status');
 filters.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr));gap:.8rem;align-items:end';
 function select(title){
  const label=el('label',title),input=el('select');
  input.style.cssText='width:100%;min-width:0';label.style.minWidth='0';label.append(input);filters.append(label);return input;
 }
 const student=select('Alumno'),module=select('Módulo'),session=select('Sesión');
 refresh.type='button';filters.append(refresh);
 host.append(el('h2','Seguimiento de lecturas'),el('p','Comprueba tu lectura · Cada reintento reduce el máximo en 10 puntos. Esta calificación es independiente de la evaluación del módulo.'),filters,status,results);
 const fmt=new Intl.DateTimeFormat('es-MX',{dateStyle:'medium',timeStyle:'medium',timeZone:'America/Mexico_City'});
 const code=n=>'S'+String(n).padStart(2,'0');
 const option=(s,t,v)=>s.add(new Option(t,String(v)));
 const stop=()=>{active=false;seq++;rows=[];host.replaceChildren()};
 const sub=client.auth.onAuthStateChange((event,s)=>{if(event==='SIGNED_OUT'||(s?.user?.id&&s.user.id!==ctx.id))stop()});
 async function rpc(name,params={}){
  const {data,error}=await client.rpc(name,params);
  if(error)throw Error('No se pudo consultar el historial. Verifica tu acceso y pulsa Actualizar.');
  return data;
 }
 function sessions(){
  session.replaceChildren();option(session,'Todas las sesiones','');
  for(const m of catalog)if(!module.value||m.modulo===+module.value)
   for(const s of m.sesiones)option(session,code(s.sesion)+' · '+s.titulo,s.sesion);
 }
 function render(){
  if(!active||!student.value)return;
  const filtered=rows.filter(x=>(!module.value||Math.ceil(x.sesion/8)===+module.value)&&(!session.value||x.sesion===+session.value));
  results.replaceChildren();
  status.textContent=filtered.length?filtered.length+(filtered.length===1?' intento registrado':' intentos registrados')+' · Más recientes primero · Hora del centro de México':'Sin intentos registrados para esta selección.';
  const titles=new Map(catalog.flatMap(m=>m.sesiones.map(s=>[s.sesion,s.titulo])));
  for(const r of filtered){
   const card=el('article'),head=el('div'),grade=el('strong',r.calificacion+'/100');
   card.className='help';card.style.cssText='padding:1rem;margin:.85rem 0;border:1px solid #aa883e70;border-radius:12px;overflow-wrap:anywhere';
   head.style.cssText='display:flex;justify-content:space-between;align-items:baseline;gap:.5rem;flex-wrap:wrap';
   head.append(el('strong','Módulo '+Math.ceil(r.sesion/8)+' · '+code(r.sesion)+' · Intento '+r.intento),grade);
   card.append(head,el('p',titles.get(r.sesion)||code(r.sesion)),el('small',fmt.format(new Date(r.creado_en))+' · Versión '+r.version),el('p',r.pregunta_texto||'Pregunta sin texto disponible'));
   const answer=el('p','Respuesta elegida · '+String.fromCharCode(65+Number(r.respuesta))+') '+(r.respuesta_texto||''));
   card.append(answer,el('strong',(r.correcta?'Correcta':'Incorrecta')+' · Máximo del intento '+r.maximo+'/100'));
   results.append(card);
  }
 }
 async function load(reload=false){
  const ticket=++seq,valid=()=>active&&ticket===seq;
  rows=[];results.replaceChildren();status.textContent='Consultando lecturas…';
  for(const e of [student,module,session,refresh])e.disabled=true;
  try{
   if(reload){
    const [list,idx]=await Promise.all([rpc('aula_alumnos'),rpc('aula_indice_lecciones')]);
    if(!valid())return;
    const sid=student.value,mid=module.value,lid=session.value;
    student.replaceChildren();for(const a of list)option(student,a.nombre,a.id);
    if(list.some(a=>a.id===sid))student.value=sid;
    catalog=idx.modulos;module.replaceChildren();option(module,'Todos los módulos','');
    for(const m of catalog)option(module,'Módulo '+m.modulo+' · '+m.titulo,m.modulo);
    module.value=mid;sessions();session.value=lid;
   }
   if(!student.value){status.textContent='Todavía no tienes alumnos asignados.';return}
   let cursor=null;const batch=[];
   do{
    const page=await rpc('aula_historial_lecturas',{p_alumno:student.value,p_antes:cursor,p_limite:100});
    if(!valid())return;
    batch.push(...page.intentos);cursor=page.siguiente;
   }while(cursor!=null);
   rows=batch;render();
  }catch(e){if(valid()){student.replaceChildren();status.textContent='No se pudo consultar el historial. Verifica tu acceso y pulsa Actualizar.'}}
  finally{if(valid()){refresh.disabled=false;for(const e of [student,module,session])e.disabled=!student.value}}
 }
 student.onchange=()=>load();module.onchange=()=>{sessions();render()};session.onchange=render;refresh.onclick=()=>load(true);
 await load(true);
 return {destroy(){stop();sub.data.subscription.unsubscribe()}};
}
