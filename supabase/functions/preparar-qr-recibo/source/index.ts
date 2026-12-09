import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";
import { generarToken, hashToken, importarClave, cifrarToken } from "../_shared/crypto-recibo.ts";
import { verificarLimite, respuestaLimite } from "../_shared/limite.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RECIBO_AES_KEY = Deno.env.get("RECIBO_AES_KEY") ?? "";
const RECIBO_AES_KEY_ID = Deno.env.get("RECIBO_AES_KEY_ID") ?? "";
const URL_VERIFICACION = Deno.env.get("URL_VERIFICACION_RECIBO") ?? "";

// PARCHE PROPUESTO OT-DT-PARTNERS-27, Frente A (2026-12-05):
// EF-02 no tenia ningun manejo CORS (preflight OPTIONS -> 405 sin
// cabeceras). Se aplica el mismo bloque CORS de EF-01 (L18-L20).
// PROPUESTA pendiente de dictamen de DT: NO desplegar sin su
// aprobacion. Si DT lo aprueba, este archivo reemplaza al
// index.ts verificado (SHA 7357f7d9...) y debe registrarse el
// nuevo SHA-256. Si DT confirma por escrito que el gateway cubre
// el preflight con verify_jwt ON, el parche no hace falta.
const cors = {"Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods":"POST, OPTIONS"};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null,{status:204,headers:cors});
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "método no permitido" }), { status: 405, headers: { ...cors, "content-type": "application/json" } });
  }
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "sesión requerida" }), { status: 401, headers: { ...cors, "content-type": "application/json" } });
  }
  const clienteUsuario = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: auth } },
    db: { schema: "partners" },
  });
  const { data: usuario, error: errorUsuario } = await clienteUsuario.auth.getUser();
  if (errorUsuario || !usuario?.user) {
    return new Response(JSON.stringify({ error: "sesión inválida" }), { status: 401, headers: { ...cors, "content-type": "application/json" } });
  }
  let cuerpo = {};
  try { cuerpo = await req.json(); } catch { cuerpo = {}; }
  const reciboId = typeof cuerpo.recibo_id === "string" ? cuerpo.recibo_id : "";
  if (!reciboId) {
    return new Response(JSON.stringify({ error: "recibo_id obligatorio" }), { status: 400, headers: { ...cors, "content-type": "application/json" } });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconocida";
  const servicio = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { db: { schema: "partners" } });
  const limite = await verificarLimite(servicio, {
    endpoint: "preparar-qr-recibo",
    ip,
    usuarioId: usuario.user.id,
    reciboId,
  });
  if (limite.origen !== "sql") return new Response(JSON.stringify({error:"Servicio temporalmente no disponible"}), {status:503,headers:{"content-type":"application/json"}});
  if (!limite.permitido) {
    const rechazo = respuestaLimite(limite); const h = new Headers(rechazo.headers); for(const [k,v] of Object.entries(cors)) h.set(k,v); return new Response(rechazo.body,{status:429,headers:h});
  }
  const { data: esDg, error: errorDg } = await clienteUsuario.rpc("es_dg");
  if (errorDg || !esDg) {
    return new Response(JSON.stringify({ error: "solo Dirección General puede preparar recibos" }), { status: 403, headers: { ...cors, "content-type": "application/json" } });
  }
  const { data: recibo, error: errorRecibo } = await servicio.from("recibos").select("id,folio").eq("id", reciboId).single();
  if (errorRecibo || !recibo) {
    return new Response(JSON.stringify({ error: "recibo no encontrado" }), { status: 404, headers: { ...cors, "content-type": "application/json" } });
  }
  if (!URL_VERIFICACION || !URL_VERIFICACION.startsWith("https://") || !RECIBO_AES_KEY || !RECIBO_AES_KEY_ID) {
    return new Response(JSON.stringify({ error: "configuración de recibos incompleta" }), { status: 503, headers: { ...cors, "content-type": "application/json" } });
  }
  const { data: existente } = await servicio.from("credenciales_recibo").select("id,token_hash,cifrado,key_id").eq("recibo_id", reciboId).single();
  if (existente) {
    // La credencial guardada no contiene el token: no se puede
    // reconstruir la carga útil sin descifrar con la clave vigente.
    // Se descifra aquí (solo en memoria) para devolver la URL.
    const { descifrarToken } = await import("../_shared/crypto-recibo.ts");
    const claveVieja = Deno.env.get("RECIBO_AES_KEY_" + existente.key_id) ?? RECIBO_AES_KEY;
    const clave = await importarClave(claveVieja);
    const token = await descifrarToken(existente.cifrado, recibo.folio, clave);
    return new Response(JSON.stringify({ folio: recibo.folio, qr_payload: URL_VERIFICACION + "?token=" + token, reutilizada: true }), { headers: { ...cors, "content-type": "application/json" } });
  }
  if (!RECIBO_AES_KEY || !RECIBO_AES_KEY_ID) {
    return new Response(JSON.stringify({ error: "clave de recibo no configurada (D-10)" }), { status: 500, headers: { ...cors, "content-type": "application/json" } });
  }
  const token = generarToken();
  const tokenHash = await hashToken(token);
  const clave = await importarClave(RECIBO_AES_KEY);
  const cifrado = await cifrarToken(token, recibo.folio, clave);
  const { error: errorGuardar } = await servicio.rpc("registrar_credencial_recibo", {
    p_recibo_id: reciboId,
    p_token_hash: tokenHash,
    p_cifrado: { ...cifrado, key_id: RECIBO_AES_KEY_ID },
    p_key_id: RECIBO_AES_KEY_ID,
  });
  if (errorGuardar) {
    return new Response(JSON.stringify({ error: "no se pudo guardar la credencial" }), { status: 500, headers: { ...cors, "content-type": "application/json" } });
  }
  return new Response(JSON.stringify({ folio: recibo.folio, qr_payload: URL_VERIFICACION + "?token=" + token, reutilizada: false }), { headers: { ...cors, "content-type": "application/json" } });
});
