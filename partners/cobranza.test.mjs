import test from 'node:test';
import assert from 'node:assert/strict';
import {sincronizarCobranza as sync} from './cobranza.mjs';
const base={obligaciones:[{id:'o',alumnoId:'a',tipo:'mensualidad',exigible:140000,vence:'2026-12-06'}],pagos:[],alumnos:[{id:'a',correo:'a@example.com',avisosCorreo:true}]};
test('integra cola',()=>assert.equal(sync(base,'2026-12-01').recordatorios.length,2));
test('ejecución repetida no duplica',()=>assert.equal(sync(sync(base,'2026-12-01'),'2026-12-01').recordatorios.length,2));
test('pago cancela pendientes',()=>{const s=sync(base,'2026-12-01');const t=sync({...s,pagos:[{obligacionId:'o',importe:140000}]},'2026-12-05');assert.equal(t.recordatorios.filter(x=>x.estado==='pendiente').length,0);});
test('cambio de vencimiento cancela anteriores',()=>{const s=sync(base,'2026-12-01');const t=sync({...s,obligaciones:[{...base.obligaciones[0],vence:'2026-12-10'}]},'2026-12-05');assert.equal(t.recordatorios.filter(x=>x.estado==='cancelado').length,2);assert.equal(t.recordatorios.filter(x=>x.estado==='pendiente').length,2);});
