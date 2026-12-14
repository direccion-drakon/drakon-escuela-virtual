import {config} from './config.mjs';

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
  const usuario = data?.user;
  acceso.hidden = Boolean(usuario);
  q('salir').hidden = !usuario;
  q('proceso').hidden = true;
  q('gestion').hidden = true;
  if (!usuario) return;

  const panel = await api.rpc('certificacion_dg_panel');
  if (!panel.error) {
    expedientes = panel.data ?? [];
    mostrarExpedientes();
    q('gestion').hidden = false;
    return;
  }
  if (panel.error.code !== '42501') throw panel.error;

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
          options: {emailRedirectTo: location.origin + location.pathname},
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

refrescar().catch(() => {
  aviso.textContent = 'No se pudo comprobar el acceso a Certificación. Recarga la página.';
});
