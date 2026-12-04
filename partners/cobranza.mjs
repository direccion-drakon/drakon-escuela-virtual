import {planificarRecordatorios} from './recordatorios.mjs';
export function sincronizarCobranza(estado,hoy){
 const cola=estado.recordatorios??[];
 const actualizada=cola.map(x=>{
  if(x.estado!=='pendiente')return x;
  const o=estado.obligaciones.find(o=>o.id===x.obligacionId);
  const a=estado.alumnos.find(a=>a.id===x.alumnoId);
  const saldo=o?o.exigible-estado.pagos.filter(p=>p.obligacionId===o.id).reduce((n,p)=>n+p.importe,0):0;
  if(!o||!a||o.alumnoId!==a.id||o.tipo!=='mensualidad'||o.estado==='cancelada'||o.vence!==x.vence||!Number.isSafeInteger(saldo)||saldo<=0||(x.canal==='correo'&&(!a.correo||a.avisosCorreo!==true)))return {...x,estado:'cancelado'};
  return {...x,saldo};
 });
 const nuevos=planificarRecordatorios({hoy,obligaciones:estado.obligaciones,pagos:estado.pagos,alumnos:estado.alumnos,historial:actualizada});
 return {...estado,recordatorios:[...actualizada,...nuevos]};
}
