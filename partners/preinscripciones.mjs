// Prototipo puro: el servidor deberá verificar identidad, rol y fecha.
export function preinscribir(estado, asociadoId, datos, ahora, folio) {
 const asociado=estado.asociados.find(a=>a.id===asociadoId);
 if(asociado?.estado!=='activo')throw Error('Asociado no activo');
 const curp=String(datos.curp??'').trim().toUpperCase();
 const nombre=String(datos.nombre??'').trim();
 const telefono=String(datos.telefono??'').replace(/\D/g,'');
 const correo=String(datos.correo??'').trim().toLowerCase();
 if(!/^[A-Z0-9]{18}$/.test(curp)||!nombre||telefono.length!==10||!/^\S+@\S+\.\S+$/.test(correo)||!datos.sede||!datos.curso)throw Error('Datos incompletos o inválidos');
 if(!folio||estado.preinscripciones.some(p=>p.folio===folio))throw Error('Folio inválido o duplicado');
 if(!Number.isFinite(ahora))throw Error('Fecha inválida');
 if(estado.preinscripciones.some(p=>p.curp===curp&&p.estado!=='rechazada'&&p.estado!=='vencida'))throw Error('Referencia existente: revisión administrativa requerida');
 const registro={folio,asociadoId,curp,nombre,telefono,correo,sede:datos.sede,curso:datos.curso,horario:datos.horario??'',fecha:ahora,vence:ahora+90*86400000,estado:'pendiente'};
 return {...estado,preinscripciones:[...estado.preinscripciones,registro]};
}
