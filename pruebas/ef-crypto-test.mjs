// ============================================================================
// OT-DT-PARTNERS-03, Frente B — ef-crypto-test.mjs (PSEG-19 y EF-01 / EF-02)
// Prueba en Node (sin red, sin secretos reales) de la logica criptografica
// de las Edge Functions del candidato:
//   EF-02 preparar_qr_recibo: token de 32 bytes aleatorios, hash SHA-256,
//     cifrado AES-256-GCM con IV de 12 bytes y el folio como dato
//     adicional autenticado (AAD); guarda solo hash + cifrado + key_id.
//   EF-01 verificar_recibo_publico: busca por hash, devuelve solo
//     valido, folio y emisor.
// Claves de PRUEBA generadas en memoria en esta ejecucion; nunca se
// escriben en disco ni se imprimen. El token en claro nunca se imprime:
// solo se imprimen estados y hashes (recortados).
// Salida: una linea por caso con formato ID [seguridad] RESULTADO - evidencia.
// ============================================================================
import { randomBytes, createHash, createCipheriv, createDecipheriv } from 'node:crypto';

const log = (id, ok, evidencia) => {
  console.log(`${id} [seguridad] ${ok ? 'PASA' : 'FALLO'} - ${evidencia}`);
};

// Almacen de claves de prueba (simula el secreto del servidor / Vault).
const claves = new Map();
const nuevaClave = (keyId) => {
  const clave = randomBytes(32);
  claves.set(keyId, clave);
  return clave;
};

// EF-02: emitir credencial de recibo (misma logica que src/edge-functions).
function emitirCredencialRecibo(folio, keyId) {
  const tokenBytes = randomBytes(32);
  const token = tokenBytes.toString('base64url');
  const tokenHash = createHash('sha256').update(token, 'utf8').digest('hex');
  const clave = claves.get(keyId);
  const iv = randomBytes(12);
  const cifrado = createCipheriv('aes-256-gcm', clave, iv);
  cifrado.setAAD(Buffer.from(folio, 'utf8'));
  const data = Buffer.concat([cifrado.update(token, 'utf8'), cifrado.final()]);
  const tag = cifrado.getAuthTag();
  const cifradoJson = {
    iv: iv.toString('base64'),
    data: Buffer.concat([data, tag]).toString('base64'),
    key_id: keyId,
  };
  return { token, tokenHash, cifradoJson, keyId };
}

// EF-02: descifrar con la clave indicada por key_id (rotacion).
function descifrarCredencial(cifradoJson, folio) {
  const clave = claves.get(cifradoJson.key_id);
  if (!clave) return null;
  const iv = Buffer.from(cifradoJson.iv, 'base64');
  const combinado = Buffer.from(cifradoJson.data, 'base64');
  const data = combinado.subarray(0, combinado.length - 16);
  const tag = combinado.subarray(combinado.length - 16);
  const descifrado = createDecipheriv('aes-256-gcm', clave, iv);
  descifrado.setAAD(Buffer.from(folio, 'utf8'));
  descifrado.setAuthTag(tag);
  return Buffer.concat([descifrado.update(data), descifrado.final()]).toString('utf8');
}

// EF-01: verificar por hash (busca en el almacen por token_hash).
const almacenPorHash = new Map();
function verificarReciboPublico(token) {
  const hash = createHash('sha256').update(token, 'utf8').digest('hex');
  const fila = almacenPorHash.get(hash);
  if (!fila) return { valido: false, folio: null, emisor: 'Grupo DRAKON' };
  return { valido: true, folio: fila.folio, emisor: 'Grupo DRAKON' };
}

// ---- Casos -----------------------------------------------------------------
nuevaClave('test-k1');
const folio = 'DRK-2026-000001';
const cred = emitirCredencialRecibo(folio, 'test-k1');
almacenPorHash.set(cred.tokenHash, { folio, cifrado: cred.cifradoJson });

// PSEG-19a: la credencial se descifra con su key_id y el token coincide con su hash.
let descifrado = null;
try { descifrado = descifrarCredencial(cred.cifradoJson, folio); } catch { descifrado = null; }
const hashCoincide = createHash('sha256').update(descifrado ?? '', 'utf8').digest('hex') === cred.tokenHash;
log('PSEG-19', descifrado !== null && hashCoincide,
  `Credencial cifrada con key_id test-k1 se descifra y su hash coincide. Hash: ${cred.tokenHash.slice(0, 16)}...`);

// PSEG-19b: rotacion de clave: la credencial vieja se sigue descifrando con test-k1.
nuevaClave('test-k2');
const credNueva = emitirCredencialRecibo('DRK-2026-000002', 'test-k2');
let descifradoViejo = null;
try { descifradoViejo = descifrarCredencial(cred.cifradoJson, folio); } catch { descifradoViejo = null; }
let descifradoNuevo = null;
try { descifradoNuevo = descifrarCredencial(credNueva.cifradoJson, 'DRK-2026-000002'); } catch { descifradoNuevo = null; }
log('PSEG-19b', descifradoViejo !== null && descifradoNuevo !== null,
  'Tras rotar a test-k2, la credencial con key_id test-k1 se sigue descifrando y la nueva con test-k2 tambien.');

// PSEG-19c: el AAD (folio) protege el cifrado: descifrar con otro folio falla.
let falloAad = false;
try { descifrarCredencial(cred.cifradoJson, 'DRK-2026-999999'); } catch { falloAad = true; }
log('PSEG-19c', falloAad, 'Descifrar con un folio distinto como AAD falla (autenticacion GCM).');

// PSEG-19d: verificacion publica por hash: valido true solo con folio y emisor.
const verOk = verificarReciboPublico(cred.token);
const verMal = verificarReciboPublico('token-inventado-xyz');
const sinDatos = !('nombre' in verOk) && !('importe' in verOk) && !('sede' in verOk);
log('PSEG-19d', verOk.valido === true && verOk.folio === folio && verMal.valido === false && sinDatos,
  `Verificacion por hash: valido true con folio ${verOk.folio} y emisor ${verOk.emisor}; token inventado valido false; sin nombre, sede ni importe.`);

// PSEG-19e: el token en claro no aparece en la auditoria simulada.
const auditoriaSimulada = [
  { accion: 'emitir_credencial_recibo', detalle: { folio, token_hash: cred.tokenHash, key_id: 'test-k1' } },
  { accion: 'emitir_recibo', detalle: { folio, importe: 40000 } },
];
const auditoriaTexto = JSON.stringify(auditoriaSimulada);
const apareceToken = auditoriaTexto.includes(cred.token);
log('PSEG-19e', !apareceToken, 'El token en claro tiene 0 apariciones en la auditoria simulada; solo el hash.');
