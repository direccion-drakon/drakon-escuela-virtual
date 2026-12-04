// pruebas-limite.mjs
// OT-DT-PARTNERS-04, Frente L. Pruebas de limite.ts v2 en Node 24.
// Se importa el archivo .ts tal cual (JavaScript plano, sin tipos).
// Dos vias: (a) cliente SQL, un doble de supabase-js cuyo rpc llama
// a partners.consumir_limites en partners_aislado por psql, que
// prueba el cableado TS hacia SQL; (b) memoria, el respaldo local.
// Cada caso L-TS-* se ejecuta y se cuenta. Nada se declara PASA sin
// ejecutarse. Correr con: node pruebas-limite.mjs
// Las claves de prueba usan IPs de documentacion (198.51.100.x) y
// tokens ficticios; al final se borran sus filas y se comprueba que
// los recibos siguen intactos (50 recibos, suma 6020000 centavos).

import { execFileSync } from "node:child_process";
import {
  LIMITES,
  verificarLimite,
  verificarLimiteMemoria,
  respuestaLimite,
  cabecerasLimite,
  hashTokenParaLimite,
  _soloPruebasClavesMemoria,
  _soloPruebasLimpiarMemoria,
} from "../src/edge-functions/_shared/limite.ts";

const PSQL = process.env.HOME + "/workspace/ev-react-07/item-2/pg17/pgsql/bin/psql";
const BASE_MS = Date.parse("2026-12-04T07:00:00Z");

let pasa = 0;
let fallo = 0;
const fallos = [];

function ok(cond, id, detalle) {
  if (cond) {
    pasa++;
    console.log("PASA " + id + " " + detalle);
  } else {
    fallo++;
    fallos.push(id);
    console.log("FALLO " + id + " " + detalle);
  }
}

function psql(sql) {
  return execFileSync(PSQL, ["-h", "127.0.0.1", "-p", "5433", "-U", "postgres",
    "-d", "partners_aislado", "-q", "-t", "-A", "-c", sql], { encoding: "utf8" }).trim();
}

// Doble de cliente Supabase: rpc() ejecuta la funcion real en aislado.
function clienteSql() {
  return {
    rpc: (nombre, params) => {
      if (nombre !== "consumir_limites") return { data: null, error: { message: "rpc desconocida" } };
      const json = JSON.stringify(params.p_controles).replaceAll("'", "''");
      const ahora = params.p_ahora
        ? ", '" + params.p_ahora + "'::timestamptz"
        : "";
      const sql = "select permitido, restantes, limite, reintentar_en_seg, reinicio_en::text "
        + "from partners.consumir_limites('" + json + "'::jsonb" + ahora + ");";
      const out = execFileSync(PSQL, ["-h", "127.0.0.1", "-p", "5433", "-U", "postgres",
        "-d", "partners_aislado", "-q", "-t", "-A", "-F", "\t", "-c", sql], { encoding: "utf8" }).trim();
      const partes = out.split("\t");
      return {
        data: [{
          permitido: partes[0] === "t",
          restantes: Number(partes[1]),
          limite: Number(partes[2]),
          reintentar_en_seg: Number(partes[3]),
          reinicio_en: partes[4],
        }],
        error: null,
      };
    },
  };
}

// Cliente que siempre falla: prueba el respaldo en memoria.
function clienteRoto() {
  return { rpc: () => { throw new Error("base de datos no responde"); } };
}

// Simula el flujo de EF-01 con el codigo real de limite.ts. No es la
// Edge Function desplegada (eso exige Deno Deploy y Supabase); es la
// misma secuencia de decisiones del index.ts nuevo: metodo, IP,
// token, limite, token vacio, verificacion, cabeceras en todo.
async function simularEF01(cliente, metodo, ip, token, ahoraMs) {
  if (metodo !== "POST") return { status: 405, cuerpo: { error: "método no permitido" }, cabeceras: {} };
  const limite = await verificarLimite(cliente, {
    endpoint: "verificar-recibo-publico", ip, token, ahoraMs,
  });
  if (!limite.permitido) {
    const r = respuestaLimite(limite);
    return { status: r.status, cuerpo: await r.json(), cabeceras: Object.fromEntries(r.headers.entries()), origen: limite.origen };
  }
  if (!token) {
    return { status: 200, cuerpo: { valido: false, folio: null, emisor: "Grupo DRAKON" }, cabeceras: cabecerasLimite(limite), origen: limite.origen };
  }
  return { status: 200, cuerpo: { valido: false, folio: null, emisor: "Grupo DRAKON" }, cabeceras: cabecerasLimite(limite), origen: limite.origen };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// L-TS-00 precondiciones: recibos intactos antes de probar.
{
  const out = psql("select count(*), coalesce(sum(importe),0) from partners.recibos;");
  ok(out === "50|6020000", "L-TS-00", "precondiciones: 50 recibos, suma 6020000 centavos, leido=" + out);
}

// L-TS-01 via SQL: token EF-01, 10 permitidos, 11 denegado, origen sql.
{
  const c = clienteSql();
  let restantes = [];
  let denegado = null;
  for (let i = 0; i < 11; i++) {
    const r = await verificarLimite(c, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.11",
      token: "token-ts-01", ahoraMs: BASE_MS,
    });
    if (r.origen !== "sql") { denegado = { error: "origen " + r.origen }; break; }
    if (r.permitido) restantes.push(r.restantes);
    else denegado = r;
  }
  ok(restantes.join(",") === "9,8,7,6,5,4,3,2,1,0" && denegado && !denegado.permitido
    && denegado.restantes === 0 && denegado.reintentarEnSeg >= 1 && denegado.reintentarEnSeg <= 600,
    "L-TS-01", "token SQL: 10 permitidos restantes 9 a 0, 11 denegado reintentar=" + (denegado?.reintentarEnSeg ?? "?"));
}

// L-TS-02 via SQL: IP EF-01, 20 permitidos con tokens distintos, 21 denegado.
{
  const c = clienteSql();
  let n = 0;
  let denegado = null;
  let origen = "";
  for (let i = 0; i < 21; i++) {
    const r = await verificarLimite(c, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.12",
      token: "token-ts-02-" + i, ahoraMs: BASE_MS,
    });
    if (i === 0) origen = r.origen;
    if (r.permitido) n++;
    else denegado = r;
  }
  ok(n === 20 && denegado && !denegado.permitido && origen === "sql", "L-TS-02",
    "IP SQL: 20 permitidos, 21 denegado, reintentar=" + (denegado?.reintentarEnSeg ?? "?"));
}

// L-TS-03 via SQL: aislamiento A y B con la misma IP.
{
  const c = clienteSql();
  let denegadoA = null;
  for (let i = 0; i < 11; i++) {
    const r = await verificarLimite(c, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.13",
      token: "token-ts-03-A", ahoraMs: BASE_MS,
    });
    if (!r.permitido) denegadoA = r;
  }
  const rB = await verificarLimite(c, {
    endpoint: "verificar-recibo-publico", ip: "198.51.100.13",
    token: "token-ts-03-B", ahoraMs: BASE_MS,
  });
  ok(denegadoA && !denegadoA.permitido && rB.permitido && rB.restantes === 9 && rB.origen === "sql",
    "L-TS-03", "aislamiento SQL: A denegado, B permitido restantes 9 origen sql");
}

// L-TS-04 via SQL: EF-01 lleno no bloquea EF-04 con misma IP y token.
{
  const c = clienteSql();
  for (let i = 0; i < 10; i++) {
    await verificarLimite(c, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.14",
      token: "token-ts-04", ahoraMs: BASE_MS,
    });
  }
  const r = await verificarLimite(c, {
    endpoint: "verificacion-credencial-asociado", ip: "198.51.100.14",
    token: "token-ts-04", ahoraMs: BASE_MS,
  });
  ok(r.permitido && r.restantes === 9 && r.origen === "sql",
    "L-TS-04", "endpoints separados SQL: EF-01 lleno, EF-04 permitido restantes 9");
}

// L-TS-05 via SQL: recuperacion a los 11 minutos por viaje en el tiempo.
{
  const c = clienteSql();
  for (let i = 0; i < 10; i++) {
    await verificarLimite(c, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.15",
      token: "token-ts-05", ahoraMs: BASE_MS,
    });
  }
  const r = await verificarLimite(c, {
    endpoint: "verificar-recibo-publico", ip: "198.51.100.15",
    token: "token-ts-05", ahoraMs: BASE_MS + 11 * 60 * 1000,
  });
  ok(r.permitido && r.restantes === 9 && r.origen === "sql", "L-TS-05",
    "recuperacion SQL: a los 11 min permitido restantes 9 origen sql");
}

// L-TS-06 memoria: recuperacion real con ventana de 5 s y max 3.
{
  _soloPruebasLimpiarMemoria();
  const control = [{ clave: "prueba-ventana-corta", ventana_seg: 5, max: 3 }];
  const t0 = Date.now();
  const a = verificarLimiteMemoria(control, t0);
  const b = verificarLimiteMemoria(control, t0 + 100);
  const d = verificarLimiteMemoria(control, t0 + 200);
  const negado = verificarLimiteMemoria(control, t0 + 300);
  await sleep(6000);
  const tras = verificarLimiteMemoria(control, Date.now());
  ok(a.permitido && b.permitido && d.permitido && !negado.permitido
    && tras.permitido && tras.restantes === 2,
    "L-TS-06", "recuperacion real memoria: 3 permitidos, 4 denegado, tras 6 s permitido restantes 2");
}

// L-TS-07 memoria: respuesta 429 con Retry-After y mensaje sin jerga.
{
  _soloPruebasLimpiarMemoria();
  const control = [{ clave: "prueba-429", ventana_seg: 600, max: 1 }];
  verificarLimiteMemoria(control, BASE_MS);
  const negado = verificarLimiteMemoria(control, BASE_MS + 1000);
  const resp = respuestaLimite(negado);
  const cuerpo = await resp.json();
  const texto = JSON.stringify(cuerpo);
  ok(resp.status === 429
    && resp.headers.get("Retry-After") === String(negado.reintentarEnSeg)
    && cuerpo.codigo === "LIMITE_FRECUENCIA"
    && cuerpo.reintentar_en_segundos === negado.reintentarEnSeg
    && cuerpo.error.includes("Espera")
    && !texto.includes("token-ts") && !texto.includes("EF-") && !texto.includes("aislado")
    && !texto.includes("token_hash") && !texto.includes("memoria") && !texto.includes("SQL"),
    "L-TS-07", "429: status 429 Retry-After=" + resp.headers.get("Retry-After")
    + " codigo LIMITE_FRECUENCIA, sin jerga ni token en el cuerpo");
}

// L-TS-08 memoria: cabeceras de exito con lugares restantes.
{
  _soloPruebasLimpiarMemoria();
  const r = await verificarLimite(null, {
    endpoint: "verificar-recibo-publico", ip: "198.51.100.18",
    token: "token-ts-08", ahoraMs: BASE_MS,
  });
  const h = cabecerasLimite(r);
  ok(r.permitido && h["X-RateLimit-Limit"] === "10" && h["X-RateLimit-Remaining"] === "9"
    && Number(h["X-RateLimit-Reset"]) > 0,
    "L-TS-08", "cabeceras exito: Limit 10 Remaining 9 Reset " + h["X-RateLimit-Reset"]);
}

// L-TS-09 memoria: por asociado EF-02, 30 por usuario y 10 por recibo.
{
  _soloPruebasLimpiarMemoria();
  let nUsuario = 0;
  let negadoUsuario = null;
  for (let i = 0; i < 31; i++) {
    const r = await verificarLimite(null, {
      endpoint: "preparar-qr-recibo", ip: "198.51.100.19",
      usuarioId: "usuario-ts-09-A", reciboId: "recibo-ts-09-" + i, ahoraMs: BASE_MS,
    });
    if (r.permitido) nUsuario++;
    else negadoUsuario = r;
  }
  let nRecibo = 0;
  let negadoRecibo = null;
  for (let i = 0; i < 11; i++) {
    const r = await verificarLimite(null, {
      endpoint: "preparar-qr-recibo", ip: "198.51.100.20",
      usuarioId: "usuario-ts-09-R" + i, reciboId: "recibo-ts-09-R", ahoraMs: BASE_MS,
    });
    if (r.permitido) nRecibo++;
    else negadoRecibo = r;
  }
  const rB = await verificarLimite(null, {
    endpoint: "preparar-qr-recibo", ip: "198.51.100.21",
    usuarioId: "usuario-ts-09-B", reciboId: "recibo-ts-09-100", ahoraMs: BASE_MS,
  });
  ok(nUsuario === 30 && negadoUsuario && !negadoUsuario.permitido
    && nRecibo === 10 && negadoRecibo && !negadoRecibo.permitido
    && rB.permitido,
    "L-TS-09", "por asociado: usuario A 30 permitidos 31 denegado, recibo R 10 permitidos 11 denegado, usuario B permitido");
}

// L-TS-10 memoria: si la base de datos falla, el respaldo sigue limitando.
{
  _soloPruebasLimpiarMemoria();
  const c = clienteRoto();
  let n = 0;
  let negado = null;
  let origen = "";
  for (let i = 0; i < 11; i++) {
    const r = await verificarLimite(c, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.22",
      token: "token-ts-10", ahoraMs: BASE_MS,
    });
    origen = r.origen;
    if (r.permitido) n++;
    else negado = r;
  }
  ok(n === 10 && negado && !negado.permitido && origen === "memoria",
    "L-TS-10", "respaldo: con RPC rota, 10 permitidos 11 denegado origen memoria");
}

// L-TS-11 memoria: ningun token en claro queda guardado como clave.
{
  _soloPruebasLimpiarMemoria();
  await verificarLimite(null, {
    endpoint: "verificar-recibo-publico", ip: "198.51.100.23",
    token: "token-secreto-ts-11", ahoraMs: BASE_MS,
  });
  const claves = _soloPruebasClavesMemoria();
  const conToken = claves.filter((k) => k.includes("token-secreto-ts-11"));
  const conHash = claves.filter((k) => /:token:[0-9a-f]{64}$/.test(k));
  ok(conToken.length === 0 && conHash.length === 1,
    "L-TS-11", "sin token en claro: 0 claves con el token, 1 clave con su hash de 64 hex");
}

// L-TS-12 memoria: el mapa tiene tope y no crece sin cota.
{
  _soloPruebasLimpiarMemoria();
  for (let i = 0; i < 10050; i++) {
    verificarLimiteMemoria([{ clave: "prueba-tope-" + i, ventana_seg: 600, max: 1 }], BASE_MS);
  }
  const n = _soloPruebasClavesMemoria().length;
  _soloPruebasLimpiarMemoria();
  ok(n === 10000, "L-TS-12", "tope de memoria: tras 10050 claves distintas, el mapa tiene 10000");
}

// L-TS-13 memoria: global EF-01, 600 permitidos en 1 minuto, 601 denegado.
{
  _soloPruebasLimpiarMemoria();
  let n = 0;
  let negado = null;
  for (let i = 0; i < 601; i++) {
    const r = await verificarLimite(null, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.30." + (i % 250),
      token: "token-ts-13-" + i, ahoraMs: BASE_MS,
    });
    if (r.permitido) n++;
    else negado = r;
  }
  ok(n === 600 && negado && !negado.permitido && negado.limite === 600,
    "L-TS-13", "global memoria: 600 permitidos, 601 denegado limite 600");
}

// L-TS-14 memoria: uso normal, 3 verificaciones seguidas permitidas.
{
  _soloPruebasLimpiarMemoria();
  const restos = [];
  for (let i = 0; i < 3; i++) {
    const r = await verificarLimite(null, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.31",
      token: "token-ts-14", ahoraMs: BASE_MS,
    });
    restos.push(r.permitido ? r.restantes : -1);
  }
  ok(restos.join(",") === "9,8,7", "L-TS-14",
    "uso normal: 3 verificaciones permitidas restantes 9, 8, 7");
}

// L-TS-15 hash: SHA-256 conocido, determinista, distinto por token.
{
  const h1 = await hashTokenParaLimite("abc");
  const h2 = await hashTokenParaLimite("abc");
  const h3 = await hashTokenParaLimite("abd");
  ok(h1 === "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    && h1 === h2 && h1 !== h3 && h1 !== "abc",
    "L-TS-15", "hash: SHA-256 de abc coincide con el valor conocido, determinista y distinto para abd");
}

// L-TS-16 memoria: token vacio no crea clave de token y no bloquea.
{
  _soloPruebasLimpiarMemoria();
  let n = 0;
  for (let i = 0; i < 11; i++) {
    const r = await verificarLimite(null, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.32",
      token: "", ahoraMs: BASE_MS,
    });
    if (r.permitido) n++;
  }
  const claves = _soloPruebasClavesMemoria();
  ok(n === 11 && !claves.some((k) => k.includes(":token:")),
    "L-TS-16", "token vacio: 11 permitidos, 0 claves de token creadas");
}

// L-TS-17 memoria: cambiar de identidad no evita el limite.
{
  _soloPruebasLimpiarMemoria();
  let nToken = 0;
  let negadoToken = null;
  for (let i = 0; i < 11; i++) {
    const r = await verificarLimite(null, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.4" + (i % 5),
      token: "token-ts-17-T", ahoraMs: BASE_MS,
    });
    if (r.permitido) nToken++;
    else negadoToken = r;
  }
  _soloPruebasLimpiarMemoria();
  let nIp = 0;
  let negadoIp = null;
  for (let i = 0; i < 21; i++) {
    const r = await verificarLimite(null, {
      endpoint: "verificar-recibo-publico", ip: "198.51.100.45",
      token: "token-ts-17-I" + (i % 5), ahoraMs: BASE_MS,
    });
    if (r.permitido) nIp++;
    else negadoIp = r;
  }
  ok(nToken === 10 && negadoToken && !negadoToken.permitido
    && nIp === 20 && negadoIp && !negadoIp.permitido,
    "L-TS-17", "sin evasion: mismo token desde 6 IP, 10 permitidos 11 denegado; misma IP con 5 tokens, 20 permitidos 21 denegado");
}

// L-TS-18 simulacion del flujo EF-01: limite antes que token vacio,
// cabeceras en todas las respuestas, 429 al exceder.
// Corre 61 s despues de BASE_MS: L-TS-01 a 05 dejaron 66 filas en
// la clave global de 60 s en BASE_MS y este caso debe medir sus
// propias claves, no esas. La ventana global de 60 s ya expiro.
{
  _soloPruebasLimpiarMemoria();
  const c = clienteSql();
  const ahora18 = BASE_MS + 61000;
  const vacio = await simularEF01(c, "POST", "198.51.100.50", "", ahora18);
  let n = 0;
  let resp429 = null;
  for (let i = 0; i < 11; i++) {
    const r = await simularEF01(c, "POST", "198.51.100.51", "token-ts-18", ahora18);
    if (r.status === 200) n++;
    else resp429 = r;
  }
  const metodo = await simularEF01(c, "GET", "198.51.100.51", "token-ts-18", ahora18);
  ok(vacio.status === 200 && vacio.cuerpo.valido === false && vacio.origen === "sql"
    && vacio.cabeceras["X-RateLimit-Remaining"] === "19"
    && n === 10 && resp429 && resp429.status === 429
    && resp429.cabeceras["retry-after"] === String(resp429.cuerpo.reintentar_en_segundos)
    && metodo.status === 405,
    "L-TS-18", "flujo EF-01: token vacio 200 con Remaining 19 origen sql, 10 con token 200, 11 es 429 con Retry-After, GET es 405");
}

// L-TS-19 postcondiciones: recibos intactos y limpieza de filas de prueba.
{
  const out = psql("select count(*), coalesce(sum(importe),0) from partners.recibos;");
  psql("delete from partners.limite_intentos where clave like 'verificar-recibo-publico:%' or clave like 'verificacion-credencial-asociado:%' or clave like 'preparar-qr-recibo:%' or clave like 'emitir-pdf-recibo:%';");
  const quedan = psql("select count(*) from partners.limite_intentos;");
  ok(out === "50|6020000" && quedan === "0", "L-TS-19",
    "postcondiciones: 50 recibos suma 6020000 centavos, 0 filas de limite tras limpiar");
}

console.log("RESUMEN TS PASA=" + pasa + " FALLO=" + fallo + " TOTAL=" + (pasa + fallo));
if (fallo > 0) {
  console.log("CASOS EN FALLO: " + fallos.join(", "));
  process.exit(1);
}
