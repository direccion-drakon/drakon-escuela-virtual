// Planificador puro: no envía mensajes ni modifica saldos.
const etapas=new Map([[5,'preventivo'],[1,'proximo'],[0,'vence'],[-3,'vencido'],[-7,'alerta']]);
function dia(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error('Fecha inválida');const d=new Date(s+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==s)throw Error('Fecha inválida');return +d/86400000;}
export function planificarRecordatorios({hoy,obligaciones,pagos,alumnos,historial=[]}){
 const actual=dia(hoy), salida=[], vistos=new Set(historial.map(x=>x.clave));
 for(const o of obligaciones){
  if(o.tipo!=='mensualidad'||o.estado==='cancelada'||!o.vence)continue;
  const saldo=o.exigible-pagos.filter(p=>p.obligacionId===o.id).reduce((n,p)=>n+p.importe,0);
  if(!Number.isSafeInteger(saldo)||saldo<=0)continue;
  const etapa=etapas.get(dia(o.vence)-actual);if(!etapa)continue;
  const a=alumnos.find(x=>x.id===o.alumnoId);if(!a)continue;
  const canales=['interno',...(a.correo&&a.avisosCorreo===true?['correo']:[]),...(etapa==='alerta'?['administracion']:[])];
  for(const canal of canales){const clave=JSON.stringify([o.id,o.vence,etapa,canal]);if(vistos.has(clave))continue;vistos.add(clave);salida.push({clave,alumnoId:a.id,obligacionId:o.id,vence:o.vence,saldo,etapa,canal,estado:'pendiente'});}
 }
 return salida;
}
