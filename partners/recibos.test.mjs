import test from 'node:test';
import assert from 'node:assert/strict';
import {emitirRecibo as emitir} from './recibos.mjs';
const base={pagos:[{id:'p',obligacionId:'o',importe:40000}],obligaciones:[{id:'o',alumnoId:'a',tipo:'mensualidad',mensualidad:1}],alumnos:[{id:'a',nombre:'Prueba',sede:'Demo'}],auditoria:[{accion:'confirmar_pago',id:'p',obligacionId:'o',importe:40000,actorId:'dg',fecha:Date.parse('2026-12-03T12:00:00Z')}]};
test('abono confirmado genera recibo por importe real',()=>assert.equal(emitir(base,'p').recibos[0].importe,40000));
test('folio institucional',()=>assert.equal(emitir(base,'p').recibos[0].folio,'DRK-2026-000001'));
test('reintento no duplica',()=>{const s=emitir(base,'p');assert.equal(emitir(s,'p'),s)});
test('pago no confirmado rechazado',()=>assert.throws(()=>emitir({...base,auditoria:[]},'p')));
test('importe de auditoría distinto rechazado',()=>assert.throws(()=>emitir({...base,auditoria:[{...base.auditoria[0],importe:1}]},'p')));
