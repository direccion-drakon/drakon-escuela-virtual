// EF-02 preparar_qr_recibo (INC-24, H2, PSEG-19).
// Sesión verificada (alumno dueño del recibo o DG). Reutiliza la
// credencial guardada si existe; si no, crea una: token de 32 bytes,
// hash SHA-256, cifrado AES-256-GCM con IV de 12 bytes y el folio como
// dato adicional autenticado. Guarda solo hash + cifrado + key_id con
// la RPC registrar_credencial_recibo. Genera el QR con un generador
// local sin red: esta función devuelve la carga útil (URL de
// verificación con el token); el portal la convierte en imagen QR con
// su generador local. Nunca envía el token a servicios externos ni lo
// registra en logs. La clave AES vive en los secretos RECIBO_AES_KEY
// (base64, 32 bytes) y RECIBO_AES_KEY_ID; su custodia y rotación son
// D-10, pendiente de DG o DT.
// Límite de frecuencia (PAPI-02, Frente L, OT-DT-PARTNERS-04):
// 30 intentos por usuario, 60 por IP y 10 por recibo cada 10
// minutos, más tope global de 600 por minuto, contados en Postgres
// con _shared/limite.ts. Se revisa después de verificar la sesión y
// antes de tocar la credencial. El rechazo es 429 con Retry-After.
// Corrección OT-DT-PARTNERS-05, Frente A (2026-12-04):
// - es_mi_inscripcion y es_dg se invocan con clienteUsuario, no con
//   el cliente service_role: ambas funciones leen auth.uid() del JWT
//   del llamante, y con service_role auth.uid() es NULL, así que
//   siempre devolvían falso y todo llamante recibía 403. El select ya
//   incluía inscripcion_id (línea 62 original) y se conserva.
// - Cualquier error de esas RPC deniega (403): nunca se genera el QR
//   sin titularidad acreditada. registrar_credencial_recibo sigue por
//   servicio: su guarda admite service_role por diseño.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";
import { generarToken, hashToken, importarClave, cifrarToken } from "../_shared/crypto-recibo.ts";
import { verificarLimite, respuestaLimite } from "../_shared/limite.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const RECIBO_AES_KEY = Deno.env.get("RECIBO_AES_KEY") ?? "";
const RECIBO_AES_KEY_ID = Deno.env.get("RECIBO_AES_KEY_ID") ?? "";
const URL_VERIFICACION = Deno.env.get("URL_VERIFICACION_RECIBO") ?? "";

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "método no permitido" }), { status: 405, headers: { "content-type": "application/json" } });
  }
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "sesión requerida" }), { status: 401, headers: { "content-type": "application/json" } });
  }
  const clienteUsuario = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: auth } },
    db: { schema: "partners" },
  });
  const { data: usuario, error: errorUsuario } = await clienteUsuario.auth.getUser();
  if (errorUsuario || !usuario?.user) {
    return new Response(JSON.stringify({ error: "sesión inválida" }), { status: 401, headers: { "content-type": "application/json" } });
  }
  let cuerpo = {};
  try { cuerpo = await req.json(); } catch { cuerpo = {}; }
  const reciboId = typeof cuerpo.recibo_id === "string" ? cuerpo.recibo_id : "";
  if (!reciboId) {
    return new Response(JSON.stringify({ error: "recibo_id obligatorio" }), { status: 400, headers: { "content-type": "application/json" } });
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
    return respuestaLimite(limite);
  }
  const { data: recibo, error: errorRecibo } = await servicio.from("recibos").select("id,folio,inscripcion_id").eq("id", reciboId).single();
  if (errorRecibo || !recibo) {
    return new Response(JSON.stringify({ error: "recibo no encontrado" }), { status: 404, headers: { "content-type": "application/json" } });
  }
  // Solo el alumno dueño del recibo o DG (es_dg en el servidor).
  // Titularidad en el contexto autenticado del llamante: es_mi_inscripcion
  // y es_dg leen auth.uid() del JWT, por eso se invocan con
  // clienteUsuario (token del llamante) y no con servicio (service_role
  // sin sub de usuario). Un error de la RPC deniega: sin titularidad
  // acreditada no se genera el QR.
  const { data: esDueno, error: errorDueno } = await clienteUsuario.rpc("es_mi_inscripcion", { p_inscripcion_id: recibo.inscripcion_id });
  const { data: esDg, error: errorDg } = await clienteUsuario.rpc("es_dg");
  if (errorDueno || errorDg || (!esDueno && !esDg)) {
    return new Response(JSON.stringify({ error: "sin permiso sobre este recibo" }), { status: 403, headers: { "content-type": "application/json" } });
  }
  if (!URL_VERIFICACION || !URL_VERIFICACION.startsWith("https://") || !RECIBO_AES_KEY || !RECIBO_AES_KEY_ID) {
    return new Response(JSON.stringify({ error: "configuración de recibos incompleta" }), { status: 503, headers: { "content-type": "application/json" } });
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
    return new Response(JSON.stringify({ folio: recibo.folio, qr_payload: URL_VERIFICACION + "?token=" + token, reutilizada: true }), { headers: { "content-type": "application/json" } });
  }
  if (!RECIBO_AES_KEY || !RECIBO_AES_KEY_ID) {
    return new Response(JSON.stringify({ error: "clave de recibo no configurada (D-10)" }), { status: 500, headers: { "content-type": "application/json" } });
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
    return new Response(JSON.stringify({ error: "no se pudo guardar la credencial" }), { status: 500, headers: { "content-type": "application/json" } });
  }
  return new Response(JSON.stringify({ folio: recibo.folio, qr_payload: URL_VERIFICACION + "?token=" + token, reutilizada: false }), { headers: { "content-type": "application/json" } });
});
