// Modelo de recibos administrativos; ejecutar en transacción confiable del servidor.
export function emitirRecibo(estado,pagoId){
 const p=estado.pagos.find(x=>x.id===pagoId);
 const evento=(estado.auditoria??[]).find(x=>x.accion==='confirmar_pago'&&x.id===pagoId&&x.obligacionId===p?.obligacionId&&x.importe===p?.importe&&x.actorId);
 if(!p||!evento||!Number.isSafeInteger(p.importe)||p.importe<=0)throw Error('Pago no confirmado');
 const recibos=estado.recibos??[];
 if(recibos.some(r=>r.pagoId===pagoId))return estado;
 const o=estado.obligaciones.find(x=>x.id===p.obligacionId);
 const a=estado.alumnos.find(x=>x.id===o?.alumnoId);
 if(!o||!a||!Number.isFinite(evento.fecha))throw Error('Datos incompletos');
 const fecha=new Date(evento.fecha);if(!Number.isFinite(+fecha))throw Error('Fecha inválida');
 const anio=new Intl.DateTimeFormat('en',{year:'numeric',timeZone:'America/Mexico_City'}).format(fecha);
 const consecutivo=1+Math.max(0,...recibos.filter(r=>r.anio===anio).map(r=>r.consecutivo));
 const folio='DRK-'+anio+'-'+String(consecutivo).padStart(6,'0');
 const recibo={folio,anio,consecutivo,pagoId,alumnoId:a.id,nombre:a.nombre,sede:a.sede,concepto:o.tipo,mensualidad:o.mensualidad,importe:p.importe,fecha:evento.fecha,estado:'emitido',leyenda:'Recibo administrativo. No sustituye al CFDI.'};
 return {...estado,recibos:[...recibos,recibo]};
}
