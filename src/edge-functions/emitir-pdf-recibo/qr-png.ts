// QR del recibo para EF-03 (emitir-pdf-recibo) — OT-DT-PARTNERS-07, Frente C.
// Candidato independiente para revisión de DT. Sin desplegar.
//
// Funciones puras, sin red, sin secretos, sin datos personales reales:
// todo dato llega por parámetro. Solo usa API web estándar
// (CompressionStream, btoa), por eso funciona igual en Deno (Edge
// Function) y en Node para las pruebas.
//
// Biblioteca QR: qrcode-generator 1.4.4 de Kazuhiko Arase, licencia
// MIT, vendorizada en vendor/qrcode-generator-1.4.4.js (SHA-256
// 18ae399f81182bc9de916e9c77b195df20cc58d6f2d55a62b085a299f1bf1780) y
// adaptada a ESM en vendor/qrcode-generator-1.4.4-esm.mjs (misma
// fuente más una línea `export default qrcode;`). Cero CDN en
// tiempo de ejecución: el PNG se codifica aquí mismo, sin librería
// externa (deflate por CompressionStream, CRC32 propio).
//
// Parámetro de verificación unificado (OT-DT-PARTNERS-07): canónico
// ?token= en verificar-recibo.html; ?t= se acepta como respaldo al
// extraer el token de la carga útil de EF-02.
import qrcode from "./vendor/qrcode-generator-1.4.4-esm.mjs";

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

// Extrae el token de la carga útil de EF-02. Acepta ?token= (forma
// que emite EF-02) y ?t= (respaldo histórico). Devuelve "" si no hay
// token válido. Nunca registra ni devuelve el token en logs.
export function extraerToken(qrPayload: string): string {
  if (typeof qrPayload !== "string" || !qrPayload) return "";
  let token = "";
  try {
    const url = new URL(qrPayload);
    token = url.searchParams.get("token") || url.searchParams.get("t") || "";
  } catch {
    token = "";
  }
  return TOKEN_RE.test(token) ? token : "";
}

// Construye la URL pública de verificación canónica (?token=) a
// partir de la carga útil de EF-02. Lanza Error si no trae un token
// válido. `base` es OBLIGATORIA y explícita (la fija EF-03 desde
// URL_VERIFICACION_RECIBO): sin base no hay URL ni QR; no existe
// fallback a producción (OT-DT-PARTNERS-08-LU, fusión 2026-12-04).
export function construirUrlVerificacion(qrPayload: string, base?: string): string {
  const token = extraerToken(qrPayload);
  if (!token) throw new Error("Carga útil de EF-02 sin token de verificación válido");
  if (typeof base !== "string" || !base) throw new Error("URL base de verificación explícita obligatoria (sin fallback a producción)");
  const u = new URL(base);
  if (u.protocol !== "https:") throw new Error("URL base de verificación debe ser https");
  u.search = "";
  u.hash = "";
  u.searchParams.set("token", token);
  return u.href;
}

// Genera la matriz QR (nivel de corrección M, versión automática)
// para el texto dado. Devuelve { tamano, esOscuro(fila, columna) }.
export function crearMatrizQR(texto: string): { tamano: number; esOscuro: (fila: number, columna: number) => boolean } {
  if (typeof texto !== "string" || !texto) throw new Error("Texto QR vacío");
  const qr = qrcode(0, "M");
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  return {
    tamano: n,
    esOscuro: (fila: number, columna: number): boolean => qr.isDark(fila, columna),
  };
}

const TABLA_CRC32 = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLA_CRC32[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function trozoPng(tipo: string, datos: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + datos.length);
  const vista = new DataView(out.buffer);
  vista.setUint32(0, datos.length);
  for (let i = 0; i < 4; i++) out[4 + i] = tipo.charCodeAt(i);
  out.set(datos, 8);
  const crc = crc32(out.subarray(4, 8 + datos.length));
  vista.setUint32(8 + datos.length, crc);
  return out;
}

function u32be(n: number): Uint8Array {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n);
  return b;
}

async function deflatar(datos: Uint8Array): Promise<Uint8Array> {
  const flujo = new CompressionStream("deflate");
  const escritor = flujo.writable.getWriter();
  const lector = flujo.readable.getReader();
  const partes: Uint8Array[] = [];
  const leyendo = (async () => {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      if (value) partes.push(value);
    }
  })();
  await escritor.write(datos);
  await escritor.close();
  await leyendo;
  const total = partes.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

// Codifica la matriz QR como PNG RGBA (fondo blanco, módulos negros,
// zona silenciosa de 4 módulos, escala en píxeles por módulo).
// Devuelve los bytes del PNG.
export async function matrizAPng(
  matriz: { tamano: number; esOscuro: (fila: number, columna: number) => boolean },
  escala = 6,
): Promise<Uint8Array> {
  const s = Number.isInteger(escala) && escala > 0 ? escala : 6;
  const lado = (matriz.tamano + 8) * s;
  const filaBytes = 1 + lado * 4;
  const crudo = new Uint8Array(filaBytes * lado);
  for (let y = 0; y < lado; y++) {
    const base = y * filaBytes;
    crudo[base] = 0; // filtro: ninguno
    const filaModulo = Math.floor(y / s) - 4;
    for (let x = 0; x < lado; x++) {
      const colModulo = Math.floor(x / s) - 4;
      const oscuro =
        filaModulo >= 0 &&
        filaModulo < matriz.tamano &&
        colModulo >= 0 &&
        colModulo < matriz.tamano &&
        matriz.esOscuro(filaModulo, colModulo);
      const p = base + 1 + x * 4;
      const v = oscuro ? 0 : 255;
      crudo[p] = v;
      crudo[p + 1] = v;
      crudo[p + 2] = v;
      crudo[p + 3] = 255;
    }
  }
  const idat = await deflatar(crudo);
  const ihdr = new Uint8Array(13);
  const vistaIhdr = new DataView(ihdr.buffer);
  vistaIhdr.setUint32(0, lado);
  vistaIhdr.setUint32(4, lado);
  ihdr[8] = 8; // profundidad de bits
  ihdr[9] = 6; // color RGBA
  ihdr[10] = 0; // compresión
  ihdr[11] = 0; // filtro
  ihdr[12] = 0; // sin entrelazado
  const firma = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const partes = [firma, trozoPng("IHDR", ihdr), trozoPng("IDAT", idat), trozoPng("IEND", new Uint8Array(0))];
  const total = partes.reduce((a, p) => a + p.length, 0);
  const png = new Uint8Array(total);
  let pos = 0;
  for (const p of partes) {
    png.set(p, pos);
    pos += p.length;
  }
  return png;
}

function base64(bytes: Uint8Array): string {
  let bin = "";
  const TROZO = 8192;
  for (let i = 0; i < bytes.length; i += TROZO) {
    bin += String.fromCharCode(...bytes.subarray(i, i + TROZO));
  }
  return btoa(bin);
}

// Genera el QR del texto dado y lo devuelve como data-URL PNG lista
// para <img src="...">. Lanza Error si el texto está vacío.
export async function generarQrPngDataUrl(texto: string, escala = 6): Promise<string> {
  const matriz = crearMatrizQR(texto);
  const png = await matrizAPng(matriz, escala);
  return "data:image/png;base64," + base64(png);
}
