import {planificarRecordatorios} from './recordatorios.mjs';
// Adaptador de dominio: ejecutar dentro de una transacción del servidor.
export function sincronizarCobranza(estado,hoy){
 const cola=estado.recordatorios??[];
 const vigente=x=>{const o=estado.obligaciones.find(o=>o.id===x.obligacionId);return o&&o.estado!=='cancelada'&&o.vence===x.vence&&o.exigible>estado.pagos.filter(p=>p.obligacionId===o.id).reduce((n,p)=>n+p.importe,0);};
 const actualizada=cola.map(x=>x.estado==='pendiente'&&!vigente(x)?{...x,estado:'cancelado'}:x);
 const nuevos=planificarRecordatorios({hoy,obligaciones:estado.obligaciones,pagos:estado.pagos,alumnos:estado.alumnos,historial:actualizada});
 return {...estado,recordatorios:[...actualizada,...nuevos]};
}
