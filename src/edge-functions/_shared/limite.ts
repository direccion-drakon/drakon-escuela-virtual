// limite.ts v2 — Límite de frecuencia compartido (PAPI-02).
// OT-DT-PARTNERS-04, Frente L. Reemplaza a limite.ts v1 (PARTNERS-03).
//
// QUÉ CAMBIA RESPECTO A v1
// v1 contaba solo en la memoria de cada aislado de Deno: cada aislado
// tenía su propio contador, el contador se perdía con cada despliegue,
// guardaba el token en claro como clave del mapa, el mapa crecía sin
// tope, devolvía solo true o false (sin Retry-After ni lugares
// restantes) y solo cubría los dos endpoints públicos. Las funciones
// con sesión (EF-02 y EF-03) no tenían límite alguno.
// v2 cuenta en Postgres con partners.consumir_limites (sql/
// 05-limite-frecuencia.sql): un solo conteo compartido por todas las
// Edge Functions, atómico entre llamadas concurrentes, con ventana
// deslizante. El token nunca sale en claro: la clave usa su hash
// SHA-256. Si la base de datos no responde, v2 cae a un limitador en
// memoria con las mismas reglas (nunca queda sin límite). La
// respuesta de rechazo es 429 con Retry-After y mensaje en claro.
//
// COMPATIBILIDAD
// Este archivo es JavaScript plano dentro de un .ts, sin anotaciones
// de tipo, para que corra igual en Deno y en Node. La exportación
// síncrona limiteExcedido de v1 se elimina a propósito: solo la
// usaban EF-01 y EF-04, ambas actualizadas a verificarLimite. Si
// algún otro código la importaba, fallará en el despliegue con un
// error de importación visible, en vez de seguir usando en silencio
// el limitador defectuoso.
//
// CLAVES (ninguna sale del servidor; solo las ve Postgres)
// endpoint:ip:<ip> — frena a quien cambia de token.
// endpoint:token:<sha256(token)> — frena a quien cambia de IP.
// endpoint:usuario:<user_id> — límite por asociado en EF-02 y EF-03.
// endpoint:recibo:<recibo_id> — frena el martilleo sobre un recibo.
// endpoint:global — tope por endpoint contra ráfagas distribuidas.
// El prefijo del endpoint separa los presupuestos: agotar EF-01 no
// bloquea EF-04, y viceversa.
//
// UMBRALES (ventana deslizante de 10 minutos, salvo global: 1 minuto)
// Públicos EF-01 y EF-04: 20 por IP, 10 por token. Un uso normal es
// de 1 a 3 verificaciones por persona, así que hay margen de sobra.
// Con sesión EF-02 y EF-03: 30 por usuario, 60 por IP, 10 por recibo.
// Un asociado normal genera menos de 5 QR o PDF por cada 10 minutos.
// Global: 600 por minuto por endpoint, solo como freno de emergencia.
//
// RESPUESTA DE RECHAZO
// HTTP 429, cabeceras Retry-After (segundos), X-RateLimit-Limit,
// X-RateLimit-Remaining (0) y X-RateLimit-Reset (epoch en segundos),
// y cuerpo {"error": "Demasiados intentos. Espera N segundos e
// inténtalo de nuevo.", "codigo": "LIMITE_FRECUENCIA",
// "reintentar_en_segundos": N}. El mismo cuerpo exista o no el
// token: el rechazo nunca revela si el token es válido. Las
// respuestas correctas también llevan las cabeceras X-RateLimit-*
// para que el cliente pueda espaciar sus intentos.
//
// RECUPERACIÓN
// Automática: cuando el intento más antiguo sale de la ventana, su
// lugar queda libre. Un intento rechazado no consume presupuesto ni
// alarga el bloqueo. No hay desbloqueo manual ni lista permanente.
//
// PARÁMETRO ahoraMs
// Solo para pruebas: permite viajar en el tiempo sin esperar 10
// minutos reales. Las Edge Functions nunca lo envían.

export const LIMITES = {
  "verificar-recibo-publico": {
    porIp: { ventanaSeg: 600, max: 20 },
    porToken: { ventanaSeg: 600, max: 10 },
    global: { ventanaSeg: 60, max: 600 },
  },
  "verificacion-credencial-asociado": {
    porIp: { ventanaSeg: 600, max: 20 },
    porToken: { ventanaSeg: 600, max: 10 },
    global: { ventanaSeg: 60, max: 600 },
  },
  "preparar-qr-recibo": {
    porUsuario: { ventanaSeg: 600, max: 30 },
    porIp: { ventanaSeg: 600, max: 60 },
    porRecibo: { ventanaSeg: 600, max: 10 },
    global: { ventanaSeg: 60, max: 600 },
  },
  "emitir-pdf-recibo": {
    porUsuario: { ventanaSeg: 600, max: 30 },
    porIp: { ventanaSeg: 600, max: 60 },
    porRecibo: { ventanaSeg: 600, max: 10 },
    global: { ventanaSeg: 60, max: 600 },
  },
};

// Tope del limitador en memoria (respaldo). Al llegar, se descarta
// la clave más antigua. Sin este tope, v1 podía crecer sin límite.
const MAX_CLAVES_MEMORIA = 10000;
const registrosMemoria = new Map();

export function hashTokenParaLimite(token) {
  return crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  ).then((resumen) =>
    [...new Uint8Array(resumen)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

function controlesPara(endpoint, ip, tokenHash, usuarioId, reciboId) {
  const config = LIMITES[endpoint];
  if (!config) throw new Error("endpoint sin límites definidos: " + endpoint);
  const controles = [];
  if (config.porToken && tokenHash) {
    controles.push({
      clave: endpoint + ":token:" + tokenHash,
      ventana_seg: config.porToken.ventanaSeg,
      max: config.porToken.max,
    });
  }
  if (config.porUsuario && usuarioId) {
    controles.push({
      clave: endpoint + ":usuario:" + usuarioId,
      ventana_seg: config.porUsuario.ventanaSeg,
      max: config.porUsuario.max,
    });
  }
  if (config.porRecibo && reciboId) {
    controles.push({
      clave: endpoint + ":recibo:" + reciboId,
      ventana_seg: config.porRecibo.ventanaSeg,
      max: config.porRecibo.max,
    });
  }
  if (config.porIp && ip) {
    controles.push({
      clave: endpoint + ":ip:" + ip,
      ventana_seg: config.porIp.ventanaSeg,
      max: config.porIp.max,
    });
  }
  if (config.global) {
    controles.push({
      clave: endpoint + ":global",
      ventana_seg: config.global.ventanaSeg,
      max: config.global.max,
    });
  }
  return controles;
}

function resultadoDesdeFila(fila, origen) {
  return {
    permitido: fila.permitido === true,
    restantes: Number(fila.restantes ?? 0),
    limite: Number(fila.limite ?? 0),
    reintentarEnSeg: Number(fila.reintentar_en_seg ?? fila.reintentarEnSeg ?? 0),
    reinicioEpochSeg: fila.reinicio_en
      ? Math.floor(Date.parse(fila.reinicio_en) / 1000)
      : (fila.reinicioEpochSeg ?? 0),
    origen,
  };
}

// Limitador en memoria (respaldo si Postgres no responde). Misma
// semántica que partners.consumir_limites: ventana deslizante,
// todos los controles o ninguno, sin registrar intentos rechazados.
export function verificarLimiteMemoria(controles, ahoraMs) {
  const ahora = ahoraMs ?? Date.now();
  const revisados = [];
  for (const control of controles) {
    const ventanaMs = control.ventana_seg * 1000;
    const marcas = (registrosMemoria.get(control.clave) ?? [])
      .filter((m) => ahora - m < ventanaMs);
    if (marcas.length >= control.max) {
      const masAntigua = marcas[0];
      const espera = Math.max(1, Math.ceil((masAntigua + ventanaMs - ahora) / 1000));
      return {
        permitido: false,
        restantes: 0,
        limite: control.max,
        reintentarEnSeg: espera,
        reinicioEpochSeg: Math.floor((masAntigua + ventanaMs) / 1000),
        origen: "memoria",
      };
    }
    revisados.push({ control, marcas });
  }
  let restantesMin = null;
  let limiteMin = null;
  let reinicioMin = 0;
  for (const { control, marcas } of revisados) {
    const ventanaMs = control.ventana_seg * 1000;
    const restantes = control.max - marcas.length - 1;
    if (restantesMin === null || restantes < restantesMin) {
      restantesMin = restantes;
      limiteMin = control.max;
      reinicioMin = Math.floor(((marcas[0] ?? ahora) + ventanaMs) / 1000);
    }
    const lista = [...marcas, ahora];
    registrosMemoria.set(control.clave, lista);
    if (registrosMemoria.size > MAX_CLAVES_MEMORIA) {
      const masAntiguaClave = registrosMemoria.keys().next().value;
      registrosMemoria.delete(masAntiguaClave);
    }
  }
  return {
    permitido: true,
    restantes: restantesMin ?? 0,
    limite: limiteMin ?? 0,
    reintentarEnSeg: 0,
    reinicioEpochSeg: reinicioMin,
    origen: "memoria",
  };
}

// Solo para pruebas: expone las claves del respaldo en memoria para
// comprobar que ningún token en claro queda guardado. Las claves
// contienen hashes, nunca tokens.
export function _soloPruebasClavesMemoria() {
  return [...registrosMemoria.keys()];
}

// Solo para pruebas: vacía el respaldo en memoria entre casos.
export function _soloPruebasLimpiarMemoria() {
  registrosMemoria.clear();
}

// Revisa el límite para una petición.
// cliente: cliente Supabase con .rpc (o null para usar solo memoria).
// opciones: { endpoint, ip, token, usuarioId, reciboId, ahoraMs }.
// ahoraMs es solo para pruebas; en producción se omite.
export async function verificarLimite(cliente, opciones) {
  const endpoint = opciones.endpoint;
  const ip = opciones.ip ?? "desconocida";
  const token = opciones.token ?? "";
  const usuarioId = opciones.usuarioId ?? "";
  const reciboId = opciones.reciboId ?? "";
  const ahoraMs = opciones.ahoraMs;
  const tokenHash = token ? await hashTokenParaLimite(token) : "";
  const controles = controlesPara(endpoint, ip, tokenHash, usuarioId, reciboId);
  if (cliente && typeof cliente.rpc === "function") {
    try {
      const parametros = { p_controles: controles };
      if (ahoraMs !== undefined && ahoraMs !== null) {
        parametros.p_ahora = new Date(ahoraMs).toISOString();
      }
      const { data, error } = await cliente.rpc("consumir_limites", parametros);
      if (error) throw new Error(error.message ?? "error de RPC");
      const fila = Array.isArray(data) ? data[0] : data;
      if (!fila || typeof fila.permitido !== "boolean") {
        throw new Error("respuesta de RPC sin fila de límite");
      }
      return resultadoDesdeFila(fila, "sql");
    } catch {
      // La base de datos no responde: se sigue limitando en memoria
      // con las mismas reglas, nunca se deja pasar sin límite.
      return verificarLimiteMemoria(controles, ahoraMs);
    }
  }
  return verificarLimiteMemoria(controles, ahoraMs);
}

export function cabecerasLimite(resultado) {
  return {
    "content-type": "application/json",
    "X-RateLimit-Limit": String(resultado.limite),
    "X-RateLimit-Remaining": String(resultado.restantes),
    "X-RateLimit-Reset": String(resultado.reinicioEpochSeg),
  };
}

// Respuesta 429 lista para devolver. Mismo cuerpo exista o no el
// token: nunca revela si el token es válido ni qué control negó.
export function respuestaLimite(resultado) {
  const espera = Math.max(1, resultado.reintentarEnSeg || 1);
  return new Response(
    JSON.stringify({
      error: "Demasiados intentos. Espera " + espera + " segundos e inténtalo de nuevo.",
      codigo: "LIMITE_FRECUENCIA",
      reintentar_en_segundos: espera,
    }),
    {
      status: 429,
      headers: {
        ...cabecerasLimite(resultado),
        "Retry-After": String(espera),
      },
    },
  );
}
