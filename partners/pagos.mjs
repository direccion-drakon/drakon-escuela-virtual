import {calcularComision} from './comisiones.mjs';
// Modelo local de prueba. No constituye autorización ni persistencia.
export function registrarPago(estado, {id, obligacionId, importe}) {
 if(typeof id!=='string'||!id.trim()||!Number.isSafeInteger(importe)||importe<=0) throw Error('Pago inválido');
 const previo=estado.pagos.find(p=>p.id===id);
 if(previo){if(previo.obligacionId!==obligacionId||previo.importe!==importe)throw Error('Conflicto de idempotencia');return estado;}
 const o=estado.obligaciones.find(o=>o.id===obligacionId);
 if(!o)throw Error('Obligación inexistente');
 const confirmado=estado.pagos.filter(p=>p.obligacionId===obligacionId).reduce((s,p)=>s+p.importe,0)+importe;
 if(confirmado>o.exigible)throw Error('Excede saldo');
 const monto=calcularComision({...o,confirmado});
 const comisiones=monto&&o.asociadoId&&!estado.comisiones.some(c=>c.obligacionId===obligacionId)?[...estado.comisiones,{obligacionId,asociadoId:o.asociadoId,monto,estado:'generada'}]:estado.comisiones;
 return {...estado,pagos:[...estado.pagos,{id,obligacionId,importe}],comisiones};
}
