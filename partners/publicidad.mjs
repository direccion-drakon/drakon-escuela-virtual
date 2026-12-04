// Modelo local de publicidad; no publica campañas ni genera imágenes.
export function prepararPublicidad(estado,{asociadoId,campanaId,formato}){
 const a=estado.asociados.find(x=>x.id===asociadoId&&x.estado==='activo');
 const c=estado.campanas.find(x=>x.id===campanaId&&x.estado==='autorizada');
 if(!a||!c)throw Error('Asociado o campaña no habilitados');
 if(!['cuadrado','historia','vertical'].includes(formato)||!c.formatos.includes(formato))throw Error('Formato no autorizado');
 if(!/^[A-Za-z0-9_-]{8,80}$/.test(a.codigoPublico??''))throw Error('Referencia inválida');
 const telefono=String(a.telefonoPublicidad??'');
 if(!/^\d{10}$/.test(telefono)||a.telefonoPublicidadValidado!==true)throw Error('Teléfono no validado');
 if(!['curso','certificacion'].includes(c.tipo))throw Error('Tipo de campaña inválido');
 if(c.tipo==='certificacion'&&c.autorizacionCertificacion!==true)throw Error('Campaña no autorizada');
 return {campanaId,formato,titulo:c.titulo,texto:c.texto,precio:c.precio,telefono,referencia:a.codigoPublico,logos:c.tipo==='curso'?['ICSD','DRAKON','CONOCER']:['CECAEML','DRAKON','CONOCER'],registro:'CE0059-OC181-25'};
}
