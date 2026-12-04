import {emitirRecibo} from './recibos.mjs';
import {sincronizarCobranza} from './cobranza.mjs';
import {confirmarPago} from './operaciones.mjs';
import {prepararLiquidacion,cambiarLiquidacion} from './liquidaciones.mjs';
// Exclusivamente servidor. Los adaptadores deben verificar sesión y consultar roles
// en almacenamiento confiable; transact debe ser atómico y serializable.
export function crearServicioFinanciero({verificarSesion,transact,reloj=Date.now}){
 if(typeof verificarSesion!=='function'||typeof transact!=='function')throw Error('Adaptadores requeridos');
 return async function ejecutar(token,solicitud){
  if(typeof token!=='string'||!token.trim())throw Error('No autenticado');
  const identidad=await verificarSesion(token);
  if(!identidad?.id||identidad.activo!==true||identidad.rol!=='direccion_general')throw Error('No autorizado');
  const actor={id:identidad.id,rol:identidad.rol};
  const fecha=reloj();
  if(!Number.isFinite(fecha))throw Error('Fecha inválida');
  return transact(estado=>{
   switch(solicitud?.accion){
    case 'confirmar_pago': {
     const siguiente=confirmarPago(estado,{id:solicitud.id,obligacionId:solicitud.obligacionId,importe:solicitud.importe,actor,fecha});
     const emitido=emitirRecibo(siguiente,solicitud.id);
     const partes=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(fecha));
     const hoy=['year','month','day'].map(k=>partes.find(p=>p.type===k).value).join('-');
     return sincronizarCobranza(emitido,hoy);
    }
    case 'preparar_liquidacion': {
     const siguiente=prepararLiquidacion(estado,{id:solicitud.id,asociadoId:solicitud.asociadoId,periodo:solicitud.periodo,partidas:solicitud.partidas});
     return {...siguiente,auditoria:[...(estado.auditoria??[]),{accion:solicitud.accion,id:solicitud.id,actorId:actor.id,fecha}]};
    }
    case 'autorizar': case 'confirmar': return cambiarLiquidacion(estado,{id:solicitud.id,accion:solicitud.accion,evidencia:solicitud.evidencia,actor,fecha});
    default: throw Error('Operación no permitida');
   }
  });
 };
}
