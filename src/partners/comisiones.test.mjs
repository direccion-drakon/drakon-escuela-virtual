import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calcularComision as c} from './comisiones.mjs';
const i={tipo:'inscripcion',exigible:40000,confirmado:40000};
const m={tipo:'mensualidad',mensualidad:1,exigible:140000,confirmado:140000};
// CORRECCIÓN H4 (INC-04, INC-21): el curso completo depende de la
// duración: 6 meses 80000, 7 meses 90000, 8 meses 100000 centavos.
test('inscripción y primera mensualidad',()=>assert.equal(c(i)+c(m),30000));
test('abono parcial',()=>assert.equal(c({...m,confirmado:139999}),0));
test('beca total',()=>assert.equal(c({...i,becaTotal:true,exigible:0,confirmado:0}),0));
test('descuento liquidado',()=>assert.equal(c({...m,exigible:70000,confirmado:70000}),10000));
test('curso completo 6 meses',()=>assert.equal(c(i)+Array.from({length:6},(_,n)=>c({...m,mensualidad:n+1,duracionMeses:6})).reduce((a,b)=>a+b,0),80000));
test('curso completo 7 meses',()=>assert.equal(c(i)+Array.from({length:7},(_,n)=>c({...m,mensualidad:n+1,duracionMeses:7})).reduce((a,b)=>a+b,0),90000));
test('curso completo 8 meses',()=>assert.equal(c(i)+Array.from({length:8},(_,n)=>c({...m,mensualidad:n+1,duracionMeses:8})).reduce((a,b)=>a+b,0),100000));
test('anticipos independientes',()=>assert.equal([1,2,3].reduce((a,n)=>a+c({...m,mensualidad:n}),0),30000));
test('rechaza datos inválidos',()=>{assert.throws(()=>c({...m,mensualidad:9}));assert.throws(()=>c({...i,confirmado:-1}));});
test('rechaza mensualidad fuera de la duracion',()=>{assert.throws(()=>c({...m,mensualidad:7,duracionMeses:6}));assert.throws(()=>c({...m,mensualidad:8,duracionMeses:7}));assert.throws(()=>c({...m,duracionMeses:5}));assert.equal(c({...m,mensualidad:6,duracionMeses:6}),10000);});
