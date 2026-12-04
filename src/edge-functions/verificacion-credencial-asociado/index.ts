// EF-04 verificacion_credencial_asociado (INC-05).
// Endpoint público por hash con límite de frecuencia. Recibe { token },
// verifica por hash con la RPC verificar_credencial_asociado y devuelve
// solo vigente, institución y registro. Nunca devuelve datos personales
// ni registra el token.
// Límite de frecuencia (PAPI-02, Frente L, OT-DT-PARTNERS-04):
// 20 intentos por IP y 10 por token cada 10 minutos, más tope global
// de 600 por minuto, contados en Postgres con _shared/limite.ts. Su
// presupuesto es independiente del de EF-01: agotar uno no bloquea
// el otro. El rechazo es 429 con Retry-After y el mismo cuerpo exista
// o no el token. Las respuestas correctas llevan cabeceras
// X-RateLimit-*.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";
import { verificarLimite, respuestaLimite, cabecerasLimite } from "../_shared/limite.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

Deno.serve(async (req) => {
  const cors = {"Access-Control-Allow-Origin":"*", "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods":"POST, OPTIONS"};
  if(req.method === "OPTIONS") return new Response(null,{status:204,headers:cors});
  const responder = (body, status=200, headers={}) => new Response(JSON.stringify(body),{status,headers:{...cors,"content-type":"application/json",...headers}});
  if (req.method !== "POST") {
    return responder({error:"método no permitido"},405);
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "desconocida";
  let cuerpo = {};
  try { cuerpo = await req.json(); } catch { cuerpo = {}; }
  const token = typeof cuerpo.token === "string" ? cuerpo.token : "";
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { db: { schema: "partners" } });
  const limite = await verificarLimite(supabase, {
    endpoint: "verificacion-credencial-asociado",
    ip,
    token,
  });
  if (limite.origen !== "sql") return responder({error:"Verificación temporalmente no disponible"},503);
  if (!limite.permitido) {
    const rechazo = respuestaLimite(limite); const h = new Headers(rechazo.headers); for(const [k,v] of Object.entries(cors)) h.set(k,v); return new Response(rechazo.body,{status:429,headers:h});
  }
  if (!token) {
    return responder({vigente:false,institucion:"Grupo DRAKON",registro:"CE0059-OC181-25"},200,cabecerasLimite(limite));
  }
  const { data, error } = await supabase.rpc("verificar_credencial_asociado", { p_token: token });
  if (error) {
    return responder({error:"Verificación temporalmente no disponible"},503);
  }
  return responder(data,200,cabecerasLimite(limite));
});
