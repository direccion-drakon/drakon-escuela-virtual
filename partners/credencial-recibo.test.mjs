import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {crearCredencialRecibo,hashCredencial,crearBusquedaVerificacion} from './credencial-recibo.mjs';
test('credenciales aleatorias y hash estable',async()=>{const a=await crearCredencialRecibo(webcrypto),b=await crearCredencialRecibo(webcrypto);assert.equal(a.token.length,43);assert.equal(a.hash.length,64);assert.notEqual(a.token,b.token);assert.equal(await hashCredencial(webcrypto,a.token),a.hash)});
test('consulta solo por hash',async()=>{const a=await crearCredencialRecibo(webcrypto);const buscar=crearBusquedaVerificacion({crypto:webcrypto,buscarPorHash:async h=>h});assert.equal(await buscar(a.token),a.hash)});
test('rechazo de token inválido',async()=>assert.rejects(hashCredencial(webcrypto,'bad')));
