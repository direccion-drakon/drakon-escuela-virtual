// EF-05 tarea_diaria_avisos.
// Tarea programada diaria: invoca sincronizar_avisos con la fecha de
// hoy en America/Mexico_City. Se ejecuta con service_role (la RPC
// admite la identidad de tarea programada). El envío real por correo
// queda fuera: sin proveedor (D-06), los avisos solo se registran y se
// muestran en el portal. Se invoca con el programador de Supabase o
// con pg_cron; el secreto CRON_SECRETO protege la invocación HTTP.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CRON_SECRETO = Deno.env.get("CRON_SECRETO") ?? "";

Deno.serve(async (req) => {
  const secreto = req.headers.get("x-cron-secreto") ?? "";
  if (!CRON_SECRETO || secreto !== CRON_SECRETO) {
    return new Response(JSON.stringify({ error: "no autorizado" }), { status: 401, headers: { "content-type": "application/json" } });
  }
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { db: { schema: "partners" } });
  const { data, error } = await supabase.rpc("sincronizar_avisos", { p_hoy: hoy });
  if (error) {
    return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: { "content-type": "application/json" } });
  }
  return new Response(JSON.stringify({ hoy, avisos_creados: data }), { headers: { "content-type": "application/json" } });
});
