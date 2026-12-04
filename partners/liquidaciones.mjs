// Modelo local de liquidaciones. No autentica usuarios ni transfiere dinero.
export function prepararLiquidacion(estado,{id,asociadoId,periodo,partidas}){
 if(!id||!asociadoId||!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)||!Array.isArray(partidas)||!partidas.length)throw Error('Liquidación inválida');
 if(estado.liquidaciones.some(l=>l.id===id))throw Error('Folio duplicado');
 const vistos=new Set();
 let total=0;
 for(const p of partidas){
  if(vistos.has(p.obligacionId))throw Error('Partida duplicada');vistos.add(p.obligacionId);
  const c=estado.comisiones.find(c=>c.obligacionId===p.obligacionId&&c.asociadoId===asociadoId&&c.estado==='generada'&&c.periodo===periodo);
  if(!c||!Number.isSafeInteger(p.monto)||p.monto<=0)throw Error('Partida inválida');
  const comprometido=estado.liquidaciones.filter(l=>l.estado!=='cancelada').flatMap(l=>l.partidas).filter(x=>x.obligacionId===p.obligacionId).reduce((s,x)=>s+x.monto,0);
  if(p.monto>c.monto-comprometido)throw Error('Excede comisión disponible');
  total+=p.monto;if(!Number.isSafeInteger(total))throw Error('Total inválido');
 }
 return {...estado,liquidaciones:[...estado.liquidaciones,{id,asociadoId,periodo,partidas:partidas.map(p=>({...p})),total,estado:'revision'}]};
}
export function cambiarLiquidacion(estado,{id,accion,actor,fecha,evidencia}){
 // actor es un dato de simulación, no una credencial. El servidor debe verificar DG.
 if(actor?.rol!=='direccion_general'||!actor.id||!Number.isFinite(fecha))throw Error('Operación no autorizada');
 const l=estado.liquidaciones.find(l=>l.id===id);
 if(!l)throw Error('Liquidación inexistente');
 const destino=accion==='autorizar'&&l.estado==='revision'?'autorizada':accion==='confirmar'&&l.estado==='autorizada'?'pagada':null;
 if(!destino)throw Error('Transición inválida');
 if(destino==='pagada'&&(typeof evidencia!=='string'||!evidencia.trim()))throw Error('Evidencia requerida');
 return {...estado,liquidaciones:estado.liquidaciones.map(x=>x.id===id?{...x,estado:destino}:x),auditoria:[...(estado.auditoria??[]),{id,accion,actorId:actor.id,fecha,evidencia: evidencia??null}]};
}
