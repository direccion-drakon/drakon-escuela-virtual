import test from 'node:test';
import assert from 'node:assert/strict';
import {crearServicioFinanciero} from './servicio-financiero.mjs';
const base=()=>({alumnos:[{id:'x',nombre:'Prueba',sede:'Demo'}],obligaciones:[{id:'o',alumnoId:'x',tipo:'mensualidad',mensualidad:1,exigible:140000,asociadoId:'a',vence:'2026-12-01'}],pagos:[],comisiones:[],liquidaciones:[],recordatorios:[{clave:'anterior',obligacionId:'o',vence:'2026-12-01',estado:'pendiente'}]});
function entorno(initial=base()){let s=initial;const ejecutar=crearServicioFinanciero({verificarSesion:async()=>({id:'dg',rol:'direccion_general',activo:true}),transact:async f=>{s=f(s);return s},reloj:()=>Date.parse('2026-12-01T12:00:00Z')});return {pago:(id,importe)=>ejecutar('t',{accion:'confirmar_pago',id,obligacionId:'o',importe}),estado:()=>s};}
test('abono emite recibo sin comisión',async()=>{const e=entorno();const s=await e.pago('p',40000);assert.equal(s.recibos[0].importe,40000);assert.equal(s.comisiones.length,0);});
test('liquidación emite segundo recibo y cancela avisos',async()=>{const e=entorno();await e.pago('p',40000);const s=await e.pago('q',100000);assert.equal(s.recibos.length,2);assert.equal(s.comisiones[0].monto,10000);assert.equal(s.recordatorios.filter(x=>x.estado==='pendiente').length,0);});
test('reintento no duplica recibo ni comisión',async()=>{const e=entorno();await e.pago('p',140000);const s=await e.pago('p',140000);assert.equal(s.recibos.length,1);assert.equal(s.comisiones.length,1);assert.equal(s.pagos.length,1);});
test('fallo de emisión no confirma pago en adaptador atómico simulado',async()=>{const e=entorno({...base(),alumnos:[]});await assert.rejects(e.pago('p',140000));assert.equal(e.estado().pagos.length,0);});
