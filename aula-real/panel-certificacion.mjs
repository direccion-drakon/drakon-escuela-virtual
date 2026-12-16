import {config} from './config.mjs';
import {montarExpediente,cargasTemporales} from './ec1136-flujo.mjs';

const api = window.supabase.createClient(config.url, config.publishableKey);
const q = id => document.getElementById(id);
const etiquetas = {
  alineacion: 'Alineación',
  capacitacion: 'Capacitación',
  evaluacion: 'Evaluación',
  concluido: 'Concluido',
};
const acceso = q('acceso');
const form = q('guardarCert');
const aviso = q('aviso');
const avisoGestion = q('avisoGestion');
let expedientes = [];

function restablecerEdicion() {
  form.reset();
  form.elements.correo.readOnly = false;
  q('tituloFormulario').textContent = 'Registrar interesado';
  q('cancelar').hidden = true;
}

function controlEC(persona,fila) {
 const abrir=document.createElement('button');
 abrir.type='button';abrir.textContent='Evidencias y evaluación';
 const zona=document.createElement('section');
 zona.hidden=true;
 fila.append(abrir,zona);
 abrir.onclick=async()=>{
 if(!zona.hidden){zona.hidden=true;zona.replaceChildren();return}
 zona.hidden=false;
 zona.innerHTML=`<h4>Expediente EC1136 · Dirección General</h4>
 <p>Registra primero la evidencia, después la evaluación y finalmente el dictamen interno. Cada corrección se agrega al historial. El dictamen interno no emite una certificación oficial.</p>
 <form hidden><label>Registro<select name="tipo"><option>Seguimiento</option><option>Evidencia</option><option>Evaluación</option><option>Dictamen interno</option></select></label>
 <label hidden>Archivo privado de hasta 10 MiB<input name="archivo" type="file" accept="image/jpeg,image/png,application/pdf"></label>
 <label hidden>Resultado<select name="resultado"><option value="">Selecciona</option><option>Cumple</option><option>Requiere refuerzo</option><option>Pendiente</option></select></label>
 <label>Descripción, criterios observados y próximos pasos<textarea name="nota" rows="4" required minlength="5" maxlength="1500" style="width:100%;box-sizing:border-box"></textarea></label>
 <button type="submit">Guardar en historial</button></form>
 <p role="status">Consultando…</p><ol></ol>`;
 const estado=zona.querySelector('p[role]'),hist=zona.querySelector('ol'),f=zona.querySelector('form'),{tipo,archivo,nota,resultado}=f.elements;
 const bucket=api.storage.from('ec1136-dg');
 const guia=document.createElement('fieldset');guia.style.minWidth='0';
 guia.innerHTML='<legend>Guía interna de observación</legend><p>Registra únicamente lo observado. Si falta evidencia, marca «Sin observar». El resultado lo determina el evaluador.</p><a href="https://www.conocer.gob.mx/contenido/publicaciones_dof/2018/EC1136.pdf" target="_blank" rel="noopener">Consultar EC1136 en CONOCER</a>';
 const puntos=[];
 for(const [grupo,criterios] of [
 ['E3574 · Preparación',['Equipo en condiciones seguras','Cuidado de herramientas','Higiene de estación y mobiliario','Desinfección de herramientas','Mesa e insumos en orden','Área de lavado lista','Presentación e higiene personal']],
 ['E3575 · Servicio',['Recepción y trato','Revisión del cabello y cuero cabelludo','Preparación para el servicio','Recomendación según rostro y preferencias','Ejecución del degradado','Trabajo de barba y bigote','Peinado y acabado','Limpieza al terminar','Resultado del corte','Acabado de barba y bigote','Explicación de la forma del rostro y cráneo','Recomendaciones de cuidado']]
 ]){
 const h=document.createElement('h4');h.textContent=grupo;guia.append(h);
 for(const nombre of criterios){
 const l=document.createElement('label'),sel=document.createElement('select');
 l.textContent=nombre;l.style.display='block';
 sel.add(new Option('Selecciona',''));for(const v of ['Cumple','Reforzar','Sin observar'])sel.add(new Option(v,v));
 l.append(sel);guia.append(l);puntos.push({nombre,sel});
 }
 }
 f.insertBefore(guia,resultado.parentElement);
 const resumen=()=>puntos.map(({nombre,sel})=>nombre+': '+sel.value).join('\n');
 let registros=[],pendiente=null;
 function ajustar(){
 const ev=tipo.value==='Evidencia',cal=['Evaluación','Dictamen interno'].includes(tipo.value);
 guia.hidden=tipo.value!=='Evaluación';
 for(const {sel} of puntos)sel.required=!guia.hidden;
 nota.maxLength=guia.hidden?1500:550;
 archivo.parentElement.hidden=!ev;archivo.required=ev;
 resultado.parentElement.hidden=!cal;resultado.required=cal;
 }
 tipo.onchange=ajustar;
 function pintar(rows){
 registros=rows;
 hist.replaceChildren();
 for(const x of rows){
 const li=document.createElement('li');
 li.style.whiteSpace='pre-wrap';
 li.textContent=[new Date(x.fecha).toLocaleString('es-MX',{timeZone:'America/Mexico_City'}),etiquetas[x.etapa],x.tipo,x.resultado].filter(Boolean).join(' · ')+'\n'+x.nota;
 if(x.ruta){
 const descargar=document.createElement('button');
 descargar.type='button';descargar.textContent='Descargar evidencia';
 descargar.onclick=async()=>{
 descargar.disabled=true;
 try{
 const {data,error}=await bucket.download(x.ruta);
 if(error||!data)throw Error();
 const a=document.createElement('a');a.href=URL.createObjectURL(data);a.download='EC1136-'+x.ruta.split('/')[1]+({ 'application/pdf':'.pdf','image/jpeg':'.jpg','image/png':'.png' }[data.type]||'');li.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }catch{estado.textContent='No se pudo descargar la evidencia.'}finally{descargar.disabled=false}
 };li.append(descargar)}
 hist.append(li);
 }
 for(const opt of tipo.options){
 const previo={'Evaluación':'Evidencia','Dictamen interno':'Evaluación'}[opt.value];
 opt.disabled=!!previo&&(!['evaluacion','concluido'].includes(persona.etapa)||!rows.some(r=>r.tipo===previo));
 }
 f.hidden=!persona.activo;ajustar();
 }
 const rpc=async d=>{
 const {data,error}=await api.rpc('ec1136_control',{a:persona.id,d});
 if(error||!Array.isArray(data))throw Error();
 return data;
 };
 try{pintar(await rpc({}));estado.textContent=persona.activo?'Registros guardados: '+registros.length:'Acceso suspendido. Solo consulta.'}
 catch{estado.textContent='No se pudo consultar. Cierra el historial y vuelve a abrirlo.';return}
 f.onsubmit=async e=>{
 e.preventDefault();
 const file=archivo.files[0],ev=tipo.value==='Evidencia';
 if(nota.value.trim().length<5){estado.textContent='Escribe al menos cinco caracteres.';return}
 if(ev&&(!file||!file.size||file.size>10485760||!archivo.accept.split(',').includes(file.type))){estado.textContent='Selecciona un PDF, JPG o PNG de hasta 10 MiB.';return}
 const texto=nota.value.trim()+(guia.hidden?'':'\n\nGuía interna EC1136 · E3574 y E3575\n'+resumen());
 if(texto.length>1500||(!guia.hidden&&nota.value.trim().length>550)){estado.textContent='Reduce la nota a 550 caracteres para guardar la guía.';return}
 if(!guia.hidden&&resultado.value==='Cumple'&&puntos.some(p=>p.sel.value!=='Cumple')){estado.textContent='Hay criterios sin observar o por reforzar. Revisa el resultado antes de guardar.';return}
 const clave=JSON.stringify([tipo.value,texto,resultado.value]);
 if(!pendiente||pendiente.clave!==clave||pendiente.file!==file)pendiente={clave,file,id:crypto.randomUUID()};
 const d={id:pendiente.id,tipo:tipo.value,nota:texto,resultado:resultado.value,etapa:persona.etapa};
 for(const campo of f.elements)campo.disabled=true;
 abrir.disabled=true;estado.textContent='Guardando…';
 try{
 if(ev&&!pendiente.subido){
 const {error}=await bucket.upload(persona.id+'/'+d.id,file,{upsert:false,cacheControl:'0',contentType:file.type});
 if(error&&String(error.statusCode)!=='409')throw Error();
 pendiente.subido=true;
 }
 const rows=await rpc(d);
 pendiente=null;f.reset();pintar(rows);estado.textContent='Registro guardado.';
 }catch{estado.textContent='No se confirmó el registro. Revisa el historial y la etapa antes de repetirlo.'}
 finally{for(const campo of f.elements)campo.disabled=false;abrir.disabled=false}
 };
 };
}
api.auth.onAuthStateChange(event=>{
 if(event==='SIGNED_OUT'){
 cerrarCE();
 expedientes=[];q('interesados').replaceChildren();q('gestion').hidden=true;q('proceso').hidden=true;restablecerEdicion();acceso.hidden=false;
 }
});

function mostrarExpedientes() {
  const busqueda = q('buscar').value.trim().toLowerCase();
  const filtro = q('filtro').value;
  const resultados = expedientes.filter(persona => {
    const coincide = (persona.nombre + ' ' + persona.correo).toLowerCase().includes(busqueda);
    return coincide && (!filtro || persona.activo === (filtro === 'activo'));
  });
  q('resultado').textContent = resultados.length
    ? 'Expedientes encontrados: ' + resultados.length
    : 'No hay expedientes que mostrar. Al registrar a un interesado podrás agregar evidencias, evaluaciones y dictámenes internos.';
  q('interesados').replaceChildren(...resultados.map(persona => {
    const fila = document.createElement('li');
    fila.textContent = [persona.nombre, persona.correo, etiquetas[persona.etapa],
      persona.activo ? 'Autorizado' : 'Suspendido'].join(' · ');
    const editar = document.createElement('button');
    editar.type = 'button';
    editar.textContent = 'Editar';
    editar.setAttribute('aria-label', 'Editar acceso de ' + persona.correo);
    editar.onclick = () => {
      const {nombre, correo, etapa, activo} = form.elements;
      nombre.value = persona.nombre;
      correo.value = persona.correo;
      correo.readOnly = true;
      etapa.value = persona.etapa;
      activo.checked = persona.activo;
      q('tituloFormulario').textContent = 'Editar interesado';
      q('cancelar').hidden = false;
      avisoGestion.textContent = '';
      nombre.focus();
    };
    fila.append(editar);controlEC(persona,fila);
    return fila;
  }));
}

async function refrescar() {
  const {data} = await api.auth.getUser();
  if(recuperando)return;
  const usuario = data?.user;
  acceso.hidden = Boolean(usuario);
  q('salir').hidden = !usuario;
  q('proceso').hidden = true;
  q('gestion').hidden = true;
  if (!usuario){cerrarCE();return}
 await abrirCE().catch(e=>{aviso.textContent=e.message;});

  const panel = await api.rpc('certificacion_dg_panel');
  if (!panel.error) {
    expedientes = panel.data ?? [];
    mostrarExpedientes();
    q('gestion').hidden = false;
    return;
  }
  if (panel.error.code !== '42501') throw panel.error;
  if(listaCE && listaCE.rol!=='candidato')return;

  const {data: perfil, error} = await api.rpc('certificacion_mi_acceso');
  if (error) throw error;
  if (!perfil) {
    aviso.textContent = 'Tu correo aún no tiene acceso activo. Contacta a Dirección General.';
    return;
  }

  q('bienvenida').textContent = 'Tu proceso, ' + perfil.nombre;
  q('etapa').textContent = 'Etapa asignada: ' + etiquetas[perfil.etapa];
  for (const paso of q('etapas').children) {
    if (paso.dataset.etapa === perfil.etapa) paso.setAttribute('aria-current', 'step');
    else paso.removeAttribute('aria-current');
  }
  q('proceso').hidden = false;
}

q('buscar').oninput = mostrarExpedientes;
q('filtro').onchange = mostrarExpedientes;
q('cancelar').onclick = () => {
  avisoGestion.textContent = '';
  restablecerEdicion();
};

q('salir').onclick = async () => {
  const salir = q('salir');
  salir.disabled = true;
  try {
    const {error} = await api.auth.signOut({scope: 'local'});
    if (error) throw error;
    q('gestion').hidden = q('proceso').hidden = true;
    expedientes = [];
    mostrarExpedientes();
    restablecerEdicion();
    avisoGestion.textContent = '';
    aviso.textContent = 'Sesión cerrada.';
    await refrescar();
  } catch {
    aviso.textContent = 'No se pudo cerrar la sesión. Inténtalo nuevamente.';
  } finally {
    salir.disabled = false;
  }
};

acceso.onsubmit = async evento => {
  evento.preventDefault();
  const botones = acceso.querySelectorAll('button');
  const {correo, contrasena} = acceso.elements;
  const credenciales = {email: correo.value.trim(), password: contrasena.value};
  const crear = evento.submitter?.value === 'crear';
  botones.forEach(boton => boton.disabled = true);
  aviso.textContent = '';
  try {
    const {data, error} = crear
      ? await api.auth.signUp({
          ...credenciales,
          options: {data:{portal:'ec1136'},emailRedirectTo: location.origin + location.pathname},
        })
      : await api.auth.signInWithPassword(credenciales);
    if (error) {
      aviso.textContent = crear
        ? 'No se pudo crear la cuenta. Si ya tienes una, inicia sesión o recupera tu contraseña.'
        : 'No se pudo iniciar sesión. Revisa tus datos y confirma tu correo.';
      return;
    }
    if (crear && !data.session) {
      aviso.textContent = 'Revisa tu correo para confirmar la cuenta. Después vuelve a Certificación para ingresar.';
      return;
    }
    await refrescar();
  } catch {
    aviso.textContent = 'No se pudo cargar el panel de Certificación. Inténtalo nuevamente.';
  } finally {
    contrasena.value = '';
    botones.forEach(boton => boton.disabled = false);
  }
};

form.onsubmit = async evento => {
  evento.preventDefault();
  const {nombre, correo, etapa, activo} = form.elements;
  const parametros = {
    p_nombre: nombre.value.trim(),
    p_correo: correo.value.trim(),
    p_etapa: etapa.value,
    p_activo: activo.checked,
  };
  const botones = form.querySelectorAll('button');
  botones.forEach(boton => boton.disabled = true);
  try {
    const {error} = await api.rpc('certificacion_dg_guardar', parametros);
    if (error) throw error;
    restablecerEdicion();
    avisoGestion.textContent = 'Acceso actualizado.';
    await abrirCE().catch(()=>{avisoGestion.textContent='Acceso guardado. Recarga la página.'});
    const panel = await api.rpc('certificacion_dg_panel');
    if (panel.error) {
      avisoGestion.textContent = 'Se guardó el acceso. Recarga la página para actualizar el listado.';
      return;
    }
    expedientes = panel.data ?? [];
    mostrarExpedientes();
  } catch {
    avisoGestion.textContent = 'No se pudo guardar el acceso. Revisa los datos e inténtalo nuevamente.';
  } finally {
    botones.forEach(boton => boton.disabled = false);
  }
};

const CE=q('centro')||document.createElement('section');
let sesionCE=0,listaCE,actualCE,datosCE,vistaCE='Ficha',linksCE=[];
const ceEsc=x=>String(x??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
const ceDinero=v=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(v/100);
const ceFecha=x=>x?new Date(x).toLocaleString('es-MX',{timeZone:'America/Mexico_City',dateStyle:'medium',timeStyle:'short'}):'Sin cita';
function fechaCampo(x){if(!x)return '';const t=Object.fromEntries(new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(x)).map(p=>[p.type,p.value]));return t.year+'-'+t.month+'-'+t.day+'T'+t.hour+':'+t.minute}
const ceRoles={direccion:'Dirección General',coordinador:'Coordinación',evaluador:'Evaluador',candidato:'Candidato'};
const ceOps=(items,val)=>items.map(it=>{const [k,t]=Array.isArray(it)?it:[it,it];return '<option value="'+ceEsc(k)+'" '+(k===val?'selected':'')+'>'+ceEsc(t)+'</option>'}).join('');
const ceCampo=(nombre,label,tipo='text',v='',extra='required')=>'<label>'+ceEsc(label)+(tipo==='area'?'<textarea rows="4" name="'+nombre+'" '+extra+'>'+ceEsc(v)+'</textarea>':'<input name="'+nombre+'" type="'+tipo+'" value="'+ceEsc(v)+'" '+extra+'>')+'</label>';
const ceSel=(name,label,items,v)=>'<label>'+label+'<select name="'+name+'" required>'+ceOps(items,v)+'</select></label>';
const ceForm=(accion,body,label)=>'<form data-ce="'+accion+'">'+body+'<button type="submit">'+label+'</button><p role="status"></p></form>';
const ceBtn=(accion,label)=>'<button type="button" data-cmd="'+ceEsc(accion)+'">'+ceEsc(label)+'</button>';
function liberarCE(){for(const url of linksCE)URL.revokeObjectURL(url);linksCE=[]}
function cerrarCE(){sesionCE++;liberarCE();CE.replaceChildren();CE.hidden=true;actualCE=datosCE=listaCE=null}
async function llamarCE(op,a=null,d={}){
 const {data,error}=await api.rpc('centro_ec',{op,a,d});
 if(error)throw Error(error.code==='23505'?'Ya existe un registro con esa referencia.':error.code==='P0002'?'El correo debe tener una cuenta confirmada.':error.code==='P0001'?error.message:'No se pudo completar la operación. Verifica el acceso y los datos.');
 return data;
}
async function abrirCE(id=null,msg=''){
 const rev=++sesionCE;liberarCE();CE.replaceChildren();CE.textContent='Actualizando expediente…';
 const l=await llamarCE('lista');if(rev!==sesionCE)return;
 const solicitado=id||new URLSearchParams(location.hash.slice(1)).get('caso');
 const a=solicitado?l.casos.find(c=>c.id===solicitado):l.casos[0];
 if(solicitado&&!a){CE.hidden=false;CE.textContent='El expediente solicitado no está disponible para esta cuenta. ';const volver=document.createElement('a');volver.href='certificacion.html';volver.textContent='Volver al Centro de Evaluación';CE.append( volver );return}
 if(a&&location.hash.startsWith('#caso='))history.replaceState(null,'',location.pathname+location.search+'#caso='+a.id);
 const data=a?await llamarCE('ver',a.id):null;if(rev!==sesionCE)return;
 listaCE=l;actualCE=a;datosCE=data;
 const dg=l.rol==='direccion',staff=dg||l.rol==='coordinador';
 CE.hidden=false;
 let html='<p class="ceTag">CENTRO DE EVALUACIÓN · '+ceRoles[l.rol]+'</p><h2>Gestión EC1136</h2><p role="status" id="ceStatus">'+ceEsc(msg)+'</p>';
 if(dg)html+='<div class="ceBar"><a href="administracion.html">Administración</a><a href="correo.html?panel=avisos">DRAKON Mail</a><a href="#gestion">Accesos y guía de observación</a></div><details><summary>Equipo del Centro de Evaluación</summary>'+l.equipo.map(e=>'<p>'+ceEsc(e.nombre+' · '+e.correo+' · '+ceRoles[e.rol])+'</p>').join('')+ceForm('equipo',ceCampo('correo','Correo confirmado','email')+ceCampo('nota','Nombre del responsable','text','','maxlength="120"')+ceSel('rol','Permiso',[['','Selecciona'],['coordinador','Coordinación'],['evaluador','Evaluador'],['quitar','Retirar acceso']]),'Actualizar equipo')+'</details>';
 if(l.rol==='coordinador')html+=ceForm('alta',ceCampo('nota','Nombre completo')+ceCampo('correo','Correo','email'),'Registrar candidato');
 if(l.rol!=='candidato'){
 html+='<details><summary>Agenda del centro · '+l.casos.filter(c=>c.cita&&c.activo).length+' citas</summary><p>Hora de Ciudad de México</p>'+l.casos.filter(c=>c.cita&&c.activo).map(c=>ceBtn('abrir:'+c.id,ceFecha(c.cita)+' · '+c.nombre+' · '+c.sede+' · '+(c.evaluador||'Sin asignar'))).join('')+'</details>';
 }
 if(l.rol!=='candidato')html+=ceVistaPrevia();
 if(!a){CE.innerHTML=html+'<p>'+(dg?'Registra al primer candidato en Gestión de interesados.':l.rol==='candidato'?'Espera la autorización del centro para ingresar a tu expediente.':'No hay candidatos asignados.')+'</p>';return}
 html+='<label>Expediente<select id="cePersona">'+ceOps(l.casos.map(c=>[c.id,c.nombre+(c.correo?' · '+c.correo:'')+(c.activo?'':' · Suspendido')]),a.id)+'</select></label><div class="ceResumen"><div><small>Etapa</small><strong>'+ceEsc(etiquetas[a.etapa])+'</strong></div><div><small>Evaluador</small><strong>'+ceEsc(a.evaluador||'Sin asignar')+'</strong></div><div><small>Cita · CDMX</small><strong>'+ceEsc(ceFecha(a.cita))+'</strong></div></div>';
 const tabs=['Ficha','Preparación','Agenda','Portafolio','Evaluación','Expediente digital',...(a.rol==='evaluador'?[]:['Pagos','Trámite']),'Historial'];
 if(!tabs.includes(vistaCE))vistaCE='Ficha';
 CE.innerHTML=html+'<div class="ceBar" id="ceTabs">'+tabs.map(t=>ceBtn('tab:'+t,t)).join('')+'</div><section id="ceBody"></section>';
 q('cePersona').onchange=ev=>{vistaCE='Ficha';abrirCE(ev.target.value).catch(e=>{CE.replaceChildren();aviso.textContent=e.message})};
 pintarCE();
}
const cePreguntas=[
 ['¿Qué verificarías antes de recibir al cliente?',['Solo el horario','Equipo, higiene e insumos de la estación','Solo el diseño final'],1,'E3574 · Comprueba la preparación completa de la estación.'],
 ['En la mesa hay insumos limpios junto a material usado. ¿Cómo lo valoras?',['Hay que separarlos y revisar la higiene','Es suficiente que estén ordenados','Se revisa al final del día'],0,'E3574 · El orden también exige separar lo usado.'],
 ['¿Qué evidencia muestra la preparación de la estación?',['La agenda semanal','Un recibo de pago','La mesa preparada y la verificación del equipo'],2,'E3574 · Documenta el resultado y el proceso.'],
 ['¿Qué conviene aclarar al recibir una foto de referencia?',['Cuánto largo y volumen quiere conservar la persona','Solo el precio','La marca de la cámara'],0,'E3575 · Escucha las preferencias antes de acordar el servicio.'],
 ['¿Qué revisarías antes de recomendar un corte?',['Solo la tendencia','La forma del rostro, el cabello y el resultado deseado','El horario de salida'],1,'E3575 · Adapta la recomendación a cada cliente.'],
 ['¿Qué permite valorar un degradado al terminar?',['El tiempo empleado','La cantidad de productos','La transición y el equilibrio desde varias vistas'],2,'E3575 · Contrasta el acabado con el acuerdo inicial.'],
 ['¿Cómo compruebas el resultado del arreglo de barba?',['Comparando la forma y el largo con lo solicitado','Contando los insumos','Revisando la agenda'],0,'E3575 · Verifica el resultado acordado.'],
 ['¿Cómo cierras el servicio?',['Guardando todo inmediatamente','Confirmando el resultado y reacondicionando la estación','Pasando a la siguiente cita sin revisar'],1,'E3575 · Incluye el cierre y la preparación para el siguiente servicio.']
];
function ceManual(){
 return '<h3>Manual del candidato · EC1136</h3><p>Este recorrido admite candidatos con experiencia previa. No requiere inscripción al curso de barbería. El diagnóstico orienta tu preparación y no determina tu certificación.</p><h4>1 · Prepara tu expediente</h4><p>Comprueba con el centro los documentos que corresponden a tu trámite. Revisa el aviso de privacidad antes de entregar datos. Agrega los archivos autorizados en Portafolio y revisa tu cita y el plan de evaluación en Agenda.</p><h4>2 · E3574 · Estación de trabajo</h4><p>Repasa la revisión del equipo, el mantenimiento conforme a sus indicaciones, la higiene y desinfección, y la preparación de la mesa y la zona de lavado. Distingue qué se observa durante el proceso y qué puede comprobarse al terminar.</p><p>Ejercicio. Dibuja tu estación e identifica dónde colocarías insumos limpios, equipo y material usado. Explica qué señal te impediría empezar.</p><h4>3 · E3575 · Atención y servicio</h4><p>Practica cómo consultar las expectativas del cliente, observar la cabellera y explicar una propuesta de corte, barba y bigote. Repasa cómo comprobar la transición del degradado, el acabado y el estilizado. Al cierre, contrasta el resultado con lo acordado y revisa el acondicionamiento de la estación.</p><p>Ejercicio. Dos clientes muestran la misma referencia y tienen texturas distintas. Describe qué adaptarías para cada uno y cómo comprobarías el resultado.</p><h4>4 · El día de la evaluación</h4><p>Confirma hora, sede, evaluador y evidencias solicitadas. Presenta solo materiales propios y autorizados. Al concluir, consulta la retroalimentación y registra tus dudas. El organismo correspondiente determina la emisión del certificado.</p><a href="https://www.conocer.gob.mx/contenido/publicaciones_dof/2018/EC1136.pdf" target="_blank" rel="noopener">Consultar estándar EC1136 · CONOCER</a>'+ceBtn('manual','Imprimir manual');
}
function pintarCE(){
 liberarCE();
 const a=actualCE,{ficha:f,eventos:ev}=datosCE,dg=a.rol==='direccion',staff=dg||a.rol==='coordinador',can=a.rol==='candidato';
 const mostrar=xs=>xs.map(e=>{
 const ok=ev.some(v=>v.tipo==='Acuse'&&v.ref===e.id);
 return '<article><strong>'+ceEsc(e.tipo)+'</strong><small>'+ceEsc(ceFecha(e.fecha)+' · '+e.responsable)+'</small><p style="white-space:pre-wrap">'+ceEsc(e.nota)+'</p>'+(e.importe?'<p>'+ceDinero(e.importe)+' · EC-'+ceEsc(e.id)+'</p>':'')+(e.ref&&e.tipo!=='Acuse'?'<p>Referencia · '+ceEsc(e.ref)+'</p>':'')+(e.ruta?ceBtn('archivo:'+e.id,'Abrir archivo privado'):'')+(['Pago','Cédula','Plan','Retroalimentación'].includes(e.tipo)?ceBtn('print:'+e.id,e.tipo==='Pago'?'Imprimir recibo':'Imprimir registro'):'')+(ok?'<small>Recepción confirmada</small>':can&&['Plan','Cédula','Certificado','Contrato','Consentimiento','Aviso de privacidad'].includes(e.tipo)?ceBtn('acuse:'+e.id,'Confirmar recepción'):'')+(staff&&e.notificar?'<small>DRAKON Mail · '+ceEsc(e.envio||'Pendiente de envío o confirmación del correo')+'</small>':'')+'</article>';
 }).join('')||'<p>No hay registros en esta sección.</p>';
 const seccion=types=>mostrar(ev.filter(e=>types.includes(e.tipo)));
 let s='<h3>'+ceEsc(vistaCE)+'</h3>';
 if(vistaCE==='Ficha'){
 s+='<p>'+ceEsc(a.nombre)+' · '+ceEsc(a.correo||'EC1136')+'</p>'+ceBtn('imprimir','Imprimir ficha');
 if(staff)s+=ceForm('etapa',ceSel('etapa','Etapa asignada',Object.entries(etiquetas),a.etapa),'Guardar etapa');
 if(can||staff)s+='<p>Consulta el aviso de privacidad del centro antes de registrar datos personales.</p>'+ceForm('ficha',ceCampo('curp','CURP','text',f.curp,'maxlength="18" minlength="18"')+ceCampo('telefono','Teléfono a diez dígitos','tel',f.telefono,'pattern="[0-9]{10}"')+(can?'<label><input name="avisos" type="checkbox" '+(f.avisos?'checked':'')+'> Recibir avisos de citas, pagos y actualizaciones por DRAKON Mail en mi correo confirmado.</label>':'<p>Avisos por correo · '+(f.avisos?'Autorizados':'Sin autorización del candidato')+'</p>'),'Guardar ficha');
 s+=seccion(['Identificación','Fotografía','Contrato','Consentimiento','Documento firmado','Aviso de privacidad']);
 }
 if(vistaCE==='Preparación'){
 s+='<div id="ceManual">'+ceManual()+'</div>'+seccion(['Manual','Material','Video']);
 if(can)for(const [tipo,items] of [['Diagnóstico',cePreguntas.slice(0,4)],['Simulador',cePreguntas]]){
 s+='<details><summary>'+tipo+' de práctica</summary>'+ceForm('estudio','<input type="hidden" name="tipo" value="'+tipo+'">'+items.map(([preg,opts],i)=>ceSel('q'+i,(i+1)+'. '+preg,[['','Selecciona'],...opts.map((z,j)=>[String(j),z])])).join(''),'Revisar y registrar intento')+'</details>';
 }
 s+=seccion(['Diagnóstico','Simulador']);
 }
 if(vistaCE==='Agenda'){
 s+='<p>'+ceEsc(a.sede||'Sede por confirmar')+'</p><p style="white-space:pre-wrap">'+ceEsc(f.plan||'Plan por definir')+'</p>';
 if(staff)s+=ceForm('agenda','<label>Evaluador<select name="evaluador">'+ceOps([['','Sin asignar'],...listaCE.equipo.filter(e=>e.rol==='evaluador').map(e=>[e.id,e.nombre])],f.evaluador)+'</select></label>'+ceCampo('cita','Fecha y hora de Ciudad de México','datetime-local',fechaCampo(f.cita),'')+ceCampo('sede','Sede','text',f.sede,'maxlength="120"')+ceCampo('nota','Plan · actividades, recursos, evidencias y acuerdos','area',f.plan,'required maxlength="2000"'),'Guardar plan y cita');
 if(a.cita)s+=ceBtn('ics','Descargar cita para calendario');
 s+=seccion(['Plan']);
 }
 if(vistaCE==='Portafolio'){
 let tipos=staff?['Aviso de privacidad','Identificación','Fotografía','Contrato','Consentimiento','Documento firmado','Manual','Material','Video','Instrumento','Evidencia','Plan','Cédula','Certificado']:can?['Identificación','Fotografía','Documento firmado','Evidencia']:['Evidencia','Cédula'];
 s+='<p>El acuse confirma la recepción. Para incorporar una firma, descarga el documento autorizado y carga el ejemplar firmado. Los instrumentos son de consulta restringida al equipo autorizado.</p>'+ceForm('archivo',ceSel('tipo','Documento',[['','Selecciona'],...tipos])+ceCampo('nota','Descripción y versión','text','','required maxlength="180"')+ceCampo('doc','PDF, JPG, PNG, MP4 o WebM · hasta 50 MiB','file','','required accept="application/pdf,image/jpeg,image/png,video/mp4,video/webm"'),'Agregar al portafolio')+mostrar(ev.filter(e=>e.ruta));
 }
 if(vistaCE==='Evaluación'){
 s+='<p>La cédula interna documenta el seguimiento. La evaluación oficial debe aplicar el instrumento autorizado por el organismo.</p>';
 if(!can)s+=ceForm('nota',ceSel('tipo','Registro',['Retroalimentación','Cédula'])+ceSel('elemento','Elemento',['E3574','E3575','E3574 y E3575'])+ceSel('resultado','Valoración interna',['Pendiente','Requiere refuerzo','Cumple'])+'<div data-guia hidden></div>'+ceCampo('nota','Observaciones y evidencia revisada','area','','required minlength="5" maxlength="650"')+ceCampo('mejora','Acuerdos y próximos pasos','area','','required maxlength="600"'),'Publicar en expediente');
 s+=seccion(['Instrumento','Evidencia','Retroalimentación','Cédula']);
 }
 if(vistaCE==='Pagos'){
 s+='<h4>Total registrado · '+ceDinero(ev.reduce((z,e)=>z+(e.importe||0),0))+'</h4>';
 if(dg)s+=ceForm('pago',ceSel('nota','Concepto',['Alineación','Evaluación','Certificación'])+ceCampo('importe','Importe recibido en MXN','number','','required min="0.01" max="9999999.99" step="0.01"')+ceCampo('ref','Referencia única de cobro','text','','required maxlength="100"'),'Registrar ingreso en contabilidad');
 s+=seccion(['Pago']);
 }
 if(vistaCE==='Trámite'){
 s+='<p>'+ceEsc(f.tramite||'Sin trámite registrado')+' · '+ceEsc(f.folio||'Sin folio')+'</p>';
 if(staff)s+=ceForm('tramite',ceSel('nota','Estado ante el organismo',['En preparación','Enviado al organismo','Con observaciones','En revisión','Certificado recibido','Entregado'],f.tramite)+ceCampo('ref','Referencia o folio emitido por el organismo','text',f.folio,'maxlength="140"'),'Registrar seguimiento');
 s+=seccion(['Certificado','Trámite','Acuse']);
 }
 if(vistaCE==='Historial')s+=mostrar(ev);
 q('ceBody').innerHTML=s;
 if(vistaCE==='Portafolio')q('ceBody').append(cargasTemporales({api,caso:a,status:q('ceStatus')}));
 if(vistaCE==='Expediente digital'){const root=document.createElement('div');q('ceBody').append(root);montarExpediente({root,api,caso:a,rol:a.rol,eventos:ev}).catch(()=>{root.textContent='No se pudo cargar el expediente digital.'})}
 const obs=q('ceBody').querySelector('form[data-ce="nota"]');
 if(obs)obs.elements.tipo.onchange=()=>{const box=obs.querySelector('[data-guia]');box.hidden=obs.elements.tipo.value!=='Cédula';box.innerHTML=box.hidden?'':guiaEvaluador();obs.elements.mejora.maxLength=box.hidden?600:300};
 for(const el of q('ceTabs').children)el.setAttribute('aria-pressed',String(el.dataset.cmd==='tab:'+vistaCE));
 if(!a.activo)q('ceBody').querySelectorAll('form').forEach(f=>f.remove());
}
function cePrint(e){
 const a=actualCE||{nombre:'Preparación EC1136'},f=datosCE?.ficha||{};
 const wrap=document.createElement('section');wrap.className='ceHoja';
 wrap.innerHTML='<h1>DRAKON · Centro de Evaluación</h1><p>EC1136 · Prestación de servicios de barbería</p>'+
 (e&&e!=='manual'?'<h2>'+ceEsc(e.tipo==='Pago'?'Recibo interno de pago':e.tipo)+'</h2><p>EC-'+ceEsc(e.id)+'</p><p>'+ceEsc(a.nombre)+'</p><p>'+ceEsc(ceFecha(e.fecha))+' · '+ceEsc(e.responsable)+'</p><p style="white-space:pre-wrap">'+ceEsc(e.nota)+'</p>'+(e.importe?'<h2>'+ceDinero(e.importe)+' MXN</h2><p>Referencia · '+ceEsc(e.ref)+'</p><p>Comprobante interno sin efectos fiscales.</p>':'<p>Registro interno del Centro de Evaluación.</p>'):'<h2>'+ceEsc(a.nombre)+'</h2>'+((vistaCE==='Preparación'||!actualCE||e==='manual')?ceManual():'<p>Ficha de registro · '+ceEsc(a.id)+'</p><p>'+ceEsc([f.curp,f.telefono,a.correo].filter(Boolean).join(' · '))+'</p><p>'+ceEsc(etiquetas[a.etapa])+'</p><p>Evaluador · '+ceEsc(a.evaluador||'Por asignar')+'</p><p>'+ceEsc(ceFecha(a.cita))+'</p>'))+'<p style="margin-top:4rem">_______________________ &nbsp; &nbsp; _______________________</p><p>Candidato &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; &nbsp; Responsable del centro</p>';
 document.body.append(wrap);document.body.classList.add('ceImpresion');
 try{window.print()}finally{document.body.classList.remove('ceImpresion');wrap.remove()}
}
function ceDescargar(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
CE.onclick=async ev=>{
 const btn=ev.target.closest('[data-cmd]');if(!btn)return;
 const [op,k]=btn.dataset.cmd.split(':'),a=actualCE,rev=sesionCE;
 const item=datosCE?.eventos.find(x=>x.id===k);
 try{
 if(op==='tab'){vistaCE=k;q('ceStatus').textContent='';pintarCE()}
 if(op==='abrir'){vistaCE='Agenda';await abrirCE(k)}
 if(op==='manual')cePrint('manual');
 if(op==='print'||op==='imprimir')cePrint(item);
 if(op==='acuse'&&confirm('¿Confirmas que recibiste este documento? El acuse no sustituye la firma.')){
 await llamarCE('acuse',a.id,{ref:k,id:crypto.randomUUID()});if(rev===sesionCE)await abrirCE(a.id,'Recepción confirmada.');
 }
 if(op==='ics'){
 const dt=t=>new Date(t).toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';
 const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//DRAKON//EC1136//ES','BEGIN:VEVENT','UID:'+a.id+'@drakon.com.mx','DTSTAMP:'+dt(Date.now()),'DTSTART:'+dt(a.cita),'SUMMARY:Cita EC1136 DRAKON','LOCATION:'+String(a.sede||'').replace(/[\r\n,;\\]/g,' '),'END:VEVENT','END:VCALENDAR',''].join('\r\n');
 ceDescargar(new Blob([ics],{type:'text/calendar'}),'DRAKON-EC1136.ics');
 }
 if(op==='archivo'){
 btn.disabled=true;const {data,error}=await api.storage.from('centro-ec1136').download(item.ruta);
 if(rev!==sesionCE||!btn.isConnected)return;
 if(error||!data)throw Error('Archivo no disponible.');
 if(data.type.startsWith('video/')){
 const player=document.createElement('video');player.controls=true;player.style.width='100%';player.src=URL.createObjectURL(data);linksCE.push(player.src);btn.replaceWith(player)
 }else ceDescargar(data,'EC1136-'+item.id+({'application/pdf':'.pdf','image/png':'.png','image/jpeg':'.jpg'}[data.type]||''));
 }
 }catch(e){if(q('ceStatus'))q('ceStatus').textContent=e.message}
 finally{btn.disabled=false}
};
CE.onsubmit=async ev=>{
 ev.preventDefault();const f=ev.target;const op=f.dataset.ce;if(!op||f.dataset.busy)return;
 const a=actualCE?.id||null,rev=sesionCE,d=Object.fromEntries(new FormData(f)),status=f.querySelector('[role=status]');
 if(op==='pago'&&!confirm('¿Confirmas el cobro de '+ceDinero(Math.round(Number(d.importe)*100))+' por '+d.nota+' de '+actualCE.nombre+'? Se registrará en contabilidad.'))return;
 if(op==='equipo'&&!confirm('¿Actualizar los permisos de '+d.correo+' a '+d.rol+'?'))return;
 if(op==='ficha')d.avisos=!!d.avisos;
 if(op==='pago')d.centavos=Math.round(Number(d.importe)*100);
 if(op==='nota')d.nota=[d.elemento,d.resultado,d.nota,'Acuerdos · '+d.mejora].join('\n');
 if(op==='estudio'){
 const preguntas=cePreguntas.slice(0,d.tipo==='Diagnóstico'?4:8);
 const pendientes=preguntas.filter((x,i)=>Number(d['q'+i])!==x[2]);
 d.nota='Aciertos '+(preguntas.length-pendientes.length)+' de '+preguntas.length+' · Práctica interna.\n'+(pendientes.map(x=>x[3]).join('\n')||'Repaso completo.');
 }
 if(op==='nota'&&d.tipo==='Cédula'){
 const filas=matrizCE.flatMap(([grupo,criterios],i)=>criterios.map((texto,j)=>[texto,d['e'+i+'_'+j]]));
 if(d.resultado==='Cumple'&&filas.some(([,v])=>v!=='Cumple')){status.textContent='Revisa los criterios pendientes antes de marcar Cumple.';return}
 d.nota+='\n'+filas.map(([k,v])=>k+' · '+v).join('\n');
 if(d.nota.length>2000){status.textContent='Acorta las observaciones para guardar la guía.';return}
 }
 const doc=op==='archivo'?f.elements.doc.files[0]:d.doc;delete d.doc;
 const forma=JSON.stringify(d);
 if(!f.envio||f.envio.forma!==forma||f.envio.doc!==doc)f.envio={forma,doc,id:crypto.randomUUID()};
 d.id=f.envio.id;
 f.dataset.busy='1';status.textContent='Guardando…';
 for(const el of CE.querySelectorAll('button,select,input,textarea'))el.disabled=true;
 try{
 if(op==='archivo'&&!f.envio.cargado){
 if(!doc?.size||doc.size>52428800||!f.elements.doc.accept.split(',').includes(doc.type))throw Error('Revisa el formato y el límite de 50 MiB.');
 if((d.tipo==='Video'&&!doc.type.startsWith('video/'))||(d.tipo==='Fotografía'&&!doc.type.startsWith('image/'))||(doc.type.startsWith('video/')&&!['Video','Evidencia'].includes(d.tipo)))throw Error('El formato no corresponde al tipo de documento.');
 const {error}=await api.storage.from('centro-ec1136').upload(a+'/'+d.id,doc,{upsert:false,cacheControl:'0',contentType:doc.type});
 if(error&&String(error.statusCode)!=='409')throw Error('No se pudo cargar el archivo.');f.envio.cargado=true;
 }
 await llamarCE(op,a,d);
 if(rev!==sesionCE)return;
 if(op==='etapa'&&listaCE.rol==='direccion'){const p=await api.rpc('certificacion_dg_panel');if(!p.error){expedientes=p.data;mostrarExpedientes();restablecerEdicion()}}
 await abrirCE(a,op==='estudio'?d.nota:'Registro guardado.');
 }catch(e){status.textContent=e.message+(op==='archivo'&&f.envio.cargado?' · Reintenta sin cambiar los datos o retira la carga temporal propia si abandonas el registro.':'')}
 finally{delete f.dataset.busy;if(f.isConnected)for(const el of CE.querySelectorAll('button,select,input,textarea'))el.disabled=false}
};

let recuperando=false;
api.auth.onAuthStateChange(event=>{
 if(event==='PASSWORD_RECOVERY'&&q('ceClave')){
 recuperando=true;cerrarCE();q('gestion').hidden=q('proceso').hidden=acceso.hidden=true;q('ceClave').hidden=false;q('salir').hidden=false;
 }
 if(event==='SIGNED_OUT'&&q('ceClave')){recuperando=false;q('ceClave').reset();q('ceClave').hidden=true}
});
if(q('ceRecuperar'))q('ceRecuperar').onclick=async ev=>{
 const correo=acceso.elements.correo;
 if(!correo.reportValidity())return;
 ev.target.disabled=true;
 try{
 const {error}=await api.auth.resetPasswordForEmail(correo.value.trim(),{redirectTo:location.origin+location.pathname});
 if(error)throw error;aviso.textContent='Si la cuenta existe, recibirás un enlace para cambiar tu contraseña.';
 }catch{aviso.textContent='No se pudo solicitar la recuperación. Inténtalo más tarde.'}finally{ev.target.disabled=false}
};
if(q('ceClave'))q('ceClave').onsubmit=async ev=>{
 ev.preventDefault();const f=ev.target;
 if(!recuperando||f.elements.nueva.value!==f.elements.otra.value){aviso.textContent='Comprueba que las contraseñas coincidan.';return}
 const b=f.querySelector('button');b.disabled=true;
 try{const {error}=await api.auth.updateUser({password:f.elements.nueva.value});if(error)throw error;
 f.reset();f.hidden=true;recuperando=false;aviso.textContent='Contraseña actualizada.';await refrescar()
 }catch{aviso.textContent='No se pudo guardar la contraseña. Verifica el enlace y vuelve a intentarlo.'}finally{b.disabled=false}
};
const matrizCE=[["E3574 · Preparación",["Equipo en condiciones seguras","Cuidado de herramientas","Higiene de estación y mobiliario","Desinfección de herramientas","Mesa e insumos en orden","Área de lavado lista","Presentación e higiene personal"]],["E3575 · Servicio",["Recepción y trato","Revisión del cabello y cuero cabelludo","Preparación para el servicio","Recomendación según rostro y preferencias","Ejecución del degradado","Trabajo de barba y bigote","Peinado y acabado","Limpieza al terminar","Resultado del corte","Acabado de barba y bigote","Explicación de la forma del rostro y cráneo","Recomendaciones de cuidado"]]];
function guiaEvaluador(){return '<fieldset style="min-width:0"><legend>Guía de observación interna · 19 criterios</legend>'+matrizCE.map(([grupo,criterios],i)=>'<h4>'+grupo+'</h4>'+criterios.map((texto,j)=>ceSel('e'+i+'_'+j,texto,[['','Selecciona'],'Cumple','Reforzar','Sin observar'])).join('')).join('')+'</fieldset>'}
function ceVistaPrevia(){
 return '<details><summary>Revisar manual y simulador de preparación</summary>'+ceManual()+'<h3>Simulador · Vista del equipo</h3>'+cePreguntas.map(([preg,opts,k,exp],i)=>'<details><summary>'+String(i+1)+'. '+ceEsc(preg)+'</summary><p>'+ceEsc(opts[k])+'</p><p>'+ceEsc(exp)+'</p></details>').join('')+'</details>';
}
refrescar().catch(() => {
  aviso.textContent = 'No se pudo comprobar el acceso a Certificación. Recarga la página.';
});
