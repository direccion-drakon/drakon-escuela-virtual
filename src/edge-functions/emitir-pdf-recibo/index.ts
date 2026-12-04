// EF-03 emitir_pdf_recibo.
// Genera el recibo institucional con folio, QR (carga útil de EF-02),
// importes y la leyenda de recibo administrativo que no sustituye al
// CFDI. Solo DG y el titular del recibo.
// INCORPORADO OT-DT-PARTNERS-08-LU, fusión 2026-12-04 (candidato
// independiente OT-DT-PARTNERS-07, Frente C, COORD-02): incorpora el
// código QR al recibo. El QR se genera EN EL SERVIDOR con la
// biblioteca vendorizada qrcode-generator 1.4.4 (MIT, sin CDN) y se
// incrusta como data-URL PNG en la plantilla. La URL del QR es la
// canónica ?token= en verificar-recibo.html.
// SIN DESPLEGAR: incorporado al árbol consolidado de pruebas, no
// desplegado; DT conserva despliegue y pruebas reales. QR OBLIGATORIO
// (decisión DT, dictamen consolidado 04-DIC-2026): sin QR no hay
// emisión (error 502). URL_VERIFICACION_RECIBO explícita, sin
// fallback a producción.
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
// La llamada interna a EF-02 (preparar-qr-recibo) cuenta además en
// el límite de EF-02 (10 por recibo cada 10 minutos); si EF-02 la
// rechaza, o el QR no puede generarse por cualquier causa, la emisión
// FALLA con error 502 (QR obligatorio, decisión DT 04-DIC-2026) y
// nunca se emite sin titularidad acreditada ni sin QR.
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
import { construirUrlVerificacion, generarQrPngDataUrl } from "./qr-png.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const URL_VERIFICACION_RECIBO = Deno.env.get("URL_VERIFICACION_RECIBO") ?? ""; // Explícita, sin fallback a producción (OT-DT-PARTNERS-08).

function escapar(texto) {
  return String(texto ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

Deno.serve(async (req) => {
  const cors = {"Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods":"POST, OPTIONS"};
  if(req.method === "OPTIONS") return new Response(null,{status:204,headers:cors});
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "método no permitido" }), { status: 405, headers: { "content-type": "application/json", ...cors } });
  }
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ error: "sesión requerida" }), { status: 401, headers: { "content-type": "application/json", ...cors } });
  }
  const clienteUsuario = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: auth } },
    db: { schema: "partners" },
  });
  const { data: usuario, error: errorUsuario } = await clienteUsuario.auth.getUser();
  if (errorUsuario || !usuario?.user) {
    return new Response(JSON.stringify({ error: "sesión inválida" }), { status: 401, headers: { "content-type": "application/json", ...cors } });
  }
  let cuerpo = {};
  try { cuerpo = await req.json(); } catch { cuerpo = {}; }
  const reciboId = typeof cuerpo.recibo_id === "string" ? cuerpo.recibo_id : "";
  if (!reciboId) {
    return new Response(JSON.stringify({ error: "recibo_id obligatorio" }), { status: 400, headers: { "content-type": "application/json", ...cors } });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconocida";
  const servicio = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { db: { schema: "partners" } });
  const limite = await verificarLimite(servicio, {
    endpoint: "emitir-pdf-recibo",
    ip,
    usuarioId: usuario.user.id,
    reciboId,
  });
  if (limite.origen !== "sql") return new Response(JSON.stringify({error:"Servicio temporalmente no disponible"}), {status:503,headers:{"content-type":"application/json",...cors}});
  if (!limite.permitido) {
    const rechazo = respuestaLimite(limite); const h = new Headers(rechazo.headers); for(const [k,v] of Object.entries(cors)) h.set(k,v); return new Response(rechazo.body,{status:429,headers:h});
  }
  const { data: recibo, error: errorRecibo } = await servicio.from("recibos").select("id,folio,concepto,mensualidad,importe,fecha,estado,inscripcion_id").eq("id", reciboId).single();
  if (errorRecibo || !recibo) {
    return new Response(JSON.stringify({ error: "recibo no encontrado" }), { status: 404, headers: { "content-type": "application/json", ...cors } });
  }
  // Titularidad en el contexto autenticado del llamante: es_mi_inscripcion
  // y es_dg leen auth.uid() del JWT, por eso se invocan con
  // clienteUsuario (token del llamante) y no con servicio (service_role
  // sin sub de usuario). Un error de la RPC deniega: sin titularidad
  // acreditada no se emite el PDF.
  const { data: esDueno, error: errorDueno } = await clienteUsuario.rpc("es_mi_inscripcion", { p_inscripcion_id: recibo.inscripcion_id });
  const { data: esDg, error: errorDg } = await clienteUsuario.rpc("es_dg");
  if (errorDueno || errorDg || (!esDueno && !esDg)) {
    return new Response(JSON.stringify({ error: "sin permiso sobre este recibo" }), { status: 403, headers: { "content-type": "application/json", ...cors } });
  }
  const pesos = (recibo.importe / 100).toFixed(2);
  // QR DE VERIFICACIÓN (COORD-02, OT-DT-PARTNERS-07 Frente C;
  // INCORPORADO OT-DT-PARTNERS-08-LU): se pide la carga útil a EF-02
  // con el MISMO encabezado Authorization del llamante (nunca con
  // service_role: EF-02 verifica la titularidad con auth.uid() del
  // JWT). De la carga útil solo se extrae el token y se construye la
  // URL canónica ?token= en verificar-recibo.html; el QR se genera en
  // el servidor y se incrusta como data-URL PNG.
  // QR OBLIGATORIO (decisión DT, dictamen consolidado 04-DIC-2026):
  // si el QR no puede generarse (EF-02 falla, límite, D-10, red, o
  // URL_VERIFICACION_RECIBO sin configurar), la emisión FALLA con
  // error 502 y NO se entrega el recibo sin QR. El token nunca se
  // registra en logs.
  if (!URL_VERIFICACION_RECIBO || !URL_VERIFICACION_RECIBO.startsWith("https://")) {
    return new Response(JSON.stringify({ error: "QR no disponible: configuración de verificación incompleta", codigo: "QR_NO_DISPONIBLE" }), { status: 502, headers: { "content-type": "application/json", ...cors } });
  }
  let bloqueQr = "";
  try {
    const respuestaQr = await fetch(SUPABASE_URL + "/functions/v1/preparar-qr-recibo", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": auth, "apikey": SUPABASE_ANON_KEY },
      body: JSON.stringify({ recibo_id: reciboId }),
    });
    if (!respuestaQr.ok) throw new Error("EF-02 respondió " + respuestaQr.status);
    const datosQr = await respuestaQr.json();
    if (!datosQr || typeof datosQr.qr_payload !== "string") throw new Error("EF-02 sin qr_payload");
    const urlVerificacion = construirUrlVerificacion(datosQr.qr_payload, URL_VERIFICACION_RECIBO);
    const qrDataUrl = await generarQrPngDataUrl(urlVerificacion);
    bloqueQr = "<div class=\"qr\"><img src=\"" + qrDataUrl + "\" alt=\"Código QR de verificación del recibo\">"
      + "<p>Verificar este recibo: " + escapar(urlVerificacion) + "</p></div>";
  } catch (e) {
    console.error("EF-03: QR no disponible, emisión rechazada (502):", e instanceof Error ? e.message : "error");
    return new Response(JSON.stringify({ error: "QR no disponible: no se pudo generar el código de verificación", codigo: "QR_NO_DISPONIBLE" }), { status: 502, headers: { "content-type": "application/json", ...cors } });
  }
  const html = "<!DOCTYPE html><html lang=\"es\"><head><meta charset=\"UTF-8\">"
    + "<title>Recibo " + escapar(recibo.folio) + " - DRAKON</title>"
    + "<style>body{font-family:Arial,sans-serif;margin:40px;color:#111}h1{color:#66552c}.folio{font-size:20px;font-weight:bold}.leyenda{margin-top:30px;font-size:12px;color:#555}.qr{margin-top:24px}.qr img{width:180px;height:180px}.qr p{font-size:13px;word-break:break-all}</style></head><body>"
    + "<h1>Grupo DRAKON SHOP BARBER S.A.S.</h1>"
    + "<p class=\"folio\">Recibo " + escapar(recibo.folio) + "</p>"
    + "<p>Concepto: " + escapar(recibo.concepto) + (recibo.mensualidad ? " - mensualidad " + recibo.mensualidad : "") + "</p>"
    + "<p>Importe: $" + pesos + " MXN</p>"
    + "<p>Fecha: " + escapar(recibo.fecha) + "</p>"
    + "<p>Estado: " + escapar(recibo.estado) + "</p>"
    + "<p>Registro SEP-CONOCER CE0059-OC181-25</p>"
    + bloqueQr
    + "<p class=\"leyenda\">Recibo administrativo. No sustituye al CFDI.</p>"
    + "<script>window.print();<\/script></body></html>";
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", ...cors } });
});
