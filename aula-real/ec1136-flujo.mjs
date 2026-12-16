import {IEC,DIAGNOSTICO} from './ec1136-datos.mjs';
export const TIPO={
 ficha:'Ficha de referencia y autorización RENAP',diagnostico:'Autodiagnóstico EC1136',ercep1:'ERCEP 1 · Registro del candidato',plan:'Plan de evaluación acordado',ercep2:'ERCEP 2 · Plan de evaluación',iec:'Instrumento IEC1136 N-FO-03 v2.0',ercep3:'ERCEP 3 · Evaluación',cedula:'Cédula de evaluación',satisfaccion:'Encuesta de satisfacción',ercep4:'ERCEP 4 · Entrega del certificado'
};
export const ORDEN=[['Datos del candidato',['ficha','diagnostico','ercep1']],['Recopilación de evidencias',['plan','ercep2','iec','ercep3']],['Cierre de evaluación',['cedula','satisfaccion']]];
export function resultadoIEC(respuestas={}){
 let puntos=0;const grupos=new Set(),cumplidos=new Set();let faltan=0;
 for(const [n,,grupo,peso] of IEC){const v=respuestas[n]?.valor;grupos.add(grupo);if(!['SI','NO'].includes(v)){faltan++;continue}if(v==='SI'){cumplidos.add(grupo);puntos+=Math.max(0,peso)}else puntos+=Math.min(0,peso)}
 const sinCriterio=[...grupos].filter(g=>!cumplidos.has(g));
 return {puntos:puntos/100,faltan,sinCriterio,orientacion:faltan?'Incompleto':puntos>=9876&&!sinCriterio.length?'Cumple criterios del IEC adjunto':'No cumple criterios del IEC adjunto'};
}
const PASO={diagnostico:'Primero completa y firma la ficha y confirma la recepción del tríptico.',ercep1:'Después de responder y firmar el diagnóstico.',plan:'Después del diagnóstico firmado por candidato y responsable y de ERCEP 1.',ercep2:'Después de que el plan esté firmado por ambas partes.',iec:'Después del plan firmado y ERCEP 2.',cedula:'Después del IEC firmado por el responsable.',ercep3:'Después de recibir y firmar la cédula de evaluación.',satisfaccion:'Después de la cédula firmada y ERCEP 3.',ercep4:'Se habilita después de registrar la entrega del certificado.'};
const campos={
 ficha:[['nombre','Nombre completo'],['curp','CURP'],['nacimiento','Fecha de nacimiento','date'],['nacionalidad','Nacionalidad'],['domicilio','Domicilio'],['telefono','Teléfono'],['correo','Correo'],['escolaridad','Último grado de estudios'],['renap','Autorización voluntaria RENAP',['Sí','No']],['derechos','Recibí explicación del tríptico',['Sí','No']],['acuse','Recibí tríptico de Derechos y obligaciones de los usuarios del SNC',['Sí','No']]],
 plan:[['fecha','Fecha de evaluación','date'],['hora','Hora de evaluación','time'],['sede','Sede'],['evaluador','Evaluador'],['diagnostico','Resultado del diagnóstico'],['capacitacion','Se sugirió capacitación',['Sí','No']],['alineacion','Decisión de alineación',['Aceptó','No aceptó']],['recursos','Equipo, materiales y quién los aporta','textarea'],['actividades','Desempeños, productos y conocimientos (referencia IEC)','textarea'],['criterios','Criterios de evaluación explicados (mínimo 98.76)','textarea'],['resultados','Lugar, fecha y hora de resultados','textarea']],
 cedula:[['fecha','Fecha','date'],['mejores','Mejores prácticas','textarea'],['oportunidades','Áreas de oportunidad','textarea'],['nocubiertos','Criterios no cubiertos','textarea'],['recomendaciones','Recomendaciones','textarea'],['observaciones','Observaciones','textarea']]
};
const escala=Array.from({length:10},(_,i)=>String(i+1));
const siNo=['Sí','No'];const satisf=['Totalmente en desacuerdo','Parcialmente en desacuerdo','De acuerdo','Muy de acuerdo'];
const encuestas={
 ercep1:[['Información completa del proceso',escala],['Costos por etapas',escala],['Tríptico y explicación',escala],['Diagnóstico y recomendación',escala],['Trato respetuoso e igualitario',escala],['¿Se condicionó la evaluación a capacitación?',['Sí','No','Tomé capacitación porque no tenía conocimientos']],['Documentos y características de fotografía',escala]],
 ercep2:[['Ficha de registro y autorización RENAP',escala],['Alineación ofrecida',['Sí','No','Decidí no tomarla']],['Día, fecha y lugar acordados',siNo],['Materiales y equipo indicados',siNo],['Criterios y puntaje mínimo explicados',escala],['Copia del plan entregada',siNo]],
 ercep3:[['Puntualidad y materiales acordados',escala],['Indicaciones de campo',escala],['Indicaciones de gabinete',escala],['Imparcialidad del evaluador',escala],['Entrega de resultados acordada',escala],['Retroalimentación y reactivos no cumplidos',escala],['Tiempo de entrega de certificado',escala],['Copia de cédula entregada',siNo]],
 ercep4:[['Comunicación durante trámite',escala],['Notificación día y hora',escala],['Modalidad de entrega',['Físico','Digital','Ambos']],['Datos del certificado correctos',['Sí','No','Tiene errores']],['Entrega dentro de 90 días',['Sí','No','Otro']],['Nombre del prestador',null],['Comentario sobre el proceso',null]],
 satisfaccion:['Presentación del EC y diagnóstico sin costo','Información suficiente','Trato digno y respetuoso','¿Fue condicionada a tomar curso previo?','Plan presentado, explicado y acordado','Retroalimentación detallada','Dudas atendidas','Tiempos de entrega informados'].map(t=>[t,satisf])
};
const crear=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e};
function control(label,opts,value='',kind='text'){
 const l=crear('label',label);let i;
 if(opts){i=crear('select');i.append(new Option('Selecciona',''),...opts.map(x=>Array.isArray(x)?new Option(x[1],x[0]):new Option(x,x)));}else{i=crear(kind==='textarea'?'textarea':'input');if(kind!=='textarea')i.type=kind;i.maxLength=2000}
 i.value=value??'';i.required=true;l.append(i);return [l,i];
}
function mostrarRegistro(doc,root){const h=crear('p','Versión '+doc.version+' · SHA-256 '+doc.huella+' · '+new Date(doc.fecha).toLocaleString('es-MX'));root.append(h);for(const s of doc.firmas||[]){const p=crear('p','Firma '+s.rol+' · '+new Date(s.fecha).toLocaleString('es-MX'));root.append(p);if(s.acuerdo)root.append(crear('p','Conformidad con el juicio y comentarios: '+(s.acuerdo==='SI'?'Sí':'No')));const im=crear('img');im.src=s.trazo;im.alt='Firma manuscrita capturada';im.style.cssText='max-width:240px;background:white';root.append(im)}}
function firmaPad(root,accion,{conformidad=false}={}){
 const c=crear('canvas');c.width=600;c.height=170;c.style.cssText='width:100%;max-width:600px;height:auto;background:#fff;border:1px solid #777;touch-action:none';const ctx=c.getContext('2d');ctx.strokeStyle='#172d53';ctx.lineWidth=3;ctx.lineCap='round';let down=false,ink=false;
 const pt=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height]};
 c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);down=true;ctx.beginPath();ctx.moveTo(...pt(e))};c.onpointermove=e=>{if(down){ctx.lineTo(...pt(e));ctx.stroke();ink=true}};c.onpointerup=c.onpointercancel=()=>{down=false};
 const clear=crear('button','Borrar firma');clear.type='button';clear.onclick=()=>{ctx.clearRect(0,0,c.width,c.height);ink=false};
 const consent=crear('input');consent.type='checkbox';const label=crear('label','Confirmo que revisé esta versión y que esta firma es mía.');label.prepend(consent);
 const acuerdo=conformidad?control('Estoy de acuerdo con el juicio de evaluación y satisfecho con los comentarios emitidos.',[['SI','Sí'],['NO','No']]):null;
 if(acuerdo)root.append(acuerdo[0],crear('p','Puedes manifestar inconformidad y firmar de recepción; tu respuesta no altera el resultado del IEC.'));
 const save=crear('button','Firmar esta versión');save.type='button';save.onclick=()=>{if(!ink||!consent.checked){alert('Dibuja tu firma y confirma la declaración.');return}if(acuerdo&&!acuerdo[1].value){alert('Selecciona si estás de acuerdo con el juicio y los comentarios.');return}accion(c.toDataURL('image/png'),save,acuerdo?.[1].value)};
 root.append(crear('p','Firma manuscrita electrónica; su aceptación por CECAEML está pendiente.'),c,clear,label,save);
}
export function cargasTemporales({api,caso,status}){
 const tmp=crear('details');tmp.append(crear('summary','Cargas temporales propias sin registro'));
 const tmpList=crear('div'),revisar=crear('button','Buscar cargas temporales');revisar.type='button';tmp.append(revisar,tmpList);revisar.onclick=async()=>{tmpList.replaceChildren();revisar.disabled=true;try{
 const {data:actual,error:err}=await api.rpc('centro_ec',{op:'ver',a:caso.id,d:{}});if(err)throw Error(err.message);
 const bucket=api.storage.from('centro-ec1136');const data=[];for(let offset=0;;offset+=100){const {data:page,error}=await bucket.list(caso.id,{limit:100,offset});if(error)throw Error(error.message);data.push(...(page||[]));if(!page||page.length<100)break;}
 const registradas=new Set((actual.eventos||[]).map(e=>e.ruta));const pendientes=(data||[]).filter(e=>e.id&&!registradas.has(caso.id+'/'+e.name));
 if(!pendientes.length)tmpList.append(crear('p','Sin cargas temporales.'));
 for(const e of pendientes){const p=crear('p','Carga sin registro · '+e.name);const b=crear('button','Eliminar carga temporal');b.type='button';b.onclick=async()=>{if(!confirm('¿Eliminar esta carga temporal no registrada?'))return;b.disabled=true;const {data,error}=await bucket.remove([caso.id+'/'+e.name]);if(error||!data?.length){status.textContent=error?.message||'No se retiró la carga: puede estar registrada o haber cambiado. Actualiza la lista.';b.disabled=false}else{p.remove();status.textContent='Carga temporal retirada.'}};p.append(b);tmpList.append(p)}
 }catch(e){status.textContent=e.message}finally{revisar.disabled=false}};
 return tmp;

}
export async function montarExpediente({root,api,caso,rol,eventos=[]}){
 let docs=[],catalogo={},activo=true;const status=crear('p');status.setAttribute('role','status');
 const rpc=async(op,d={})=>{const {data,error}=await api.rpc('ce_expediente_digital',{p_op:op,p_caso:caso.id,p_datos:d});if(error)throw Error(error.message||'No disponible');return data};
 const tabs=crear('div');tabs.className='ceBar';const body=crear('section');root.replaceChildren(crear('h3','Expediente digital EC1136'),crear('p','IEC1136: mínimo 98.76 puntos y cumplimiento de al menos un reactivo por criterio. El certificado requiere dictamen y trámite.'),status,tabs,body);
 const get=async()=>{docs=await rpc('listar');if(!root.isConnected)activo=false};
 try{await get();if(['direccion','evaluador','coordinador'].includes(rol))catalogo=await rpc('catalogo')||{}}catch{status.textContent='No se pudo cargar el expediente digital. El expediente anterior permanece disponible.';return}
 if(!activo)return;
 const can=rol==='candidato';const staff=['direccion','coordinador','evaluador'].includes(rol);let selected='ficha';
 const disponible=t=>can?['ficha','diagnostico','ercep1','plan','ercep2','ercep3','iec','cedula','satisfaccion','ercep4'].includes(t):rol==='evaluador'?['diagnostico','plan','iec','cedula'].includes(t):staff;
 const editable=t=>caso.activo&&(can?['ficha','diagnostico','ercep1','ercep2','ercep3','satisfaccion','ercep4'].includes(t):t==='plan'?['direccion','coordinador','evaluador'].includes(rol):['iec','cedula'].includes(t)&&['direccion','evaluador'].includes(rol));
 function render(t){selected=t;body.replaceChildren(crear('h4',TIPO[t]));if(PASO[t])body.append(crear('p',PASO[t]));const last=docs.find(d=>d.tipo===t),v=last?.contenido||{};if(last)mostrarRegistro(last,body);const form=crear('form'),inputs={};const add=(k,l,o,kind)=>{const [box,i]=control(l,o,v[k],kind);inputs[k]=i;form.append(box);return i};
 if(t==='ficha'){const derechos=crear('button','Consultar tríptico de derechos y obligaciones');derechos.type='button';derechos.onclick=async()=>{try{const d=await rpc('derechos');if(!d)throw Error('Tríptico no disponible');const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(d),c=>c.charCodeAt(0))],{type:'application/pdf'}));const a=crear('a');a.href=url;a.download='Derechos-y-obligaciones-EC1136.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)}catch(e){status.textContent=e.message}};body.append(derechos)}
 if(t==='diagnostico'){DIAGNOSTICO.forEach(([p,opts],i)=>add(String(i+1),(i+1)+'. '+p,opts));if(last?.resultado)body.append(crear('p','Aciertos: '+last.resultado.aciertos+' / 30 · '+last.resultado.recomendacion))}
 else if(encuestas[t])encuestas[t].forEach(([p,o],i)=>add(String(i+1),p,o,o?undefined:'textarea'));
 else if(t==='iec'){
  let prev='';for(const [n,c,g,w,p] of IEC){if(g!==prev){form.append(crear('h4','Criterio '+g));prev=g}const field=crear('fieldset');field.append(crear('legend',c+' · p. '+p+' · '+(w/100)+' puntos'));if(catalogo.descripciones?.[n])field.append(crear('p',catalogo.descripciones[n]));const [l,i]=control('Cumplimiento',['SI','NO'],v[n]?.valor);const [ll,ii]=control('Observación / evidencia',null,v[n]?.nota,'textarea');ii.required=false;field.append(l,ll);form.append(field);inputs[n]=[i,ii];}
  const [l,m]=control('Reactivo 100: vía aplicada',['Campo','Gabinete'],v.via100);form.prepend(l);inputs.via100=m;
  if(catalogo.cuestionario){const ref=crear('details');ref.append(crear('summary','Anexos gráficos del instrumento'));for(const [p,src] of Object.entries(catalogo.cuestionario)){const im=crear('img');im.src=src;im.alt='Instrumento, página '+p;im.style.maxWidth='100%';ref.append(im)}form.prepend(ref)}if(last?.resultado)body.append(crear('p','Resultado registrado: '+last.resultado.puntos+' · '+last.resultado.juicio));const result=crear('p');form.prepend(result);const actualizar=()=>{let ans={};for(const [n] of IEC)ans[n]={valor:inputs[n][0].value};const r=resultadoIEC(ans);result.textContent='Puntaje provisional: '+r.puntos.toFixed(2)+' · Pendientes: '+r.faltan+' · '+r.orientacion};form.oninput=actualizar;actualizar();
 }else if(campos[t])campos[t].forEach(([k,l,z])=>add(k,l,Array.isArray(z)?z:null,typeof z==='string'?z:'text'));
 if(!editable(t)){for(const i of form.querySelectorAll('input,select,textarea'))i.disabled=true;if(!last){body.append(crear('p','Aún no hay documento disponible.'));return}}
 else{const b=crear('button','Guardar nueva versión');b.type='submit';form.append(b);form.onsubmit=async e=>{e.preventDefault();const contenido={};for(const [k,i] of Object.entries(inputs))contenido[k]=Array.isArray(i)?{valor:i[0].value,nota:i[1].value}:i.value;b.disabled=true;try{await rpc('guardar',{tipo:t,contenido,anterior:last?.id||null});await get();if(activo)render(t);status.textContent='Versión registrada.'}catch(err){status.textContent=err.message}finally{b.disabled=false}}}
 body.append(form);
 if(last&&caso.activo&&['ficha','plan','diagnostico','iec','cedula'].includes(t)&&!last.firmas?.some(f=>f.rol===rol)&&(can?['ficha','plan','diagnostico','iec','cedula'].includes(t):['direccion','evaluador'].includes(rol)&&['diagnostico','plan','iec','cedula'].includes(t))){
 firmaPad(body,async(trazo,btn,acuerdo)=>{btn.disabled=true;try{await rpc('firmar',{id:last.id,trazo,consentimiento:true,...(acuerdo?{acuerdo}:{})});await get();if(activo)render(t);status.textContent='Firma capturada en esta versión.'}catch(e){status.textContent=e.message}finally{btn.disabled=false}},{conformidad:t==='cedula'&&can});
 }
 }
 for(const t of Object.keys(TIPO).filter(disponible)){const b=crear('button',TIPO[t]);b.type='button';b.onclick=()=>render(t);tabs.append(b)}
 if(['direccion','coordinador'].includes(rol)){
 const b=crear('button','Portafolio PDF');b.type='button';tabs.append(b);
 b.onclick=()=>{
 body.replaceChildren(crear('h4','Portafolio de evidencias'),crear('p','Clasifica los anexos del expediente. El PDF reúne los registros y las firmas de las versiones vigentes; ERCEP 4 se conserva aparte.'));
 const list=crear('div'),opts=['No incluir','identidad','instrumento','complementaria','historica','reporte'],choose=[];
 for(const e of eventos.filter(e=>e.ruta&&e.tipo!=='Portafolio EC1136'&&!String(e.nota||'').startsWith('Portafolio EC1136 generado'))){
 const tipo=e.tipo||'',nota=e.nota||tipo;const [l,i]=control(tipo+' · '+nota,opts,['Identificación','Fotografía','Consentimiento','Aviso de privacidad','Contrato'].includes(tipo)?'identidad':tipo==='Evidencia'?'complementaria':tipo==='Instrumento'?'instrumento':'No incluir');i.required=false;list.append(l);choose.push({e,i});
 }
 body.append(list);
 body.append(cargasTemporales({api,caso,status}));
 const anexos=()=>choose.filter(x=>x.i.value&&x.i.value!=='No incluir').map(({e,i})=>({...e,grupo:i.value,nota:e.nota||e.tipo}));
 const preview=crear('p');body.append(preview);
 const run=async(final,btn)=>{btn.disabled=true;try{
 await get();const {generarPortafolio,faltantesPortafolio}=await import('./ec1136-portafolio.mjs');
 const a=anexos();preview.textContent=faltantesPortafolio(docs,a).join(' · ');
 const manifiesto={documentos:Object.fromEntries(docs.filter(d=>d.tipo!=='ercep4').map(d=>[d.tipo,d.id])),anexos:a.map(e=>({id:e.id,grupo:e.grupo}))};
 if(final){if(preview.textContent)throw Error('Faltan: '+preview.textContent);await rpc('validar_portafolio',manifiesto);}
 const plantillas=await rpc('plantillas');const descargar=async(ruta)=>{const {data,error}=await api.storage.from('centro-ec1136').download(ruta);if(error)throw Error(error.message);return data};
 const pdf=await generarPortafolio({caso,docs,anexos:a,plantillas,descargar,catalogo,final});
 const blob=new Blob([pdf],{type:'application/pdf'});
 if(final){if(blob.size>50*1024*1024)throw Error('El PDF supera 50 MiB; agrupa o comprime los anexos sin modificar los registros.');const id=crypto.randomUUID(),ruta=caso.id+'/'+id;const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pdf)),x=>x.toString(16).padStart(2,'0')).join('');const bucket=api.storage.from('centro-ec1136');const {error}=await bucket.upload(ruta,blob,{upsert:false,cacheControl:'0',contentType:'application/pdf'});if(error)throw Error(error.message);try{await rpc('registrar_portafolio',{...manifiesto,id,sha256})}catch(e){const cleanup=await bucket.remove([ruta]);throw Error(e.message+(cleanup.error?' · No se pudo retirar la carga temporal; informa a Dirección.':''))}}
 const url=URL.createObjectURL(blob),link=crear('a');link.href=url;link.download='DRAKON-EC1136-'+(final?'Portafolio':'Borrador')+'.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);status.textContent=final?'Portafolio generado y registrado.':'Borrador generado.';
 }catch(e){status.textContent=e.message}finally{btn.disabled=false}};
 for(const final of [false,true]){const btn=crear('button',final?'Generar y guardar portafolio':'Generar borrador PDF');btn.type='button';btn.onclick=()=>run(final,btn);body.append(btn);}
 };
 }
 render(disponible(selected)?selected:'diagnostico');
}

