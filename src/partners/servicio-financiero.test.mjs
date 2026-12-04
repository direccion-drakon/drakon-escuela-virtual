import test from 'node:test';
import assert from 'node:assert/strict';
import {crearServicioFinanciero} from './servicio-financiero.mjs';
const base=()=>({alumnos:[{id:'x',nombre:'Prueba',sede:'Demo'}],obligaciones:[{id:'o',alumnoId:'x',tipo:'inscripcion',exigible:40000,asociadoId:'a'}],pagos:[],comisiones:[],liquidaciones:[]});
const req={accion:'confirmar_pago',id:'p',obligacionId:'o',importe:40000,actor:{id:'falso',rol:'direccion_general'},fecha:0};
function entorno(identidad){let estado=base();let llamadas=0;const ejecutar=crearServicioFinanciero({verificarSesion:async()=>identidad,transact:async fn=>{llamadas++;estado=fn(estado);return estado},reloj:()=>Date.parse('2026-12-01T06:00:00Z')});return {ejecutar,estado:()=>estado,llamadas:()=>llamadas};}
test('sin sesión',async()=>{const e=entorno(null);await assert.rejects(e.ejecutar('',req));assert.equal(e.llamadas(),0)});
test('asociado no puede suplantar DG',async()=>{const e=entorno({id:'a',rol:'asociado',activo:true});await assert.rejects(e.ejecutar('t',req));assert.equal(e.llamadas(),0)});
test('DG inactivo rechazado',async()=>{const e=entorno({id:'dg',rol:'direccion_general',activo:false});await assert.rejects(e.ejecutar('t',req));assert.equal(e.llamadas(),0)});
test('identidad y fecha del servidor prevalecen',async()=>{const e=entorno({id:'dg',rol:'direccion_general',activo:true});const s=await e.ejecutar('t',req);assert.equal(s.auditoria[0].actorId,'dg');assert.equal(s.comisiones[0].periodo,'2026-12');assert.equal(s.comisiones[0].monto,20000)});
test('operación desconocida rechazada',async()=>{const e=entorno({id:'dg',rol:'direccion_general',activo:true});await assert.rejects(e.ejecutar('t',{accion:'inventada'}));assert.equal(e.estado().pagos.length,0)});
test('liquidación auditada y evidencia obligatoria',async()=>{const e=entorno({id:'dg',rol:'direccion_general',activo:true});await e.ejecutar('t',req);await e.ejecutar('t',{accion:'preparar_liquidacion',id:'l',asociadoId:'a',periodo:'2026-12',partidas:[{obligacionId:'o',monto:20000}]});await e.ejecutar('t',{accion:'autorizar',id:'l'});await assert.rejects(e.ejecutar('t',{accion:'confirmar',id:'l'}));const s=await e.ejecutar('t',{accion:'confirmar',id:'l',evidencia:'recibo-ficticio'});assert.equal(s.liquidaciones[0].estado,'pagada');assert.equal(s.auditoria.length,4)});
