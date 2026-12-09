begin;
alter table partners.obligaciones alter column asociado_id drop not null;
CREATE OR REPLACE FUNCTION partners.confirmar_pago(p_idempotencia_key text, p_obligacion_id uuid, p_importe_centavos integer, p_canal text DEFAULT 'institucional'::text, p_referencia_externa text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'partners', 'public'
AS $function$
declare
  v_obl partners.obligaciones%rowtype;
  v_pago partners.pagos%rowtype;
  v_asoc partners.asociados%rowtype;
  v_saldo integer;
  v_saldo_despues integer;
  v_comision_monto integer;
  v_anio integer := (extract(year from timezone('America/Mexico_City', now())))::integer;
  v_consec integer;
  v_folio text;
  v_recibo_id uuid;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: confirmar_pago exige sesion DG';
  end if;
  if p_idempotencia_key is null or btrim(p_idempotencia_key) = '' then
    raise exception 'idempotencia_key_obligatoria';
  end if;
  if p_importe_centavos is null or p_importe_centavos <= 0 then
    raise exception 'importe_invalido: mayor que 0 en centavos';
  end if;
  if p_canal <> 'institucional' then
    raise exception 'canal_invalido: solo institucional';
  end if;
  -- Idempotencia: mismo key, mismos datos, devuelve el pago sin cambios.
  select * into v_pago from partners.pagos where idempotencia_key = p_idempotencia_key;
  if v_pago.id is not null then
    if v_pago.obligacion_id = p_obligacion_id and v_pago.importe = p_importe_centavos then
      return v_pago.id;
    end if;
    raise exception 'conflicto_idempotencia: la clave ya existe con otros datos';
  end if;
  select * into v_obl from partners.obligaciones where id = p_obligacion_id for update;
  if v_obl.id is null then
    raise exception 'obligacion_no_existe';
  end if;
  if v_obl.estado = 'cancelada' then
    raise exception 'obligacion_cancelada';
  end if;
  if v_obl.exigible = 0 then
    raise exception 'obligacion_beca_sin_pago: exigible 0, no admite pago';
  end if;
  select * into v_asoc from partners.asociados where id = v_obl.asociado_id;
  if v_obl.asociado_id is not null and v_asoc.estado is distinct from 'activo' then
    raise exception 'asociado_no_activo: el asociado % no genera derechos nuevos', v_asoc.estado;
  end if;
  v_saldo := partners.saldo_obligacion(p_obligacion_id);
  if p_importe_centavos > v_saldo then
    raise exception 'exceso_pago: importe % mayor que saldo %', p_importe_centavos, v_saldo;
  end if;
  insert into partners.pagos (idempotencia_key, obligacion_id, importe, canal, referencia_externa, confirmado_por, confirmado_en, estado)
  values (p_idempotencia_key, p_obligacion_id, p_importe_centavos, p_canal, p_referencia_externa, auth.uid(), now(), 'confirmado')
  returning * into v_pago;
  v_saldo_despues := v_saldo - p_importe_centavos;
  update partners.obligaciones set estado = case when v_saldo_despues = 0 then 'liquidada' else 'parcial' end where id = p_obligacion_id;
  -- Comision solo al liquidar y solo si el exigible es mayor que 0 (A-BECA).
  if v_saldo_despues = 0 and v_obl.asociado_id is not null then
    v_comision_monto := case v_obl.tipo when 'inscripcion' then 20000 else 10000 end;
    insert into partners.comisiones (obligacion_id, asociado_id, inscripcion_id, monto, periodo, estado, fecha_generacion)
    values (p_obligacion_id, v_obl.asociado_id, v_obl.inscripcion_id, v_comision_monto, partners.periodo_comision(now()), 'generada', now());
  end if;
  -- Recibo por pago confirmado, con secuencia por anio bajo bloqueo.
  insert into partners.secuencias_recibo (anio, ultimo) values (v_anio, 0) on conflict (anio) do nothing;
  select ultimo + 1 into v_consec from partners.secuencias_recibo where anio = v_anio for update;
  update partners.secuencias_recibo set ultimo = v_consec where anio = v_anio;
  v_folio := concat('DRK-', v_anio::text, '-', lpad(v_consec::text, 6, '0'));
  insert into partners.recibos (folio, anio, consecutivo, pago_id, inscripcion_id, asociado_id, concepto, mensualidad, importe, fecha, estado)
  values (v_folio, v_anio, v_consec, v_pago.id, v_obl.inscripcion_id, v_obl.asociado_id, v_obl.tipo, v_obl.mensualidad, p_importe_centavos, now(), 'emitido')
  returning id into v_recibo_id;
  -- Avisos pendientes cancelados si el saldo quedo en 0.
  if v_saldo_despues = 0 then
    update partners.avisos_cobranza set estado = 'cancelado' where obligacion_id = p_obligacion_id and estado = 'pendiente';
  end if;
  perform partners.auditar('pagos', v_pago.id, 'confirmar_pago', auth.uid(), 'direccion_general', 'pago confirmado por DG',
    jsonb_build_object('obligacion_id', p_obligacion_id, 'importe', p_importe_centavos, 'saldo_despues', v_saldo_despues, 'recibo', v_folio));
  perform partners.auditar('recibos', v_recibo_id, 'emitir_recibo', auth.uid(), 'direccion_general', 'recibo emitido con el pago',
    jsonb_build_object('folio', v_folio, 'importe', p_importe_centavos));
  return v_pago.id;
end;
$function$
;
create or replace function public.dg_resolver_inscripcion(p_inscripcion uuid,p_estado text)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare i public.inscripciones; hoy date:=(now() at time zone 'America/Mexico_City')::date;
begin
 if not partners.es_dg() then raise exception 'Solo Dirección General' using errcode='42501';end if;
 if p_estado not in ('validado','rechazado') or p_estado is null then raise exception 'Estado inválido' using errcode='22023';end if;
 select * into i from public.inscripciones where id=p_inscripcion for update;
 if not found then raise exception 'Inscripción no encontrada' using errcode='23514';end if;
 if i.estado=p_estado then return;end if;
 if i.estado<>'inscrito' or i.perfil_id is null or i.persona_id is null then raise exception 'Primero completa la inscripción formal' using errcode='23514';end if;
 if p_estado='validado' then
  if exists(select 1 from partners.preinscripciones pr where (pr.id=i.preinscripcion_partners_id or lower(btrim(pr.correo))=lower(btrim(i.correo))) and pr.estado='pendiente' and pr.vence>now()) then
   raise exception 'Primero acepta la preinscripción desde el panel de asociados para conservar la captación' using errcode='23514';
  end if;
  if i.preinscripcion_partners_id is not null and not exists(select 1 from partners.preinscripciones pr where pr.id=i.preinscripcion_partners_id and pr.estado='aceptada' and pr.inscripcion_id=i.id) then
   raise exception 'No se ha aceptado el referido de este expediente' using errcode='23514';
  end if;
  if not exists(select 1 from partners.obligaciones where inscripcion_id=i.id) then
   insert into partners.obligaciones(inscripcion_id,perfil_id,tipo,mensualidad,duracion_meses,exigible,vence,estado)
   select i.id,i.perfil_id,case when n=0 then 'inscripcion' else 'mensualidad' end,n,8,
    case when n=0 then 40000 else 140000 end,(hoy+make_interval(months=>n))::date,'pendiente'
   from generate_series(0,8) n;
  end if;
  update public.perfiles set autorizado=true,estado='autorizado' where id=i.perfil_id and rol='alumno' and estado in ('pendiente','autorizado');
  if not found then raise exception 'El perfil del alumno necesita revisión' using errcode='23514';end if;
 end if;
 update public.inscripciones set estado=p_estado,validado_por=auth.uid(),validado_en=now() where id=i.id;
end $$;
revoke all on function public.dg_resolver_inscripcion(uuid,text) from public,anon;
grant execute on function public.dg_resolver_inscripcion(uuid,text) to authenticated;
commit;