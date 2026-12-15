import {IEC,DIAGNOSTICO} from './ec1136-datos.mjs';
export const TIPO={
 ficha:'Ficha de referencia y autorización RENAP',diagnostico:'Autodiagnóstico EC1136',ercep1:'ERCEP 1 · Registro del candidato',plan:'Plan de evaluación acordado',ercep2:'ERCEP 2 · Plan de evaluación',iec:'Instrumento IEC1136 N-FO-03 v2.0',ercep3:'ERCEP 3 · Evaluación',cedula:'Cédula de evaluación (borrador)',satisfaccion:'Encuesta de satisfacción',ercep4:'ERCEP 4 · Entrega del certificado'
};
export const ORDEN=[['Datos del candidato',['ficha','diagnostico','ercep1']],['Recopilación de evidencias',['plan','ercep2','iec','ercep3']],['Cierre de evaluación',['cedula','satisfaccion']]];
export function resultadoIEC(respuestas={}){
 let puntos=0;const grupos=new Set(),cumplidos=new Set();let faltan=0;
 for(const [n,,grupo,peso] of IEC){const v=respuestas[n]?.valor;grupos.add(grupo);if(!['SI','NO'].includes(v)){faltan++;continue}if(v==='SI'){cumplidos.add(grupo);puntos+=Math.max(0,peso)}else puntos+=Math.min(0,peso)}
 const sinCriterio=[...grupos].filter(g=>!cumplidos.has(g));
 return {puntos:puntos/100,faltan,sinCriterio,orientacion:faltan?'Incompleto':puntos>=9876&&!sinCriterio.length?'Cumple criterios del IEC adjunto':'No cumple criterios del IEC adjunto'};
}
const campos={
 ficha:[['nombre','Nombre completo'],['curp','CURP'],['nacimiento','Fecha de nacimiento','date'],['nacionalidad','Nacionalidad'],['domicilio','Domicilio'],['telefono','Teléfono'],['correo','Correo'],['escolaridad','Último grado de estudios'],['renap','Autorización voluntaria RENAP',['Sí','No']],['derechos','Recibí explicación del tríptico',['Sí','No']]],
 plan:[['fecha','Fecha de evaluación','date'],['hora','Hora de evaluación','time'],['sede','Sede'],['evaluador','Evaluador'],['diagnostico','Resultado del diagnóstico'],['capacitacion','Se sugirió capacitación',['Sí','No']],['alineacion','Decisión de alineación',['Aceptó','No aceptó']],['recursos','Equipo, materiales y quién los aporta','textarea'],['actividades','Desempeños, productos y conocimientos (referencia IEC)','textarea'],['criterios','Criterios explicados y discrepancia de versión','textarea'],['resultados','Lugar, fecha y hora de resultados','textarea']],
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
function mostrarRegistro(doc,root){const h=crear('p','Versión '+doc.version+' · SHA-256 '+doc.huella+' · '+new Date(doc.fecha).toLocaleString('es-MX'));root.append(h);for(const s of doc.firmas||[]){const p=crear('p','Firma '+s.rol+' · '+new Date(s.fecha).toLocaleString('es-MX'));root.append(p);const im=crear('img');im.src=s.trazo;im.alt='Firma manuscrita capturada';im.style.cssText='max-width:240px;background:white';root.append(im)}}
function firmaPad(root,accion){
 const c=crear('canvas');c.width=600;c.height=170;c.style.cssText='width:100%;max-width:600px;height:auto;background:#fff;border:1px solid #777;touch-action:none';const ctx=c.getContext('2d');ctx.strokeStyle='#172d53';ctx.lineWidth=3;ctx.lineCap='round';let down=false,ink=false;
 const pt=e=>{const r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height]};
 c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);down=true;ctx.beginPath();ctx.moveTo(...pt(e))};c.onpointermove=e=>{if(down){ctx.lineTo(...pt(e));ctx.stroke();ink=true}};c.onpointerup=c.onpointercancel=()=>{down=false};
 const clear=crear('button','Borrar firma');clear.type='button';clear.onclick=()=>{ctx.clearRect(0,0,c.width,c.height);ink=false};
 const consent=crear('input');consent.type='checkbox';const label=crear('label','Confirmo que revisé esta versión y que esta firma es mía.');label.prepend(consent);
 const save=crear('button','Firmar esta versión');save.type='button';save.onclick=()=>{if(!ink||!consent.checked){alert('Dibuja tu firma y confirma la declaración.');return}accion(c.toDataURL('image/png'),save)};
 root.append(crear('p','Firma manuscrita electrónica; su aceptación por CECAEML está pendiente.'),c,clear,label,save);
}
export async function montarExpediente({root,api,caso,rol}){
 let docs=[],activo=true;const status=crear('p');status.setAttribute('role','status');
 const rpc=async(op,d={})=>{const {data,error}=await api.rpc('ce_expediente_digital',{p_op:op,p_caso:caso.id,p_datos:d});if(error)throw Error(error.message||'No disponible');return data};
 const tabs=crear('div');tabs.className='ceBar';const body=crear('section');root.replaceChildren(crear('h3','Expediente digital EC1136'),crear('p','El IEC indica 98.76; el plan histórico 94.96. Resultado solamente orientativo hasta confirmar versión con CECAEML.'),status,tabs,body);
 const get=async()=>{docs=await rpc('listar');if(!root.isConnected)activo=false};
 try{await get()}catch{status.textContent='Módulo digital aún no habilitado en la base de datos. El expediente anterior permanece disponible.';return}
 if(!activo)return;
 const can=rol==='candidato';const staff=['direccion','coordinador','evaluador'].includes(rol);let selected='ficha';
 const disponible=t=>can?['ficha','diagnostico','ercep1','plan','ercep2','ercep3','cedula','satisfaccion','ercep4'].includes(t):staff;
 const editable=t=>caso.activo&&(can?['ficha','diagnostico','ercep1','ercep2','ercep3','satisfaccion','ercep4'].includes(t):t==='plan'?['direccion','coordinador','evaluador'].includes(rol):['iec','cedula'].includes(t)&&['direccion','evaluador'].includes(rol));
 function render(t){selected=t;body.replaceChildren(crear('h4',TIPO[t]));const last=docs.find(d=>d.tipo===t),v=last?.contenido||{};if(last)mostrarRegistro(last,body);const form=crear('form'),inputs={};const add=(k,l,o,kind)=>{const [box,i]=control(l,o,v[k],kind);inputs[k]=i;form.append(box);return i};
 if(t==='diagnostico'){DIAGNOSTICO.forEach(([p,opts],i)=>add(String(i+1),(i+1)+'. '+p,opts));if(last?.resultado)body.append(crear('p','Aciertos: '+last.resultado.aciertos+' / 30 · '+last.resultado.recomendacion))}
 else if(encuestas[t])encuestas[t].forEach(([p,o],i)=>add(String(i+1),p,o,o?undefined:'textarea'));
 else if(t==='iec'){
  let prev='';for(const [n,c,g,w,p] of IEC){if(g!==prev){form.append(crear('h4','Criterio '+g));prev=g}const field=crear('fieldset');field.append(crear('legend',c+' · p. '+p+' · '+(w/100)+' puntos'));const [l,i]=control('Cumplimiento',['SI','NO'],v[n]?.valor);const [ll,ii]=control('Observación / evidencia',null,v[n]?.nota,'textarea');ii.required=false;field.append(l,ll);form.append(field);inputs[n]=[i,ii];}
  const [l,m]=control('Reactivo 100: vía aplicada',['Campo','Gabinete'],v.via100);form.prepend(l);inputs.via100=m;
  const result=crear('p');form.prepend(result);const actualizar=()=>{let ans={};for(const [n] of IEC)ans[n]={valor:inputs[n][0].value};const r=resultadoIEC(ans);result.textContent='Puntaje provisional: '+r.puntos.toFixed(2)+' · Pendientes: '+r.faltan+' · '+r.orientacion};form.oninput=actualizar;actualizar();
 }else if(campos[t])campos[t].forEach(([k,l,z])=>add(k,l,Array.isArray(z)?z:null,typeof z==='string'?z:'text'));
 if(!editable(t)){for(const i of form.querySelectorAll('input,select,textarea'))i.disabled=true;if(!last){body.append(crear('p','Aún no hay documento disponible.'));return}}
 else{const b=crear('button','Guardar nueva versión');b.type='submit';form.append(b);form.onsubmit=async e=>{e.preventDefault();const contenido={};for(const [k,i] of Object.entries(inputs))contenido[k]=Array.isArray(i)?{valor:i[0].value,nota:i[1].value}:i.value;b.disabled=true;try{await rpc('guardar',{tipo:t,contenido,anterior:last?.id||null});await get();if(activo)render(t);status.textContent='Versión registrada.'}catch(err){status.textContent=err.message}finally{b.disabled=false}}}
 body.append(form);
 if(last&&caso.activo&&['ficha','plan','diagnostico','iec','cedula'].includes(t)&&!last.firmas?.some(f=>f.rol===rol)&&(can?['ficha','plan','diagnostico','cedula'].includes(t):['direccion','evaluador'].includes(rol)&&['plan','iec','cedula'].includes(t))){
 if(t==='iec'||t==='cedula'){body.append(crear('p','Firma final bloqueada hasta validar el umbral y la versión con CECAEML.'))}else firmaPad(body,async(trazo,btn)=>{btn.disabled=true;try{await rpc('firmar',{id:last.id,trazo,consentimiento:true});await get();if(activo)render(t);status.textContent='Firma capturada en esta versión.'}catch(e){status.textContent=e.message}finally{btn.disabled=false}});
 }
 }
 for(const t of Object.keys(TIPO).filter(disponible)){const b=crear('button',TIPO[t]);b.type='button';b.onclick=()=>render(t);tabs.append(b)}
 const print=crear('button','Imprimir índice y registros en orden');print.type='button';print.onclick=()=>{const wrap=crear('section');wrap.className='ceHoja';wrap.append(crear('h1','DRAKON · Portafolio de evidencias'),crear('p',caso.nombre+' · EC1136 · CE0059-OC181-25'),crear('p','BORRADOR — anexos privados y validación de versión pendientes.'));for(const [h,types] of ORDEN){wrap.append(crear('h2',h));for(const t of types){const doc=docs.find(d=>d.tipo===t);wrap.append(crear('h3',TIPO[t]));if(doc){mostrarRegistro(doc,wrap);const pre=crear('pre',Object.entries(doc.contenido).map(([k,v])=>k+': '+(typeof v==='object'?JSON.stringify(v):v)).join('\n'));pre.style.whiteSpace='pre-wrap';wrap.append(pre)}else wrap.append(crear('p','Pendiente / no visible para este perfil'))}}wrap.append(crear('p','Los documentos de soporte, IEC impreso y evidencia complementaria se integran desde Portafolio; ERCEP 4 se conserva en seguimiento de entrega.'));document.body.append(wrap);document.body.classList.add('ceImpresion');try{window.print()}finally{wrap.remove();document.body.classList.remove('ceImpresion')}};tabs.append(print);render(selected);
}
