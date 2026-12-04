// Pruebas Frente C — Recibos institucionales con código QR.
// OT-DT-PARTNERS-06, Frente C (2026-12-04). Datos 100% SINTÉTICOS.
// Uso: node pruebas/pruebas-frente-c-recibo.mjs
// El decodificador QR (jsqr) es dependencia SOLO de pruebas, instalada
// en /tmp (no forma parte del árbol entregado); el generador QR es la
// biblioteca vendorizada vendor/qrcode-generator-1.4.4.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const requireTmp = createRequire('/tmp/frente-c-test/package.json');
const jsQR = requireTmp('jsqr').default || requireTmp('jsqr');
const recibo = requireTmp(path.join(RAIZ, 'recibo-imprimible.js'));
const { calcularComision } = await import(path.join(RAIZ, 'src/partners/comisiones.mjs'));

// Token sintético de 43 caracteres base64url (mismo formato que el
// token de 32 bytes de EF-02). NO es un token real.
const TOKEN_SINTETICO = 'S1n7e7icoT0kenDePruebaFrenteC1234567890abcd';
assert.equal(TOKEN_SINTETICO.length, 43);
const PAYLOAD_EF02_SINTETICO = 'https://drakon.com.mx/verificar-recibo?token=' + TOKEN_SINTETICO;
// Cadenas prohibidas (registro erróneo y nombre del organismo cuyo
// logotipo está excluido), construidas por partes para que este archivo
// no contenga los literales y la comprobación sea válida sobre sí mismo.
const REG_ERRONEO = ['CE0059', 'OC0181', '25'].join('-');
const RE_LOGO = new RegExp('ceca' + 'eml', 'i');

function decodificarMatriz(matriz, escala) {
  const lado = (matriz.tamano + 8) * escala;
  const pixeles = new Uint8ClampedArray(lado * lado * 4);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const fila = Math.floor(y / escala) - 4;
      const col = Math.floor(x / escala) - 4;
      const oscuro = fila >= 0 && fila < matriz.tamano && col >= 0 && col < matriz.tamano && matriz.esOscuro(fila, col);
      const i = (y * lado + x) * 4;
      const v = oscuro ? 0 : 255;
      pixeles[i] = v; pixeles[i + 1] = v; pixeles[i + 2] = v; pixeles[i + 3] = 255;
    }
  }
  return jsQR(pixeles, lado, lado);
}

test('valores acreditados: exigible y comisión por duración (PARTNERS-03)', () => {
  const insc = { tipo: 'inscripcion', exigible: 40000, confirmado: 40000 };
  const mens = (n, dur) => ({ tipo: 'mensualidad', mensualidad: n, exigible: 140000, confirmado: 140000, duracionMeses: dur });
  for (const [dur, exigibleTotal, comisionTotal] of [[6, 880000, 80000], [7, 1020000, 90000], [8, 1160000, 100000]]) {
    const exigible = 40000 + dur * 140000;
    assert.equal(exigible, exigibleTotal, 'exigible ' + dur + ' meses');
    let comision = calcularComision(insc);
    for (let n = 1; n <= dur; n++) comision += calcularComision(mens(n, dur));
    assert.equal(comision, comisionTotal, 'comisión ' + dur + ' meses');
  }
  assert.equal(calcularComision(insc), 20000, 'comisión inscripción $200');
  assert.equal(calcularComision(mens(1, 8)), 10000, 'comisión mensualidad $100');
});

test('URL de verificación: de la carga útil de EF-02 (?token=) al contrato unificado (?token= canónico)', () => {
  const url = recibo.construirUrlVerificacion(PAYLOAD_EF02_SINTETICO);
  assert.equal(url, 'https://drakon.com.mx/verificar-recibo.html?token=' + TOKEN_SINTETICO);
  assert.equal(recibo.extraerToken('https://drakon.com.mx/verificar-recibo.html?t=' + TOKEN_SINTETICO), TOKEN_SINTETICO);
  assert.equal(recibo.extraerToken('https://drakon.com.mx/verificar-recibo?token=' + TOKEN_SINTETICO), TOKEN_SINTETICO);
  assert.equal(recibo.extraerToken('https://drakon.com.mx/verificar-recibo?token=corto'), '');
  assert.throws(() => recibo.construirUrlVerificacion('https://drakon.com.mx/verificar-recibo?token=corto'));
});

test('recibo renderizado: folio, importes, datos institucionales, leyenda CFDI', () => {
  const url = recibo.construirUrlVerificacion(PAYLOAD_EF02_SINTETICO);
  const casos = [
    { folio: 'DRK-2026-000001', concepto: 'inscripcion', mensualidad: 0, importe: 40000, fecha: '04/12/2026', estado: 'emitido', pesos: '400.00' },
    { folio: 'DRK-2026-000002', concepto: 'mensualidad', mensualidad: 6, importe: 140000, fecha: '04/12/2026', estado: 'emitido', pesos: '1400.00' },
    { folio: 'DRK-2026-000003', concepto: 'mensualidad', mensualidad: 8, importe: 140000, fecha: '04/12/2026', estado: 'emitido', pesos: '1400.00' }
  ];
  for (const c of casos) {
    const html = recibo.htmlRecibo({ ...c, urlVerificacion: url });
    assert.ok(html.includes(c.folio), 'folio ' + c.folio);
    assert.ok(html.includes('$' + c.pesos + ' MXN'), 'pesos ' + c.pesos);
    assert.ok(html.includes('(' + c.importe + ' centavos)'), 'centavos ' + c.importe);
    assert.ok(html.includes('Grupo DRAKON SHOP BARBER S.A.S.'), 'emisor');
    assert.ok(html.includes('CE0059-OC181-25'), 'registro correcto');
    // Las cadenas prohibidas se construyen por partes para que este
    // mismo archivo de pruebas no contenga los literales.
    assert.ok(!html.includes(REG_ERRONEO), 'sin registro erróneo');
    assert.ok(html.includes('Recibo administrativo. No sustituye al CFDI.'), 'leyenda CFDI');
    assert.ok(!RE_LOGO.test(html), 'sin logotipo del organismo certificador');
    assert.ok(html.includes('canvasQrRecibo'), 'canvas QR presente');
    assert.ok(html.includes(url), 'URL de verificación impresa');
  }
  // Totales de curso completo en el recibo (importe total por duración).
  for (const [dur, total] of [[6, 880000], [7, 1020000], [8, 1160000]]) {
    assert.equal(recibo.formatearImporte(total), (total / 100).toFixed(2));
  }
  assert.throws(() => recibo.htmlRecibo({ folio: '', importe: 40000, urlVerificacion: url }));
  assert.throws(() => recibo.htmlRecibo({ folio: 'DRK-2026-000001', importe: -1, urlVerificacion: url }));
});

test('QR round-trip: decodifica el token de EF-02 y la URL ?token= canónica', () => {
  const url = recibo.construirUrlVerificacion(PAYLOAD_EF02_SINTETICO);
  const matriz = recibo.crearMatrizQR(url);
  assert.ok(matriz.tamano >= 21, 'matriz QR generada, tamaño ' + matriz.tamano);
  const decodificado = decodificarMatriz(matriz, 8);
  assert.ok(decodificado, 'jsqr decodificó el QR');
  assert.equal(decodificado.data, url, 'texto decodificado = URL de verificación');
  const u = new URL(decodificado.data);
  assert.equal(u.hostname, 'drakon.com.mx');
  assert.equal(u.pathname, '/verificar-recibo.html');
  assert.equal(u.searchParams.get('token'), TOKEN_SINTETICO, 'parámetro ?token= es el token de EF-02');
  assert.equal(u.searchParams.get('t'), null, 'sin parámetro ?t= en la URL canónica');
});

test('archivos tocados: 0 registro erróneo y 0 referencias al logotipo del organismo certificador', () => {
  // Cadenas prohibidas construidas por partes: este archivo no debe
  // contener los literales, porque él mismo está en la lista.
  const archivos = [
    'partners.html',
    'recibo-imprimible.js',
    'vendor/qrcode-generator-1.4.4.js',
    'pruebas/pruebas-frente-c-recibo.mjs'
  ];
  for (const rel of archivos) {
    const contenido = fs.readFileSync(path.join(RAIZ, rel), 'utf8');
    assert.ok(!contenido.includes(REG_ERRONEO), rel + ': sin registro erróneo');
    assert.ok(!RE_LOGO.test(contenido), rel + ': sin referencias al logotipo');
  }
  const partners = fs.readFileSync(path.join(RAIZ, 'partners.html'), 'utf8');
  assert.ok(partners.includes('CE0059-OC181-25'), 'partners.html: registro correcto presente');
  assert.ok(partners.includes('vendor/qrcode-generator-1.4.4.js'), 'partners.html: carga el generador QR local');
  assert.ok(partners.includes('recibo-imprimible.js'), 'partners.html: carga recibo-imprimible.js');
  assert.ok(partners.includes('preparar-qr-recibo'), 'partners.html: llama a EF-02');
  assert.ok(partners.includes('Ver recibo'), 'partners.html: botón Ver recibo');
  // La leyenda vive en recibo-imprimible.js (LEYENDA_CFDI) y es la que
  // dibuja el recibo; partners.html la obtiene de ese módulo.
  const moduloRecibo = fs.readFileSync(path.join(RAIZ, 'recibo-imprimible.js'), 'utf8');
  assert.ok(moduloRecibo.includes('Recibo administrativo. No sustituye al CFDI.'), 'recibo-imprimible.js: leyenda CFDI');
  assert.ok(!partners.includes('cdn.jsdelivr.net/npm/qrcode'), 'partners.html: sin CDN de QR en tiempo de ejecución');
});
