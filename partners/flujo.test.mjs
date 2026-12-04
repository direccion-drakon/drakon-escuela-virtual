import test from 'node:test';
import assert from 'node:assert/strict';
import {preinscribir} from './preinscripciones.mjs';
import {aceptarPreinscripcion} from './integracion.mjs';
import {registrarPago} from './pagos.mjs';
const actor={id:'dg',rol:'direccion_general'};
const fecha=1000;
function base(){return preinscribir({asociados:[{id:'a',estado:'activo'}],preinscripciones:[],alumnos:[],obligaciones:[],pagos:[],comisiones:[]},'a',{curp:'AAAA000000AAAAAA00',nombre:'Prueba',telefono:'1234567890',correo:'prueba@example.com',sede:'demo',curso:'barberia'},fecha,'f');}
const aceptar=(s,a=actor)=>aceptarPreinscripcion(s,{folio:'f',alumnoId:'x',actor:a,fecha});
test('asociado no acepta',()=>assert.throws(()=>aceptar(base(),{id:'a',rol:'asociado'})));
test('DG acepta y crea nueve obligaciones sin activar aula',()=>{const s=aceptar(base());assert.equal(s.obligaciones.length,9);assert.equal(s.alumnos[0].accesoAcademico,'pendiente');assert.equal(s.comisiones.length,0);assert.equal(s.obligaciones.reduce((n,o)=>n+o.exigible,0),1160000);assert.throws(()=>aceptar(s));});
test('pago parcial, completo e idempotencia',()=>{let s=aceptar(base());s=registrarPago(s,{id:'p1',obligacionId:'x:0',importe:10000});assert.equal(s.comisiones.length,0);const p={id:'p2',obligacionId:'x:0',importe:30000};s=registrarPago(s,p);assert.equal(s.comisiones.length,0);assert.equal(registrarPago(s,p),s);assert.throws(()=>registrarPago(s,{id:'p3',obligacionId:'x:0',importe:1}));});
test('curso completo genera mil pesos de comisión',()=>{let s=aceptar(base());for(const o of s.obligaciones)s=registrarPago(s,{id:'p'+o.id,obligacionId:o.id,importe:o.exigible});assert.equal(s.comisiones.length,8);assert.equal(s.comisiones.reduce((n,c)=>n+c.monto,0),100000);});

test('primera mensualidad parcial y completa',()=>{let s=aceptar(base());const o=s.obligaciones.find(o=>o.tipo==='mensualidad'&&o.mensualidad===1);s=registrarPago(s,{id:'m1',obligacionId:o.id,importe:10000});assert.equal(s.comisiones.length,0);const p={id:'m2',obligacionId:o.id,importe:o.exigible-10000};s=registrarPago(s,p);assert.equal(s.comisiones[0].monto,30000);assert.equal(registrarPago(s,p),s);});
