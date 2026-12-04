import {periodoComision} from './periodos.mjs';
import {registrarPago} from './pagos.mjs';
// Adaptador local; la identidad debe proceder del servidor en producción.
export function confirmarPago(estado,{actor,fecha,id,obligacionId,importe}){
 if(actor?.rol!=='direccion_general'||!actor.id)throw Error('No autorizado');
 if(!Number.isFinite(fecha))throw Error('Fecha inválida');
 const siguiente=registrarPago(estado,{id,obligacionId,importe});
 if(siguiente===estado)return estado;
 const periodo=periodoComision(fecha);
 const comisiones=siguiente.comisiones.map(c=>estado.comisiones.includes(c)?c:{...c,periodo,fechaGeneracion:fecha});
 return {...siguiente,comisiones,auditoria:[...(estado.auditoria??[]),{accion:'confirmar_pago',actorId:actor.id,fecha,id,obligacionId,importe}]};
}
