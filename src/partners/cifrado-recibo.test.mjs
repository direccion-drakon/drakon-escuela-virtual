import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {crearCifradoCredencial} from './cifrado-recibo.mjs';
test('cifrado autenticado y aislamiento por folio',async()=>{const key=await webcrypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);const c=crearCifradoCredencial(webcrypto,key);const x=await c.cifrar('token','folio1');assert.equal(await c.descifrar(x,'folio1'),'token');await assert.rejects(c.descifrar(x,'folio2'));x.data[0]^=1;await assert.rejects(c.descifrar(x,'folio1'));});
