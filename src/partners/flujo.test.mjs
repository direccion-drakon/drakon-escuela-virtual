import test from 'node:test';
import assert from 'node:assert/strict';
import {preinscribir} from './preinscripciones.mjs';
import {aceptarPreinscripcion} from './integracion.mjs';
import {registrarPago} from './pagos.mjs';
const actor={id:'dg',rol:'direccion_general'};
const fecha=1000;
const DIA=86400000;
function base(){return preinscribir({asociados:[{id:'a',estado:'activo'}],preinscripciones:[],alumnos:[],obligaciones:[],pagos:[],comisiones:[]},'a',{curp:'AAAA000000AAAAAA00',nombre:'Prueba',telefono:'1234567890',correo:'prueba@example.com',sede:'demo',curso:'barberia'},fecha,'f');}
// CORRECCIÓN H4 (INC-04, INC-21): la aceptación exige duración 6, 7 u 8
// y vencimientos explícitos (INC-03). El caso de 8 meses ya no es el
// único: 6 meses crea 7 obligaciones por 880000 y 7 meses crea 8 por
// 1020000. Los vencimientos son fechas locales de prueba (ms epoch).
const vencimientos=(duracion)=>({inscripcion:fecha+7*DIA,mensualidades:Array.from({length:duracion},(_,k)=>fecha+(k+1)*30*DIA)});
const aceptar=(s,a=actor,duracion=8)=>aceptarPreinscripcion(s,{folio:'f',alumnoId:'x',actor:a,fecha,duracionMeses:duracion,vencimientos:vencimientos(duracion)});
test('asociado no acepta',()=>assert.throws(()=>aceptar(base(),{id:'a',rol:'asociado'})));
test('DG acepta 6 meses y crea siete obligaciones sin activar aula',()=>{const s=aceptar(base(),actor,6);assert.equal(s.obligaciones.length,7);assert.equal(s.alumnos[0].accesoAcademico,'pendiente');assert.equal(s.comisiones.length,0);assert.equal(s.obligaciones.reduce((n,o)=>n+o.exigible,0),880000);assert.ok(s.obligaciones.every(o=>Number.isFinite(o.vence)&&o.duracionMeses===6));assert.throws(()=>aceptar(s,actor,6));});
test('DG acepta 7 meses y crea ocho obligaciones sin activar aula',()=>{const s=aceptar(base(),actor,7);assert.equal(s.obligaciones.length,8);assert.equal(s.obligaciones.reduce((n,o)=>n+o.exigible,0),1020000);assert.ok(s.obligaciones.every(o=>Number.isFinite(o.vence)&&o.duracionMeses===7));});
test('DG acepta 8 meses y crea nueve obligaciones sin activar aula',()=>{const s=aceptar(base(),actor,8);assert.equal(s.obligaciones.length,9);assert.equal(s.alumnos[0].accesoAcademico,'pendiente');assert.equal(s.comisiones.length,0);assert.equal(s.obligaciones.reduce((n,o)=>n+o.exigible,0),1160000);assert.ok(s.obligaciones.every(o=>Number.isFinite(o.vence)&&o.duracionMeses===8));assert.throws(()=>aceptar(s,actor,8));});
test('DG no acepta sin duracion valida ni sin vencimientos',()=>{assert.throws(()=>aceptar(base(),actor,5));assert.throws(()=>aceptar(base(),actor,9));assert.throws(()=>aceptarPreinscripcion(base(),{folio:'f',alumnoId:'x',actor,fecha}));assert.throws(()=>aceptarPreinscripcion(base(),{folio:'f',alumnoId:'x',actor,fecha,duracionMeses:6,vencimientos:{inscripcion:fecha+7*DIA,mensualidades:[fecha+30*DIA]}}));});
test('pago parcial, completo e idempotencia',()=>{let s=aceptar(base());s=registrarPago(s,{id:'p1',obligacionId:'x:0',importe:10000});assert.equal(s.comisiones.length,0);const p={id:'p2',obligacionId:'x:0',importe:30000};s=registrarPago(s,p);assert.equal(s.comisiones[0].monto,20000);assert.equal(registrarPago(s,p),s);assert.throws(()=>registrarPago(s,{id:'p3',obligacionId:'x:0',importe:1}));});
test('curso completo 6 meses genera 800 pesos de comisión',()=>{let s=aceptar(base(),actor,6);for(const o of s.obligaciones)s=registrarPago(s,{id:'p'+o.id,obligacionId:o.id,importe:o.exigible});assert.equal(s.comisiones.length,7);assert.equal(s.comisiones.reduce((n,c)=>n+c.monto,0),80000);});
test('curso completo 7 meses genera 900 pesos de comisión',()=>{let s=aceptar(base(),actor,7);for(const o of s.obligaciones)s=registrarPago(s,{id:'p'+o.id,obligacionId:o.id,importe:o.exigible});assert.equal(s.comisiones.length,8);assert.equal(s.comisiones.reduce((n,c)=>n+c.monto,0),90000);});
test('curso completo 8 meses genera mil pesos de comisión',()=>{let s=aceptar(base());for(const o of s.obligaciones)s=registrarPago(s,{id:'p'+o.id,obligacionId:o.id,importe:o.exigible});assert.equal(s.comisiones.length,9);assert.equal(s.comisiones.reduce((n,c)=>n+c.monto,0),100000);});
