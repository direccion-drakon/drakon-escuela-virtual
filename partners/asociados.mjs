// Modelo local; los permisos reales deben comprobarse en el servidor.
export function registrarAsociado(estado,datos){
 const id=String(datos.id??'').trim(),nombre=String(datos.nombre??'').trim(),correo=String(datos.correo??'').trim().toLowerCase();
 if(!id||!nombre||!/^\S+@\S+\.\S+$/.test(correo)||!['persona','negocio'].includes(datos.tipo))throw Error('Datos inválidos');
 if(estado.asociados.some(a=>a.id===id||a.correo===correo))throw Error('Registro duplicado');
 return {...estado,asociados:[...estado.asociados,{id,nombre,correo,tipo:datos.tipo,estado:'pendiente'}]};
}
export function cambiarEstadoAsociado(estado,{id,destino,actor,motivo,fecha}){
 if(actor?.rol!=='direccion_general'||!actor.id)throw Error('No autorizado');
 if(typeof motivo!=='string'||!motivo.trim()||!Number.isFinite(fecha))throw Error('Motivo y fecha requeridos');
 const a=estado.asociados.find(a=>a.id===id);
 const permitidos={pendiente:['activo','baja'],activo:['suspendido','baja'],suspendido:['activo','baja'],baja:[]};
 if(!a||!permitidos[a.estado]?.includes(destino))throw Error('Transición inválida');
 return {...estado,asociados:estado.asociados.map(x=>x.id===id?{...x,estado:destino}:x),auditoria:[...(estado.auditoria??[]),{id,anterior:a.estado,destino,actorId:actor.id,motivo:motivo.trim(),fecha}]};
}
