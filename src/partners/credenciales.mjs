// Modelo local de credenciales. Los tokens deben generarse en el servidor con CSPRNG.
export function emitirCredencial(estado,{asociadoId,token,actor,fecha}){
 if(actor?.rol!=='direccion_general'||!actor.id)throw Error('No autorizado');
 if(!Number.isFinite(fecha)||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))throw Error('Datos inválidos');
 if(!estado.asociados.some(a=>a.id===asociadoId&&a.estado==='activo'))throw Error('Asociado no activo');
 if(estado.credenciales.some(c=>c.token===token))throw Error('Token duplicado');
 return {...estado,credenciales:[...estado.credenciales.map(c=>c.asociadoId===asociadoId?{...c,revocada:true}:c),{asociadoId,token,fecha,revocada:false}],auditoria:[...(estado.auditoria??[]),{accion:'emitir_credencial',asociadoId,actorId:actor.id,fecha}]};
}
export function verificarCredencial(estado,token){
 const c=estado.credenciales.find(c=>c.token===token&&!c.revocada);
 const a=c&&estado.asociados.find(a=>a.id===c.asociadoId);
 return {vigente:a?.estado==='activo',institucion:'Grupo DRAKON',registro:'CE0059-OC181-25'};
}
