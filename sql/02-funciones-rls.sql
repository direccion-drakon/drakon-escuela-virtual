-- ============================================================================
-- OT-DT-PARTNERS-03, Frente B — 02-funciones-rls.sql
-- Funciones de apoyo (diseno seccion 3), politicas RLS (seccion 4) y
-- permisos de tabla para los roles web.
-- Adaptaciones:
--   A-DG: es_dg() = perfiles.rol = 'administrador' AND autorizado IS
--     TRUE, identico a la funcion real es_administrador() de drakon17.
--     El rol 'direccion_general' y el estado 'activo' del diseno no
--     existen en el esquema real (ver 00b).
--   A-RLS-INS: el INSERT directo de preinscripciones por asociado exige
--     ademas es_asociado_activo(asociado_id): el texto del diseno solo
--     pide asociado_id = mi_asociado_id(), pero PF-07 y PSEG-07 exigen
--     rechazar al asociado pendiente; la RPC lo valida igual. Sin este
--     refuerzo un pendiente podria insertar por SQL directo.
--   A-SEQ: sin GRANT y sin politicas sobre secuencias_recibo y
--     secuencias_folio: solo las RPC SECURITY DEFINER las tocan.
-- ============================================================================

-- ---- 3. Funciones de apoyo -------------------------------------------------

create or replace function partners.es_dg()
returns boolean
language sql
stable security definer
set search_path to 'partners', 'public'
as $func$
  select exists (
    select 1 from public.perfiles
     where id = auth.uid()
       and rol = 'administrador'
       and autorizado is true
  );
$func$;

create or replace function partners.es_asociado_activo(p_asociado_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'partners', 'public'
as $func$
  select exists (
    select 1 from partners.asociados
     where id = p_asociado_id
       and user_id = auth.uid()
       and estado = 'activo'
  );
$func$;

create or replace function partners.mi_asociado_id()
returns uuid
language sql
stable security definer
set search_path to 'partners', 'public'
as $func$
  select id from partners.asociados where user_id = auth.uid() limit 1;
$func$;

create or replace function partners.es_mi_inscripcion(p_inscripcion_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'partners', 'public'
as $func$
  select exists (
    select 1 from public.inscripciones
     where id = p_inscripcion_id
       and perfil_id = auth.uid()
  );
$func$;

create or replace function partners.periodo_comision(p_fecha timestamptz)
returns text
language sql
immutable
as $func$
  select to_char(timezone('America/Mexico_City', p_fecha), 'YYYY-MM');
$func$;

-- Propuesta de vencimientos (D-01, pendiente de confirmacion DG o DT).
-- Devuelve jsonb con inscripcion (fecha mas 7 dias) y un arreglo de
-- fechas de mensualidad (mismo dia calendario del mes k, ajustado al
-- ultimo dia del mes si ese dia no existe; PostgreSQL recorta solo).
create or replace function partners.proponer_vencimientos(p_fecha_aceptacion date, p_duracion integer)
returns jsonb
language sql
immutable
as $func$
  select jsonb_build_object(
    'inscripcion', (p_fecha_aceptacion + 7)::text,
    'mensualidades', (
      select coalesce(jsonb_agg((p_fecha_aceptacion + (k * interval '1 month'))::date order by k), '[]'::jsonb)
        from generate_series(1, p_duracion) as k
    ),
    'nota', 'PROPUESTA pendiente de confirmacion DG o DT (D-01). La RPC aceptar_preinscripcion NO usa esta funcion: exige fechas explicitas.'
  );
$func$;

-- Saldo disponible de una comision: monto mas ajustes aplicados menos
-- partidas comprometidas en liquidaciones no canceladas.
create or replace function partners.saldo_comision_disponible(p_comision_id uuid)
returns integer
language sql
stable security definer
set search_path to 'partners', 'public'
as $func$
  select coalesce(c.monto, 0)
       + coalesce((select sum(a.monto) from partners.ajustes_comision a where a.comision_id = p_comision_id and a.estado = 'aplicado'), 0)
       - coalesce((select sum(p.monto) from partners.liquidacion_partidas p join partners.liquidaciones l on l.id = p.liquidacion_id where p.comision_id = p_comision_id and l.estado <> 'cancelada'), 0)
    from partners.comisiones c where c.id = p_comision_id;
$func$;

-- Saldo pendiente de una obligacion: exigible menos pagos registrados
-- o confirmados (los rechazados no cuentan).
create or replace function partners.saldo_obligacion(p_obligacion_id uuid)
returns integer
language sql
stable security definer
set search_path to 'partners', 'public'
as $func$
  select coalesce(o.exigible, 0)
       - coalesce((select sum(p.importe) from partners.pagos p where p.obligacion_id = p_obligacion_id and p.estado in ('registrado', 'confirmado')), 0)
    from partners.obligaciones o where o.id = p_obligacion_id;
$func$;

-- ---- Permisos de tabla ------------------------------------------------------
-- anon: nada (sin USAGE en el esquema partners, sin GRANT de tabla).
-- authenticated: permisos de tabla en las 18 tablas operativas; RLS
-- decide fila por fila. Las 2 tablas de secuencias quedan sin GRANT.
grant usage on schema partners to authenticated;
grant select, insert, update, delete on
  partners.asociados, partners.contratos_asociado, partners.preinscripciones,
  partners.obligaciones, partners.pagos, partners.comisiones,
  partners.ajustes_comision, partners.periodos_liquidacion,
  partners.liquidaciones, partners.liquidacion_partidas, partners.recibos,
  partners.credenciales_recibo, partners.credenciales_asociado,
  partners.campanas, partners.avisos_cobranza, partners.auditoria,
  partners.calendario_dias_habiles, partners.notificaciones
  to authenticated;
revoke all on partners.secuencias_recibo, partners.secuencias_folio from authenticated;
revoke all on schema partners from anon;

-- ---- 4. Politicas RLS -------------------------------------------------------
-- Asociados: DG todo salvo DELETE; asociado activo solo su fila.
create policy dg_asociados_select on partners.asociados for select using (partners.es_dg());
create policy dg_asociados_insert on partners.asociados for insert with check (partners.es_dg());
create policy dg_asociados_update on partners.asociados for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_asociados_select on partners.asociados for select using (partners.es_asociado_activo(id));
create policy asoc_asociados_update on partners.asociados for update using (partners.es_asociado_activo(id)) with check (partners.es_asociado_activo(id));

-- Contratos: DG todo salvo DELETE; asociado activo solo los suyos.
create policy dg_contratos_select on partners.contratos_asociado for select using (partners.es_dg());
create policy dg_contratos_insert on partners.contratos_asociado for insert with check (partners.es_dg());
create policy dg_contratos_update on partners.contratos_asociado for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_contratos_select on partners.contratos_asociado for select using (partners.es_asociado_activo(asociado_id));

-- Preinscripciones: DG todo salvo DELETE; asociado activo lee e inserta las suyas.
create policy dg_pre_select on partners.preinscripciones for select using (partners.es_dg());
create policy dg_pre_insert on partners.preinscripciones for insert with check (partners.es_dg());
create policy dg_pre_update on partners.preinscripciones for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_pre_select on partners.preinscripciones for select using (partners.es_asociado_activo(asociado_id));
create policy asoc_pre_insert on partners.preinscripciones for insert with check (partners.es_asociado_activo(asociado_id) and estado = 'pendiente');

-- Obligaciones: DG todo salvo DELETE; asociado activo solo las suyas.
create policy dg_obl_select on partners.obligaciones for select using (partners.es_dg());
create policy dg_obl_insert on partners.obligaciones for insert with check (partners.es_dg());
create policy dg_obl_update on partners.obligaciones for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_obl_select on partners.obligaciones for select using (partners.es_asociado_activo(asociado_id));

-- Pagos: DG todo salvo DELETE; asociado activo solo pagos de sus obligaciones.
create policy dg_pagos_select on partners.pagos for select using (partners.es_dg());
create policy dg_pagos_insert on partners.pagos for insert with check (partners.es_dg());
create policy dg_pagos_update on partners.pagos for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_pagos_select on partners.pagos for select using (
  exists (select 1 from partners.obligaciones o where o.id = pagos.obligacion_id and partners.es_asociado_activo(o.asociado_id))
);

-- Comisiones: DG todo salvo DELETE; asociado activo solo las suyas.
create policy dg_com_select on partners.comisiones for select using (partners.es_dg());
create policy dg_com_insert on partners.comisiones for insert with check (partners.es_dg());
create policy dg_com_update on partners.comisiones for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_com_select on partners.comisiones for select using (partners.es_asociado_activo(asociado_id));

-- Ajustes: DG todo salvo DELETE; asociado activo solo ajustes de sus comisiones.
create policy dg_aj_select on partners.ajustes_comision for select using (partners.es_dg());
create policy dg_aj_insert on partners.ajustes_comision for insert with check (partners.es_dg());
create policy dg_aj_update on partners.ajustes_comision for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_aj_select on partners.ajustes_comision for select using (
  exists (select 1 from partners.comisiones c where c.id = ajustes_comision.comision_id and partners.es_asociado_activo(c.asociado_id))
);

-- Periodos: DG todo salvo DELETE; asociado activo solo lectura.
create policy dg_per_select on partners.periodos_liquidacion for select using (partners.es_dg());
create policy dg_per_insert on partners.periodos_liquidacion for insert with check (partners.es_dg());
create policy dg_per_update on partners.periodos_liquidacion for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_per_select on partners.periodos_liquidacion for select using (
  exists (select 1 from partners.asociados a where a.user_id = auth.uid() and a.estado = 'activo')
);

-- Liquidaciones: DG todo salvo DELETE; asociado activo solo las suyas.
create policy dg_liq_select on partners.liquidaciones for select using (partners.es_dg());
create policy dg_liq_insert on partners.liquidaciones for insert with check (partners.es_dg());
create policy dg_liq_update on partners.liquidaciones for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_liq_select on partners.liquidaciones for select using (partners.es_asociado_activo(asociado_id));

-- Partidas: DG todo salvo DELETE; asociado activo solo partidas de sus liquidaciones.
create policy dg_part_select on partners.liquidacion_partidas for select using (partners.es_dg());
create policy dg_part_insert on partners.liquidacion_partidas for insert with check (partners.es_dg());
create policy dg_part_update on partners.liquidacion_partidas for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_part_select on partners.liquidacion_partidas for select using (
  exists (select 1 from partners.liquidaciones l where l.id = liquidacion_partidas.liquidacion_id and partners.es_asociado_activo(l.asociado_id))
);

-- Recibos: DG todo salvo DELETE; asociado activo los suyos; alumno los de su inscripcion.
create policy dg_rec_select on partners.recibos for select using (partners.es_dg());
create policy dg_rec_insert on partners.recibos for insert with check (partners.es_dg());
create policy dg_rec_update on partners.recibos for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_rec_select on partners.recibos for select using (partners.es_asociado_activo(asociado_id));
create policy alum_rec_select on partners.recibos for select using (partners.es_mi_inscripcion(inscripcion_id));

-- Credenciales de recibo: solo DG lee; sin INSERT directo (solo RPC).
create policy dg_cr_select on partners.credenciales_recibo for select using (partners.es_dg());

-- Credenciales de asociado: solo DG lee; emision solo por RPC.
create policy dg_ca_select on partners.credenciales_asociado for select using (partners.es_dg());

-- Campanas: DG todo salvo DELETE; asociado activo solo autorizadas y vigentes.
create policy dg_cam_select on partners.campanas for select using (partners.es_dg());
create policy dg_cam_insert on partners.campanas for insert with check (partners.es_dg());
create policy dg_cam_update on partners.campanas for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_cam_select on partners.campanas for select using (
  estado = 'autorizada'
  and (vigencia_desde is null or current_date >= vigencia_desde)
  and (vigencia_hasta is null or current_date <= vigencia_hasta)
  and exists (select 1 from partners.asociados a where a.user_id = auth.uid() and a.estado = 'activo')
);

-- Avisos: DG todo salvo DELETE; asociado activo solo avisos de sus obligaciones.
create policy dg_av_select on partners.avisos_cobranza for select using (partners.es_dg());
create policy dg_av_insert on partners.avisos_cobranza for insert with check (partners.es_dg());
create policy dg_av_update on partners.avisos_cobranza for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_av_select on partners.avisos_cobranza for select using (
  exists (select 1 from partners.obligaciones o where o.id = avisos_cobranza.obligacion_id and partners.es_asociado_activo(o.asociado_id))
);

-- Auditoria: solo DG lee. INSERT solo desde RPC SECURITY DEFINER.
create policy dg_aud_select on partners.auditoria for select using (partners.es_dg());

-- Calendario: DG gestiona; asociado activo solo lee.
create policy dg_cal_select on partners.calendario_dias_habiles for select using (partners.es_dg());
create policy dg_cal_insert on partners.calendario_dias_habiles for insert with check (partners.es_dg());
create policy dg_cal_update on partners.calendario_dias_habiles for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_cal_select on partners.calendario_dias_habiles for select using (
  exists (select 1 from partners.asociados a where a.user_id = auth.uid() and a.estado = 'activo')
);

-- Secuencias: sin politicas para authenticated (solo RPC SECURITY DEFINER).

-- Notificaciones: DG todo salvo DELETE; asociado activo lee y marca leidas las suyas.
create policy dg_not_select on partners.notificaciones for select using (partners.es_dg());
create policy dg_not_insert on partners.notificaciones for insert with check (partners.es_dg());
create policy dg_not_update on partners.notificaciones for update using (partners.es_dg()) with check (partners.es_dg());
create policy asoc_not_select on partners.notificaciones for select using (
  destinatario_user_id = auth.uid()
  and exists (select 1 from partners.asociados a where a.user_id = auth.uid() and a.estado = 'activo')
);
create policy asoc_not_update on partners.notificaciones for update using (
  destinatario_user_id = auth.uid()
  and exists (select 1 from partners.asociados a where a.user_id = auth.uid() and a.estado = 'activo')
) with check (
  destinatario_user_id = auth.uid()
  and exists (select 1 from partners.asociados a where a.user_id = auth.uid() and a.estado = 'activo')
);

do $$
declare
  n integer;
begin
  select count(*) into n from pg_policies where schemaname = 'partners';
  if n < 50 then
    raise exception 'RLS incompleta: % politicas, se esperaban al menos 50.', n;
  end if;
  raise notice 'RLS OK: % politicas en el esquema partners.', n;
end $$;
