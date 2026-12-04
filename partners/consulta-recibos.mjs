// Consulta privada: identidad obtenida exclusivamente por adaptador de servidor.
export function crearConsultaRecibos({verificarSesion,leerEstado}){
 return async function consultar(token){
  if(typeof token!=='string'||!token.trim())throw Error('No autenticado');
  const a=await verificarSesion(token);
  if(!a?.id||a.activo!==true||!['alumno','direccion_general'].includes(a.rol))throw Error('No autorizado');
  const s=await leerEstado();
  if(a.rol==='alumno'&&!a.alumnoId)throw Error('Alumno no vinculado');
  return (s.recibos??[]).filter(r=>a.rol==='direccion_general'||r.alumnoId===a.alumnoId).map(r=>({...r}));
 };
}
export function datosImpresion(r){
 if(r.estado!=='emitido'||!Number.isSafeInteger(r.importe)||r.importe<=0)throw Error('Recibo no vigente');
 return {institucion:'GRUPO DRAKON SHOP BARBER S.A.S.',registro:'CE0059-OC181-25',folio:r.folio,nombre:r.nombre,sede:r.sede,concepto:r.concepto,mensualidad:r.mensualidad,importe:new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(r.importe/100),fecha:new Intl.DateTimeFormat('es-MX',{timeZone:'America/Mexico_City',dateStyle:'medium'}).format(new Date(r.fecha)),leyenda:'Recibo administrativo. No sustituye al CFDI.'};
}
