// ef02-ef03-titularidad.mjs
// Pruebas de titularidad de EF-02 preparar-qr-recibo y EF-03 emitir-pdf-recibo.
// OT-DT-PARTNERS-05, Frente A.
//
// QUE PRUEBA
// - El titular ve su recibo (EF-03 devuelve el HTML con el folio;
//   EF-02 devuelve qr_payload).
// - Un tercero NO ve el recibo de otro (403, sin PDF ni QR).
// - DG ve el recibo (200).
// - Recibo inexistente o error de consulta deniega (404).
// - Sin sesion o con sesion invalida deniega (401).
// - Error de la RPC de titularidad deniega (403, sin PDF ni QR).
// - El select de recibos incluye inscripcion_id (sin el, EF-03 pasa
//   indefinido a es_mi_inscripcion).
//
// COMO SIMULA SUPABASE
// Sigue el patron de pruebas/check-ef.mjs: sustituye el import de
// esm.sh por un doble local, define Deno como global y carga el
// index.ts real con Node. El doble reproduce la semantica de
// PostgREST y de las funciones SQL del candidato:
// - auth.uid() es el sub del JWT del cliente que llama: el cliente
//   de usuario (anon key + Bearer del llamante) tiene uid; el
//   cliente service_role tiene uid NULL, igual que en Postgres, donde
//   el JWT service_role no trae sub de usuario.
// - es_mi_inscripcion devuelve verdadero solo si existe una
//   inscripcion con ese id y perfil_id igual a auth.uid(), igual que
//   sql/02-funciones-rls.sql lineas 58 a 69.
// - es_dg devuelve verdadero solo si auth.uid() es el perfil DG,
//   igual que sql/02-funciones-rls.sql lineas 21 a 33.
// - El select de recibos proyecta solo las columnas pedidas: si el
//   codigo no pide inscripcion_id, el objeto no la trae, igual que
//   PostgREST.
// - consumir_limites devuelve permitido (el limite no es objeto de
//   esta prueba); registrar_credencial_recibo devuelve exito por
//   service_role, como admite su guarda en sql/03-rpc.sql.
//
// USO
//   node pruebas/ef02-ef03-titularidad.mjs <ruta-arbol> <etiqueta>
// Ejecuta los 16 casos contra el arbol indicado (original o final)
// y sale con codigo 0 si todos pasan y 1 si alguno falla. Contra el
// arbol original se espera que fallen los casos de titular y DG:
// eso demuestra el defecto, no un fallo del arnes.
//
// DATOS
// Todos los identificadores son ficticios, generados para esta
// prueba. Ningun dato personal real.
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const arbol = process.argv[2];
const etiqueta = process.argv[3] ?? "arbol";
if (!arbol) {
  console.log("USO: node ef02-ef03-titularidad.mjs <ruta-arbol> <etiqueta>");
  process.exit(2);
}

const ALUMNO = "11111111-1111-1111-1111-111111111111";
const TERCERO = "22222222-2222-2222-2222-222222222222";
const DG = "33333333-3333-3333-3333-333333333333";
const INS_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const R1 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const R_INEXISTENTE = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const R_ERROR = "error-recibo";

const claveB64 = randomBytes(32).toString("base64");

const STUB = `
globalThis.Deno = { env: { get: (k) => {
  const ENV = {
    SUPABASE_URL: "http://supabase.local",
    SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
    RECIBO_AES_KEY: "__CLAVE_AES_B64__",
    RECIBO_AES_KEY_ID: "k-prueba-1",
    URL_VERIFICACION_RECIBO: "https://drakon.com.mx/verificar-recibo"
  };
  return ENV[k] ?? "";
} }, serve: (h) => { globalThis.__handler = h; } };
const USUARIOS = { "token-alumno": "${ALUMNO}", "token-tercero": "${TERCERO}", "token-dg": "${DG}" };
const DG_ID = "${DG}";
const RECIBOS = { "${R1}": { id: "${R1}", folio: "R-TEST-001", concepto: "Mensualidad de prueba", mensualidad: "2026-12", importe: 140000, fecha: "2026-12-04", estado: "emitido", inscripcion_id: "${INS_A}" } };
const INSCRIPCIONES = { "${INS_A}": { id: "${INS_A}", perfil_id: "${ALUMNO}" } };
globalThis.__estadoMock = { errorRpc: false, registro: [] };
function uidDeCliente(esServicio, authHeader) {
  if (esServicio) return null;
  const token = (authHeader || "").replace(/^Bearer /, "");
  return USUARIOS[token] || null;
}
function createClient(url, key, opciones) {
  const esServicio = key === "service-role-key";
  const authHeader = (opciones && opciones.global && opciones.global.headers && opciones.global.headers.Authorization) || "";
  const uid = uidDeCliente(esServicio, authHeader);
  const cliente = esServicio ? "servicio" : "usuario";
  return {
    auth: { getUser: async () => {
      if (esServicio) return { data: { user: null }, error: { message: "sin sesion de usuario" } };
      const id = USUARIOS[authHeader.replace(/^Bearer /, "")];
      if (!id) return { data: { user: null }, error: { message: "sesion invalida" } };
      return { data: { user: { id: id } }, error: null };
    } },
    rpc: async (nombre, params) => {
      globalThis.__estadoMock.registro.push({ cliente: cliente, rpc: nombre, params: params });
      if (nombre === "consumir_limites") return { data: [{ permitido: true, restantes: 29, limite: 30, reintentar_en_seg: 0, reinicio_en: null }], error: null };
      if (nombre === "es_mi_inscripcion") {
        if (globalThis.__estadoMock.errorRpc) return { data: null, error: { message: "error simulado de RPC" } };
        const ins = INSCRIPCIONES[params && params.p_inscripcion_id];
        const es = !!ins && uid !== null && ins.perfil_id === uid;
        return { data: es, error: null };
      }
      if (nombre === "es_dg") {
        if (globalThis.__estadoMock.errorRpc) return { data: null, error: { message: "error simulado de RPC" } };
        return { data: uid !== null && uid === DG_ID, error: null };
      }
      if (nombre === "registrar_credencial_recibo") return { data: "dddddddd-dddd-dddd-dddd-dddddddddddd", error: null };
      return { data: null, error: { message: "rpc desconocida " + nombre } };
    },
    from: (tabla) => ({ select: (columnas) => ({ eq: (campo, valor) => ({ single: async () => {
      globalThis.__estadoMock.registro.push({ cliente: cliente, tabla: tabla, columnas: columnas, campo: campo, valor: valor });
      if (tabla === "recibos") {
        if (valor === "${R_ERROR}") return { data: null, error: { message: "error simulado de consulta" } };
        const fila = RECIBOS[valor];
        if (!fila) return { data: null, error: { message: "no rows" } };
        const pedidas = String(columnas).split(",").map((c) => c.trim());
        const proyectada = {};
        for (const c of pedidas) proyectada[c] = fila[c];
        return { data: proyectada, error: null };
      }
      if (tabla === "credenciales_recibo") return { data: null, error: { message: "no rows" } };
      return { data: null, error: { message: "tabla desconocida" } };
    } }) }) }),
  };
}
`.replace("__CLAVE_AES_B64__", claveB64);

async function cargarEf(relPath) {
  const src0 = readFileSync(join(arbol, "src/edge-functions", relPath), "utf8");
  let src = src0.replace(/import \{ createClient \} from "https:\/\/esm\.sh[^;]+;/, "");
  src = src.replaceAll('"../_shared/', '"' + join(arbol, "src/edge-functions/_shared/") + "/");
  const dir = mkdtempSync(join(tmpdir(), "ef02-ef03-"));
  const archivo = join(dir, relPath.replaceAll("/", "_") + ".mjs");
  writeFileSync(archivo, STUB + src);
  globalThis.__handler = undefined;
  await import(archivo);
  const h = globalThis.__handler;
  if (typeof h !== "function") throw new Error("sin handler en " + relPath);
  return h;
}

async function invocar(handler, token, reciboId) {
  const headers = { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" };
  if (token) headers.authorization = "Bearer " + token;
  const req = new Request("http://local/ef", { method: "POST", headers: headers, body: JSON.stringify({ recibo_id: reciboId }) });
  globalThis.__estadoMock.errorRpc = false;
  globalThis.__estadoMock.registro = [];
  const res = await handler(req);
  const texto = await res.text();
  return { status: res.status, texto: texto, registro: [...globalThis.__estadoMock.registro] };
}

async function invocarConErrorRpc(handler, token, reciboId) {
  const headers = { "content-type": "application/json", "x-forwarded-for": "203.0.113.7", authorization: "Bearer " + token };
  const req = new Request("http://local/ef", { method: "POST", headers: headers, body: JSON.stringify({ recibo_id: reciboId }) });
  globalThis.__estadoMock.errorRpc = true;
  globalThis.__estadoMock.registro = [];
  const res = await handler(req);
  const texto = await res.text();
  globalThis.__estadoMock.errorRpc = false;
  return { status: res.status, texto: texto, registro: [...globalThis.__estadoMock.registro] };
}

function selectIncluyeInscripcion(registro) {
  const llamada = registro.find((r) => r.tabla === "recibos");
  return !!llamada && String(llamada.columnas).split(",").map((c) => c.trim()).includes("inscripcion_id");
}

function rpcPorClienteUsuario(registro, nombre) {
  return registro.some((r) => r.rpc === nombre && r.cliente === "usuario");
}

let pasa = 0;
let falla = 0;
function caso(id, ok, detalle) {
  if (ok) { pasa++; console.log("PASA " + id + " - " + detalle); }
  else { falla++; console.log("FALLO " + id + " - " + detalle); }
}

console.log("PRUEBAS EF-02 EF-03 TITULARIDAD - arbol: " + etiqueta);
console.log("Fecha de ejecucion: " + new Date().toISOString());

const ef03 = await cargarEf("emitir-pdf-recibo/index.ts");
const ef02 = await cargarEf("preparar-qr-recibo/index.ts");
console.log("PASA carga - handlers EF-02 y EF-03 cargados desde " + etiqueta);

// ---- EF-03 emitir-pdf-recibo ----
let r = await invocar(ef03, "token-alumno", R1);
caso("EF03-TITULAR", r.status === 200 && r.texto.includes("R-TEST-001"),
  "titular ve su recibo, status=" + r.status + ", folio presente=" + r.texto.includes("R-TEST-001"));
caso("EF03-SELECT-INSCRIPCION", selectIncluyeInscripcion(r.registro),
  "el select de recibos incluye inscripcion_id=" + selectIncluyeInscripcion(r.registro));
caso("EF03-RPC-USUARIO", rpcPorClienteUsuario(r.registro, "es_mi_inscripcion") && rpcPorClienteUsuario(r.registro, "es_dg"),
  "es_mi_inscripcion y es_dg se invocaron con el cliente de usuario (token del llamante)");

r = await invocar(ef03, "token-tercero", R1);
caso("EF03-TERCERO", r.status === 403 && !r.texto.includes("R-TEST-001"),
  "tercero denegado, status=" + r.status + ", sin folio en la respuesta=" + !r.texto.includes("R-TEST-001"));

r = await invocar(ef03, "token-dg", R1);
caso("EF03-DG", r.status === 200 && r.texto.includes("R-TEST-001"),
  "DG ve el recibo, status=" + r.status + ", folio presente=" + r.texto.includes("R-TEST-001"));

r = await invocar(ef03, "token-alumno", R_INEXISTENTE);
caso("EF03-INEXISTENTE", r.status === 404,
  "recibo inexistente deniega con 404, status=" + r.status);

r = await invocar(ef03, "token-alumno", R_ERROR);
caso("EF03-ERROR-CONSULTA", r.status === 404 && !r.texto.includes("R-TEST-001"),
  "error de consulta del recibo deniega con 404, status=" + r.status);

r = await invocar(ef03, null, R1);
caso("EF03-SIN-SESION", r.status === 401,
  "sin sesion deniega con 401, status=" + r.status);

r = await invocar(ef03, "token-invalido", R1);
caso("EF03-SESION-INVALIDA", r.status === 401,
  "sesion invalida deniega con 401, status=" + r.status);

r = await invocarConErrorRpc(ef03, "token-alumno", R1);
caso("EF03-ERROR-RPC", r.status === 403 && !r.texto.includes("R-TEST-001"),
  "error de RPC de titularidad deniega con 403 sin PDF, status=" + r.status);

// ---- EF-02 preparar-qr-recibo ----
r = await invocar(ef02, "token-alumno", R1);
let cuerpo = {};
try { cuerpo = JSON.parse(r.texto); } catch { cuerpo = {}; }
caso("EF02-TITULAR", r.status === 200 && typeof cuerpo.qr_payload === "string" && cuerpo.qr_payload.includes("token="),
  "titular recibe qr_payload, status=" + r.status + ", qr_payload presente=" + (typeof cuerpo.qr_payload === "string"));
caso("EF02-SELECT-INSCRIPCION", selectIncluyeInscripcion(r.registro),
  "el select de recibos incluye inscripcion_id=" + selectIncluyeInscripcion(r.registro));
caso("EF02-RPC-USUARIO", rpcPorClienteUsuario(r.registro, "es_mi_inscripcion") && rpcPorClienteUsuario(r.registro, "es_dg"),
  "es_mi_inscripcion y es_dg se invocaron con el cliente de usuario (token del llamante)");

r = await invocar(ef02, "token-tercero", R1);
cuerpo = {};
try { cuerpo = JSON.parse(r.texto); } catch { cuerpo = {}; }
caso("EF02-TERCERO", r.status === 403 && !cuerpo.qr_payload,
  "tercero denegado, status=" + r.status + ", sin qr_payload=" + !cuerpo.qr_payload);

r = await invocar(ef02, "token-dg", R1);
cuerpo = {};
try { cuerpo = JSON.parse(r.texto); } catch { cuerpo = {}; }
caso("EF02-DG", r.status === 200 && typeof cuerpo.qr_payload === "string",
  "DG recibe qr_payload, status=" + r.status);

r = await invocar(ef02, "token-alumno", R_INEXISTENTE);
caso("EF02-INEXISTENTE", r.status === 404,
  "recibo inexistente deniega con 404, status=" + r.status);

r = await invocar(ef02, "token-alumno", R_ERROR);
caso("EF02-ERROR-CONSULTA", r.status === 404,
  "error de consulta del recibo deniega con 404, status=" + r.status);

r = await invocar(ef02, null, R1);
caso("EF02-SIN-SESION", r.status === 401,
  "sin sesion deniega con 401, status=" + r.status);

r = await invocar(ef02, "token-invalido", R1);
caso("EF02-SESION-INVALIDA", r.status === 401,
  "sesion invalida deniega con 401, status=" + r.status);

r = await invocarConErrorRpc(ef02, "token-alumno", R1);
cuerpo = {};
try { cuerpo = JSON.parse(r.texto); } catch { cuerpo = {}; }
caso("EF02-ERROR-RPC", r.status === 403 && !cuerpo.qr_payload,
  "error de RPC de titularidad deniega con 403 sin QR, status=" + r.status);

console.log("PRUEBAS EF-02 EF-03 TERMINADO - " + etiqueta + ": " + pasa + " PASA, " + falla + " FALLO");
process.exit(falla === 0 ? 0 : 1);
