// EF-01 verificar_recibo_publico (INC-24, PSEG-13, PFIN-24).
// Endpoint público: recibe { token }, calcula SHA-256 en el servidor,
// busca por hash con la RPC verificar_recibo_publico y devuelve solo
// valido, folio y emisor. Nunca registra el token ni devuelve nombre,
// sede ni importe.
// Límite de frecuencia (PAPI-02, Frente L, OT-DT-PARTNERS-04):
// 20 intentos por IP y 10 por token cada 10 minutos, más tope global
// de 600 por minuto, contados en Postgres con _shared/limite.ts.
// El rechazo es 429 con Retry-After y el mismo cuerpo exista o no el
// token. Las respuestas correctas llevan cabeceras X-RateLimit-*.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";
import { verificarLimite, respuestaLimite, cabecerasLimite } from "../_shared/limite.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "método no permitido" }), { status: 405, headers: { "content-type": "application/json" } });
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconocida";
  let cuerpo = {};
  try { cuerpo = await req.json(); } catch { cuerpo = {}; }
  const token = typeof cuerpo.token === "string" ? cuerpo.token : "";
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { db: { schema: "partners" } });
  const limite = await verificarLimite(supabase, {
    endpoint: "verificar-recibo-publico",
    ip,
    token,
  });
  if (!limite.permitido) {
    // No revelar si el token existe: la misma respuesta de bloqueo.
    return respuestaLimite(limite);
  }
  if (!token) {
    return new Response(JSON.stringify({ valido: false, folio: null, emisor: "Grupo DRAKON" }), { headers: cabecerasLimite(limite) });
  }
  const { data, error } = await supabase.rpc("verificar_recibo_publico", { p_token: token });
  if (error) {
    return new Response(JSON.stringify({ valido: false, folio: null, emisor: "Grupo DRAKON" }), { headers: cabecerasLimite(limite) });
  }
  return new Response(JSON.stringify(data), { headers: cabecerasLimite(limite) });
});
