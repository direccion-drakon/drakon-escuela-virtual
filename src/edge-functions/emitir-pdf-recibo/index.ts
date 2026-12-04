// EF-03 emitir_pdf_recibo.
// Genera el recibo institucional con folio, QR (carga útil de EF-02),
// importes y la leyenda de recibo administrativo que no sustituye al
// CFDI. Solo DG y el titular del recibo.
// NOTA DE ALCANCE: esta función devuelve HTML institucional listo para
// imprimir a PDF desde el navegador (window.print). La generación de un
// PDF binario en el servidor requiere una librería compatible con Deno,
// decisión pendiente de DT antes del piloto; el HTML aquí es el mismo
// contenido que llevaría ese PDF y sustituye al prototipo imprimible
// del navegador (AS-03-IMPRESION.md).
// Límite de frecuencia (PAPI-02, Frente L, OT-DT-PARTNERS-04):
// 30 intentos por usuario, 60 por IP y 10 por recibo cada 10
// minutos, más tope global de 600 por minuto, contados en Postgres
// con _shared/limite.ts. Se revisa después de verificar la sesión y
// antes de leer el recibo. El rechazo es 429 con Retry-After.
// Corrección OT-DT-PARTNERS-05, Frente A (2026-12-04):
// - El select del recibo incluye inscripcion_id: antes faltaba y
//   es_mi_inscripcion recibía indefinido.
// - es_mi_inscripcion y es_dg se invocan con clienteUsuario, no con
//   el cliente service_role: ambas funciones leen auth.uid() del JWT
//   del llamante, y con service_role auth.uid() es NULL, así que
//   siempre devolvían falso y todo llamante recibía 403.
// - Cualquier error de esas RPC deniega (403): nunca se emite el PDF
//   sin titularidad acreditada.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";
import { verificarLimite, respuestaLimite } from "../_shared/limite.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function escapar(texto) {
  return String(texto ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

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
    endpoint: "emitir-pdf-recibo",
    ip,
    usuarioId: usuario.user.id,
    reciboId,
  });
  if (!limite.permitido) {
    return respuestaLimite(limite);
  }
  const { data: recibo, error: errorRecibo } = await servicio.from("recibos").select("id,folio,concepto,mensualidad,importe,fecha,estado,inscripcion_id").eq("id", reciboId).single();
  if (errorRecibo || !recibo) {
    return new Response(JSON.stringify({ error: "recibo no encontrado" }), { status: 404, headers: { "content-type": "application/json" } });
  }
  // Titularidad en el contexto autenticado del llamante: es_mi_inscripcion
  // y es_dg leen auth.uid() del JWT, por eso se invocan con
  // clienteUsuario (token del llamante) y no con servicio (service_role
  // sin sub de usuario). Un error de la RPC deniega: sin titularidad
  // acreditada no se emite el PDF.
  const { data: esDueno, error: errorDueno } = await clienteUsuario.rpc("es_mi_inscripcion", { p_inscripcion_id: recibo.inscripcion_id });
  const { data: esDg, error: errorDg } = await clienteUsuario.rpc("es_dg");
  if (errorDueno || errorDg || (!esDueno && !esDg)) {
    return new Response(JSON.stringify({ error: "sin permiso sobre este recibo" }), { status: 403, headers: { "content-type": "application/json" } });
  }
  const pesos = (recibo.importe / 100).toFixed(2);
  const html = "<!DOCTYPE html><html lang=\"es\"><head><meta charset=\"UTF-8\">"
    + "<title>Recibo " + escapar(recibo.folio) + " - DRAKON</title>"
    + "<style>body{font-family:Arial,sans-serif;margin:40px;color:#111}h1{color:#66552c}.folio{font-size:20px;font-weight:bold}.leyenda{margin-top:30px;font-size:12px;color:#555}</style></head><body>"
    + "<h1>Grupo DRAKON SHOP BARBER S.A.S.</h1>"
    + "<p class=\"folio\">Recibo " + escapar(recibo.folio) + "</p>"
    + "<p>Concepto: " + escapar(recibo.concepto) + (recibo.mensualidad ? " - mensualidad " + recibo.mensualidad : "") + "</p>"
    + "<p>Importe: $" + pesos + " MXN</p>"
    + "<p>Fecha: " + escapar(recibo.fecha) + "</p>"
    + "<p>Estado: " + escapar(recibo.estado) + "</p>"
    + "<p>Registro SEP-CONOCER CE0059-OC181-25</p>"
    + "<p class=\"leyenda\">Recibo administrativo. No sustituye al CFDI.</p>"
    + "<script>window.print();<\/script></body></html>";
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
});
