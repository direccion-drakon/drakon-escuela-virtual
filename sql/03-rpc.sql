-- ============================================================================
-- OT-DT-PARTNERS-03, Frente B — 03-rpc.sql (parte 1 de 3)
-- Funciones RPC del diseno seccion 5. Todas SECURITY DEFINER, una
-- transaccion cada una, validan al actor con auth.uid() y registran en
-- auditoria. Ninguna confia en datos del cliente para roles, importes
-- ni estados. Importes en centavos enteros MXN.
-- Conteo: el encargo habla de 23 RPC; las secciones 5.1 a 5.17 del
-- diseno enumeran 24 funciones (5.7 y 5.9 tienen dos pasos cada una).
-- Aqui se implementan 27: las 24 del diseno mas 3 anadidas y
-- documentadas en la parte 2 (crear_contrato_asociado) y parte 3
-- (registrar_credencial_recibo, verificar_recibo_publico).
-- Adaptaciones en esta parte:
--   A-BECA: obligaciones.exigible admite 0 (beca). confirmar_pago
--     rechaza pagar una obligacion con exigible 0 (no hay importe
--     valido) y no genera comision por ella; la beca se otorga por
--     acto administrativo fuera de estas RPC (hueco documentado: el
--     diseno no define RPC de beca; PFIN-10 se prueba con una
--     obligacion beca sembrada en el setup de pruebas).
--   A-VENCE: aceptar_preinscripcion exige vencimientos >= hoy (no
--     vencidos); el diseno dice "futuras" y la propuesta D-01 genera
--     fechas estrictamente futuras, asi que >= hoy no relaja ningun
--     caso real y evita rechazar una aceptacion el mismo dia.
--   A-DG: es_dg() = rol 'administrador' + autorizado (ver 00b).
--   A-INS: "inscripcion activa" = estado 'inscrito' o 'validado'.
-- ============================================================================

-- Auditor interno: nunca recibe tokens ni CURP en claro ni secretos.
create or replace function partners.auditar(
  p_tabla text, p_registro_id uuid, p_accion text,
  p_actor_id uuid, p_actor_rol text, p_motivo text, p_detalle jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path to 'partners', 'public'
as $func$
  insert into partners.auditoria (tabla, registro_id, accion, actor_id, actor_rol, motivo, detalle)
  values (p_tabla, p_registro_id, p_accion, p_actor_id, p_actor_rol, p_motivo, coalesce(p_detalle, '{}'::jsonb));
$func$;

-- ---- 5.1 registrar_asociado (DG) -------------------------------------------
create or replace function partners.registrar_asociado(
  p_tipo text, p_nombre text, p_representante text, p_telefono text,
  p_correo text, p_domicilio text, p_sede_referencia text,
  p_datos_liquidacion jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_id uuid;
  v_codigo text;
  v_intento integer := 0;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: registrar_asociado exige sesion DG';
  end if;
  if p_tipo not in ('persona', 'negocio') then
    raise exception 'tipo_invalido: %', p_tipo;
  end if;
  if p_tipo = 'negocio' and (p_representante is null or btrim(p_representante) = '') then
    raise exception 'representante_obligatorio: el tipo negocio exige representante';
  end if;
  if p_telefono is null or p_telefono !~ '^[0-9]{10}$' then
    raise exception 'telefono_invalido: se exigen 10 digitos';
  end if;
  if p_correo is null or p_correo !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'correo_invalido';
  end if;
  if p_sede_referencia not in ('Apatzingan', 'Buenavista', 'Tepalcatepec') then
    raise exception 'sede_invalida: %', p_sede_referencia;
  end if;
  if p_nombre is null or btrim(p_nombre) = '' then
    raise exception 'nombre_obligatorio';
  end if;
  loop
    v_intento := v_intento + 1;
    v_codigo := concat('DRK-', upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)));
    exit when not exists (select 1 from partners.asociados where codigo_publico = v_codigo);
    if v_intento >= 10 then
      raise exception 'codigo_no_generado: reintentar';
    end if;
  end loop;
  insert into partners.asociados (codigo_publico, tipo, nombre, representante, telefono, correo, domicilio, sede_referencia, datos_liquidacion, estado)
  values (v_codigo, p_tipo, p_nombre, p_representante, p_telefono, p_correo, p_domicilio, p_sede_referencia, coalesce(p_datos_liquidacion, '{}'::jsonb), 'pendiente')
  returning id into v_id;
  perform partners.auditar('asociados', v_id, 'registrar_asociado', auth.uid(), 'direccion_general', 'alta por DG',
    jsonb_build_object('codigo_publico', v_codigo, 'tipo', p_tipo, 'sede', p_sede_referencia));
  return v_id;
end;
$func$;

-- ---- 5.2 cambiar_estado_asociado (DG) ---------------------------------------
create or replace function partners.cambiar_estado_asociado(
  p_asociado_id uuid, p_destino text, p_motivo text
)
returns text
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_actual text;
  v_permitido boolean := false;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: cambiar_estado_asociado exige sesion DG';
  end if;
  if p_motivo is null or btrim(p_motivo) = '' then
    raise exception 'motivo_obligatorio';
  end if;
  select estado into v_actual from partners.asociados where id = p_asociado_id;
  if v_actual is null then
    raise exception 'asociado_no_existe';
  end if;
  v_permitido := case v_actual
    when 'pendiente' then p_destino in ('en_revision', 'contrato_pendiente', 'activo', 'baja_administrativa')
    when 'en_revision' then p_destino in ('contrato_pendiente', 'baja_administrativa')
    when 'contrato_pendiente' then p_destino in ('activo', 'baja_administrativa')
    when 'activo' then p_destino in ('suspendido', 'baja_voluntaria', 'baja_administrativa')
    when 'suspendido' then p_destino in ('activo', 'baja_voluntaria', 'baja_administrativa')
    else false end;
  if not v_permitido then
    raise exception 'transicion_no_permitida: % a %', v_actual, p_destino;
  end if;
  if p_destino = 'activo' then
    if not exists (select 1 from partners.contratos_asociado where asociado_id = p_asociado_id and estado = 'vigente') then
      raise exception 'activacion_sin_contrato: se exige un contrato vigente';
    end if;
  end if;
  update partners.asociados set estado = p_destino where id = p_asociado_id;
  perform partners.auditar('asociados', p_asociado_id, 'cambiar_estado_asociado', auth.uid(), 'direccion_general', p_motivo,
    jsonb_build_object('anterior', v_actual, 'destino', p_destino));
  return p_destino;
end;
$func$;

-- ---- 5.3 preinscribir (asociado activo) -------------------------------------
create or replace function partners.preinscribir(
  p_curp text, p_nombre text, p_telefono text, p_correo text,
  p_sede text, p_curso text default 'barberia', p_horario text default null,
  p_canal text default 'manual', p_municipio text default null
)
returns text
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_asociado_id uuid;
  v_curp_norm text;
  v_hash text;
  v_folio text;
begin
  select id into v_asociado_id from partners.asociados where user_id = auth.uid() and estado = 'activo';
  if v_asociado_id is null then
    raise exception 'asociado_no_activo: solo un asociado activo puede preinscribir';
  end if;
  v_curp_norm := upper(btrim(coalesce(p_curp, '')));
  if v_curp_norm !~ '^[A-Z0-9]{18}$' then
    raise exception 'curp_invalida: se exigen 18 caracteres alfanumericos';
  end if;
  if p_telefono is null or p_telefono !~ '^[0-9]{10}$' then
    raise exception 'telefono_invalido: se exigen 10 digitos';
  end if;
  if p_correo is null or p_correo !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'correo_invalido';
  end if;
  if p_sede not in ('Apatzingan', 'Buenavista', 'Tepalcatepec') then
    raise exception 'sede_invalida: %', p_sede;
  end if;
  if p_canal not in ('manual', 'enlace', 'qr', 'referido', 'otro') then
    raise exception 'canal_invalido: %', p_canal;
  end if;
  if p_nombre is null or btrim(p_nombre) = '' then
    raise exception 'nombre_obligatorio';
  end if;
  v_hash := encode(sha256(convert_to(v_curp_norm, 'UTF8')), 'hex');
  if exists (select 1 from partners.preinscripciones where curp_hash = v_hash and estado in ('pendiente', 'aceptada')) then
    raise exception 'curp_duplicada: ya existe un pre-registro vivo para esa CURP';
  end if;
  v_folio := concat('PRE-', upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)));
  insert into partners.preinscripciones (folio, asociado_id, curp_hash, nombre, telefono, correo, sede, curso, horario, canal, municipio, etapa_contacto, estado, vence)
  values (v_folio, v_asociado_id, v_hash, p_nombre, p_telefono, p_correo, p_sede, coalesce(p_curso, 'barberia'), p_horario, p_canal, p_municipio, 'pre_registro', 'pendiente', now() + interval '90 days');
  perform partners.auditar('preinscripciones', (select id from partners.preinscripciones where folio = v_folio), 'preinscribir', auth.uid(), 'asociado', 'pre-registro por asociado activo',
    jsonb_build_object('folio', v_folio, 'sede', p_sede, 'canal', p_canal));
  return v_folio;
end;
$func$;

-- ---- 5.4 aceptar_preinscripcion (DG) ----------------------------------------
create or replace function partners.aceptar_preinscripcion(
  p_folio text, p_inscripcion_id uuid, p_duracion_meses integer,
  p_vence_inscripcion date, p_vence_mensualidades date[]
)
returns integer
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_pre partners.preinscripciones%rowtype;
  v_insc public.inscripciones%rowtype;
  v_hoy date := (timezone('America/Mexico_City', now()))::date;
  v_k integer;
  v_n integer := 0;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: aceptar_preinscripcion exige sesion DG';
  end if;
  select * into v_pre from partners.preinscripciones where folio = p_folio;
  if v_pre.id is null then
    raise exception 'preinscripcion_no_existe: %', p_folio;
  end if;
  if v_pre.estado <> 'pendiente' then
    raise exception 'preinscripcion_no_pendiente: estado %', v_pre.estado;
  end if;
  if v_pre.vence <= now() then
    raise exception 'preinscripcion_vencida';
  end if;
  if p_duracion_meses not in (6, 7, 8) then
    raise exception 'duracion_invalida: solo 6, 7 u 8 meses';
  end if;
  if p_vence_inscripcion is null or p_vence_inscripcion < v_hoy then
    raise exception 'vence_inscripcion_obligatorio: fecha no vencida';
  end if;
  if p_vence_mensualidades is null or cardinality(p_vence_mensualidades) <> p_duracion_meses then
    raise exception 'vence_mensualidades_incompleto: se exigen % fechas', p_duracion_meses;
  end if;
  if (select count(distinct d) from unnest(p_vence_mensualidades) as d) <> p_duracion_meses then
    raise exception 'vence_mensualidades_duplicado: las fechas deben ser distintas';
  end if;
  if exists (select 1 from unnest(p_vence_mensualidades) as d where d is null or d < v_hoy) then
    raise exception 'vence_mensualidad_vencida: todas las fechas deben ser no vencidas';
  end if;
  select * into v_insc from public.inscripciones where id = p_inscripcion_id;
  if v_insc.id is null then
    raise exception 'inscripcion_no_existe';
  end if;
  if v_insc.estado = 'rechazado' then
    raise exception 'inscripcion_rechazada: revision administrativa';
  end if;
  if v_insc.estado in ('inscrito', 'validado') then
    raise exception 'inscripcion_duplicada: la inscripcion ya esta activa; revision administrativa';
  end if;
  if v_insc.perfil_id is not null and exists (
    select 1 from public.inscripciones i2
     where i2.perfil_id = v_insc.perfil_id
       and i2.estado in ('inscrito', 'validado')
       and i2.id <> p_inscripcion_id
  ) then
    raise exception 'inscripcion_duplicada: el perfil ya tiene una inscripcion activa; revision administrativa';
  end if;
  if exists (select 1 from partners.obligaciones where inscripcion_id = p_inscripcion_id) then
    raise exception 'obligaciones_existentes: la inscripcion ya tiene obligaciones';
  end if;
  insert into partners.obligaciones (inscripcion_id, perfil_id, preinscripcion_id, asociado_id, tipo, mensualidad, duracion_meses, exigible, vence, estado)
  values (p_inscripcion_id, v_insc.perfil_id, v_pre.id, v_pre.asociado_id, 'inscripcion', 0, p_duracion_meses, 40000, p_vence_inscripcion, 'pendiente');
  v_n := 1;
  for v_k in 1..p_duracion_meses loop
    insert into partners.obligaciones (inscripcion_id, perfil_id, preinscripcion_id, asociado_id, tipo, mensualidad, duracion_meses, exigible, vence, estado)
    values (p_inscripcion_id, v_insc.perfil_id, v_pre.id, v_pre.asociado_id, 'mensualidad', v_k, p_duracion_meses, 140000, p_vence_mensualidades[v_k], 'pendiente');
    v_n := v_n + 1;
  end loop;
  update partners.preinscripciones set estado = 'aceptada', etapa_contacto = 'aceptada', inscripcion_id = p_inscripcion_id where id = v_pre.id;
  perform partners.auditar('preinscripciones', v_pre.id, 'aceptar_preinscripcion', auth.uid(), 'direccion_general', 'aceptacion por DG',
    jsonb_build_object('folio', p_folio, 'duracion_meses', p_duracion_meses, 'obligaciones', v_n));
  return v_n;
end;
$func$;

-- ---- 5.5 rechazar_preinscripcion (DG) ---------------------------------------
create or replace function partners.rechazar_preinscripcion(p_folio text, p_motivo text)
returns text
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_pre partners.preinscripciones%rowtype;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: rechazar_preinscripcion exige sesion DG';
  end if;
  if p_motivo is null or btrim(p_motivo) = '' then
    raise exception 'motivo_obligatorio';
  end if;
  select * into v_pre from partners.preinscripciones where folio = p_folio;
  if v_pre.id is null then
    raise exception 'preinscripcion_no_existe: %', p_folio;
  end if;
  if v_pre.estado <> 'pendiente' then
    raise exception 'preinscripcion_no_pendiente: estado %', v_pre.estado;
  end if;
  update partners.preinscripciones set estado = 'rechazada', etapa_contacto = 'rechazada', motivo_rechazo = p_motivo where id = v_pre.id;
  perform partners.auditar('preinscripciones', v_pre.id, 'rechazar_preinscripcion', auth.uid(), 'direccion_general', p_motivo,
    jsonb_build_object('folio', p_folio));
  return 'rechazada';
end;
$func$;

-- ---- 5.6 confirmar_pago (DG, atomico: pago + obligacion + comision + recibo) -
create or replace function partners.confirmar_pago(
  p_idempotencia_key text, p_obligacion_id uuid, p_importe_centavos integer,
  p_canal text default 'institucional', p_referencia_externa text default null
)
returns uuid
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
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
  if v_asoc.estado <> 'activo' then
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
  if v_saldo_despues = 0 then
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
$func$;

-- ============================================================================
-- 03-rpc.sql (parte 2 de 3): ajustes, liquidaciones, contrato, credenciales.
-- Adaptaciones en esta parte:
--   A-CONTRATO: el diseno exige un contrato vigente antes de activar
--     (5.2) pero no define ninguna RPC que lo cree; sin ella PF-02 y
--     PF-03 no son ejecutables. Se anade crear_contrato_asociado (DG)
--     con folio CTR-AAAA-NNNNNN por secuencia (A-FOLIO).
--   A-LIQ-PARC: confirmar_liquidacion marca 'pagada' solo la comision
--     cuyo saldo disponible queda en 0 tras la liquidacion. Si se
--     marcara 'pagada' toda comision con partida parcial, la segunda
--     liquidacion de PFIN-18 seria imposible (la comision dejaria de
--     estar disponible). La parcialidad queda en auditoria.
--   A-VENTANA: la ventana de 5 dias habiles (5.9) se valida contra
--     calendario_dias_habiles; si el mes siguiente no tiene filas
--     sembradas, no se bloquea: se audita 'ventana_no_validada' (DG
--     debe sembrar el calendario; D-01). Fuera de ventana con motivo
--     de excepcion se permite y se audita como excepcion (D-07).
--   A-AJUSTE: un ajuste no se aplica sobre una comision 'pagada' ni
--     'cancelada'; una devolucion no puede superar el saldo
--     disponible de la comision.
-- ============================================================================

-- ---- 5.7 registrar_ajuste_comision (DG) -------------------------------------
create or replace function partners.registrar_ajuste_comision(
  p_comision_id uuid, p_tipo text, p_monto_centavos integer, p_motivo text
)
returns uuid
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_com partners.comisiones%rowtype;
  v_id uuid;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: registrar_ajuste_comision exige sesion DG';
  end if;
  if p_motivo is null or btrim(p_motivo) = '' then
    raise exception 'motivo_obligatorio';
  end if;
  if p_tipo not in ('ajuste', 'devolucion') then
    raise exception 'tipo_ajuste_invalido: %', p_tipo;
  end if;
  if p_monto_centavos = 0 then
    raise exception 'monto_ajuste_invalido: distinto de 0';
  end if;
  if p_tipo = 'devolucion' and p_monto_centavos > 0 then
    raise exception 'devolucion_con_signo: la devolucion lleva monto negativo';
  end if;
  select * into v_com from partners.comisiones where id = p_comision_id;
  if v_com.id is null then
    raise exception 'comision_no_existe';
  end if;
  if v_com.estado in ('cancelada', 'pagada') then
    raise exception 'comision_no_ajustable: estado %', v_com.estado;
  end if;
  if p_monto_centavos < 0 and abs(p_monto_centavos) > partners.saldo_comision_disponible(p_comision_id) then
    raise exception 'ajuste_mayor_que_comision: devolucion mayor que el saldo disponible';
  end if;
  insert into partners.ajustes_comision (comision_id, tipo, monto, motivo, estado)
  values (p_comision_id, p_tipo, p_monto_centavos, p_motivo, 'pendiente')
  returning id into v_id;
  perform partners.auditar('ajustes_comision', v_id, 'registrar_ajuste_comision', auth.uid(), 'direccion_general', p_motivo,
    jsonb_build_object('comision_id', p_comision_id, 'tipo', p_tipo, 'monto', p_monto_centavos));
  return v_id;
end;
$func$;

-- ---- 5.7b autorizar_ajuste_comision (DG, segundo paso) -----------------------
create or replace function partners.autorizar_ajuste_comision(
  p_ajuste_id uuid, p_decision text
)
returns text
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_aj partners.ajustes_comision%rowtype;
  v_com partners.comisiones%rowtype;
  v_resultante integer;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: autorizar_ajuste_comision exige sesion DG';
  end if;
  if p_decision not in ('autorizado', 'rechazado') then
    raise exception 'decision_invalida: autorizado o rechazado';
  end if;
  select * into v_aj from partners.ajustes_comision where id = p_ajuste_id;
  if v_aj.id is null then
    raise exception 'ajuste_no_existe';
  end if;
  if v_aj.estado <> 'pendiente' then
    raise exception 'ajuste_no_pendiente: estado %', v_aj.estado;
  end if;
  if p_decision = 'rechazado' then
    update partners.ajustes_comision set estado = 'rechazado' where id = p_ajuste_id;
    perform partners.auditar('ajustes_comision', p_ajuste_id, 'rechazar_ajuste_comision', auth.uid(), 'direccion_general', 'ajuste rechazado',
      jsonb_build_object('comision_id', v_aj.comision_id, 'monto', v_aj.monto));
    return 'rechazado';
  end if;
  select * into v_com from partners.comisiones where id = v_aj.comision_id;
  v_resultante := partners.saldo_comision_disponible(v_aj.comision_id) + v_aj.monto;
  if v_resultante < 0 then
    raise exception 'ajuste_mayor_que_comision: el resultante seria negativo';
  end if;
  update partners.ajustes_comision set estado = 'aplicado', autorizado_por = auth.uid(), autorizado_en = now() where id = p_ajuste_id;
  update partners.comisiones set estado = 'ajustada' where id = v_aj.comision_id;
  perform partners.auditar('ajustes_comision', p_ajuste_id, 'autorizar_ajuste_comision', auth.uid(), 'direccion_general', 'ajuste autorizado y aplicado',
    jsonb_build_object('comision_id', v_aj.comision_id, 'tipo', v_aj.tipo, 'monto', v_aj.monto, 'resultante', v_resultante));
  return 'aplicado';
end;
$func$;

-- ---- Extra: crear_contrato_asociado (DG) — ver A-CONTRATO -------------------
create or replace function partners.crear_contrato_asociado(
  p_asociado_id uuid, p_fecha_firma date, p_fecha_vigencia_hasta date, p_documento_url text default null
)
returns uuid
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_anio integer := (extract(year from coalesce(p_fecha_firma, (timezone('America/Mexico_City', now()))::date)))::integer;
  v_consec integer;
  v_folio text;
  v_id uuid;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: crear_contrato_asociado exige sesion DG';
  end if;
  if not exists (select 1 from partners.asociados where id = p_asociado_id) then
    raise exception 'asociado_no_existe';
  end if;
  if p_fecha_firma is null then
    raise exception 'fecha_firma_obligatoria';
  end if;
  insert into partners.secuencias_folio (tipo, clave, ultimo) values ('contrato', v_anio::text, 0) on conflict (tipo, clave) do nothing;
  select ultimo + 1 into v_consec from partners.secuencias_folio where tipo = 'contrato' and clave = v_anio::text for update;
  update partners.secuencias_folio set ultimo = v_consec where tipo = 'contrato' and clave = v_anio::text;
  v_folio := concat('CTR-', v_anio::text, '-', lpad(v_consec::text, 6, '0'));
  insert into partners.contratos_asociado (asociado_id, folio, estado, fecha_firma, fecha_vigencia_hasta, documento_url)
  values (p_asociado_id, v_folio, 'vigente', p_fecha_firma, p_fecha_vigencia_hasta, p_documento_url)
  returning id into v_id;
  perform partners.auditar('contratos_asociado', v_id, 'crear_contrato_asociado', auth.uid(), 'direccion_general', 'contrato creado por DG',
    jsonb_build_object('folio', v_folio, 'asociado_id', p_asociado_id));
  return v_id;
end;
$func$;

-- ---- 5.8 preparar_liquidacion (DG) ------------------------------------------
create or replace function partners.preparar_liquidacion(
  p_asociado_id uuid, p_periodo text, p_comision_ids uuid[], p_montos integer[] default null
)
returns uuid
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_per partners.periodos_liquidacion%rowtype;
  v_asoc partners.asociados%rowtype;
  v_com partners.comisiones%rowtype;
  v_saldo integer;
  v_monto integer;
  v_total integer := 0;
  v_id uuid;
  v_folio text;
  v_consec integer;
  v_i integer;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: preparar_liquidacion exige sesion DG';
  end if;
  if p_comision_ids is null or cardinality(p_comision_ids) = 0 then
    raise exception 'comisiones_obligatorias: lista vacia';
  end if;
  if (select count(distinct c) from unnest(p_comision_ids) as c) <> cardinality(p_comision_ids) then
    raise exception 'comisiones_duplicadas';
  end if;
  if p_montos is not null and cardinality(p_montos) <> cardinality(p_comision_ids) then
    raise exception 'montos_incompletos: un monto por comision';
  end if;
  select * into v_per from partners.periodos_liquidacion where periodo = p_periodo;
  if v_per.id is null then
    raise exception 'periodo_no_existe: %', p_periodo;
  end if;
  if v_per.estado not in ('abierto', 'en_conciliacion', 'pendiente_de_autorizacion') then
    raise exception 'periodo_no_liquidable: estado %', v_per.estado;
  end if;
  select * into v_asoc from partners.asociados where id = p_asociado_id;
  if v_asoc.id is null then
    raise exception 'asociado_no_existe';
  end if;
  -- INC-16: pendiente, en revision y contrato_pendiente nunca tuvieron
  -- derechos; suspendido y baja liquidan solo derechos adquiridos.
  if v_asoc.estado in ('pendiente', 'en_revision', 'contrato_pendiente') then
    raise exception 'asociado_sin_derechos: estado %', v_asoc.estado;
  end if;
  for v_i in 1..cardinality(p_comision_ids) loop
    select * into v_com from partners.comisiones where id = p_comision_ids[v_i];
    if v_com.id is null then
      raise exception 'comision_no_existe';
    end if;
    if v_com.asociado_id <> p_asociado_id then
      raise exception 'comision_de_otro_asociado';
    end if;
    if v_com.estado not in ('generada', 'autorizada') then
      raise exception 'comision_no_liquidable: estado %', v_com.estado;
    end if;
    if v_com.periodo <> p_periodo then
      raise exception 'comision_de_otro_periodo: % distinto de %', v_com.periodo, p_periodo;
    end if;
    v_saldo := partners.saldo_comision_disponible(p_comision_ids[v_i]);
    if v_saldo <= 0 then
      raise exception 'comision_sin_saldo';
    end if;
    v_monto := case when p_montos is null then v_saldo else p_montos[v_i] end;
    if v_monto is null or v_monto <= 0 or v_monto > v_saldo then
      raise exception 'monto_partida_invalido: debe ser mayor que 0 y no mayor que el saldo %', v_saldo;
    end if;
    v_total := v_total + v_monto;
  end loop;
  insert into partners.secuencias_folio (tipo, clave, ultimo) values ('liquidacion', p_periodo, 0) on conflict (tipo, clave) do nothing;
  select ultimo + 1 into v_consec from partners.secuencias_folio where tipo = 'liquidacion' and clave = p_periodo for update;
  update partners.secuencias_folio set ultimo = v_consec where tipo = 'liquidacion' and clave = p_periodo;
  v_folio := concat('LIQ-', p_periodo, '-', lpad(v_consec::text, 4, '0'));
  insert into partners.liquidaciones (folio, asociado_id, periodo_id, periodo, total, estado)
  values (v_folio, p_asociado_id, v_per.id, p_periodo, v_total, 'revision')
  returning id into v_id;
  for v_i in 1..cardinality(p_comision_ids) loop
    select * into v_com from partners.comisiones where id = p_comision_ids[v_i];
    v_monto := case when p_montos is null then partners.saldo_comision_disponible(p_comision_ids[v_i]) else p_montos[v_i] end;
    insert into partners.liquidacion_partidas (liquidacion_id, comision_id, obligacion_id, monto)
    values (v_id, p_comision_ids[v_i], v_com.obligacion_id, v_monto);
  end loop;
  perform partners.auditar('liquidaciones', v_id, 'preparar_liquidacion', auth.uid(), 'direccion_general', 'liquidacion preparada por DG',
    jsonb_build_object('folio', v_folio, 'periodo', p_periodo, 'total', v_total, 'asociado_estado', v_asoc.estado));
  return v_id;
end;
$func$;

-- ---- 5.9 autorizar_liquidacion (DG) -----------------------------------------
create or replace function partners.autorizar_liquidacion(p_liquidacion_id uuid)
returns text
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_liq partners.liquidaciones%rowtype;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: autorizar_liquidacion exige sesion DG';
  end if;
  select * into v_liq from partners.liquidaciones where id = p_liquidacion_id;
  if v_liq.id is null then
    raise exception 'liquidacion_no_existe';
  end if;
  if v_liq.estado <> 'revision' then
    raise exception 'liquidacion_no_en_revision: estado %', v_liq.estado;
  end if;
  update partners.liquidaciones set estado = 'autorizada', autorizado_por = auth.uid() where id = p_liquidacion_id;
  perform partners.auditar('liquidaciones', p_liquidacion_id, 'autorizar_liquidacion', auth.uid(), 'direccion_general', 'liquidacion autorizada',
    jsonb_build_object('folio', v_liq.folio));
  return 'autorizada';
end;
$func$;

-- ---- 5.9 confirmar_liquidacion (DG) -----------------------------------------
create or replace function partners.confirmar_liquidacion(
  p_liquidacion_id uuid, p_evidencia_url text, p_motivo_excepcion text default null
)
returns text
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_liq partners.liquidaciones%rowtype;
  v_hoy date := (timezone('America/Mexico_City', now()))::date;
  v_mes_sig date;
  v_limite date;
  v_sembrado boolean;
  v_part record;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: confirmar_liquidacion exige sesion DG';
  end if;
  if p_evidencia_url is null or btrim(p_evidencia_url) = '' then
    raise exception 'evidencia_obligatoria: sin evidencia no hay pago';
  end if;
  select * into v_liq from partners.liquidaciones where id = p_liquidacion_id;
  if v_liq.id is null then
    raise exception 'liquidacion_no_existe';
  end if;
  if v_liq.estado <> 'autorizada' then
    raise exception 'liquidacion_no_autorizada: estado %', v_liq.estado;
  end if;
  -- Ventana: primeros 5 dias habiles del mes siguiente al periodo.
  v_mes_sig := ((concat(v_liq.periodo, '-01'))::date + interval '1 month')::date;
  select exists (select 1 from partners.calendario_dias_habiles where fecha >= v_mes_sig and fecha < v_mes_sig + interval '1 month') into v_sembrado;
  if v_sembrado then
    select fecha into v_limite from partners.calendario_dias_habiles
     where fecha >= v_mes_sig and es_habil is true order by fecha limit 1 offset 4;
    if v_limite is not null and v_hoy > v_limite then
      if p_motivo_excepcion is null or btrim(p_motivo_excepcion) = '' then
        raise exception 'fuera_ventana_liquidacion: limite %; se exige motivo de excepcion', v_limite;
      end if;
    end if;
  end if;
  update partners.liquidaciones set estado = 'pagada', evidencia_url = p_evidencia_url, pagado_por = auth.uid() where id = p_liquidacion_id;
  -- Solo la comision totalmente saldada pasa a pagada (A-LIQ-PARC).
  for v_part in select comision_id from partners.liquidacion_partidas where liquidacion_id = p_liquidacion_id loop
    if partners.saldo_comision_disponible(v_part.comision_id) = 0 then
      update partners.comisiones set estado = 'pagada' where id = v_part.comision_id;
    end if;
  end loop;
  perform partners.auditar('liquidaciones', p_liquidacion_id, 'confirmar_liquidacion', auth.uid(), 'direccion_general',
    coalesce(p_motivo_excepcion, 'liquidacion pagada con evidencia'),
    jsonb_build_object('folio', v_liq.folio, 'total', v_liq.total, 'excepcion_ventana', (p_motivo_excepcion is not null), 'ventana_validada', v_sembrado));
  return 'pagada';
end;
$func$;

-- ---- 5.10 emitir_credencial_asociado (DG; token solo una vez) ---------------
create or replace function partners.emitir_credencial_asociado(p_asociado_id uuid)
returns text
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_asoc partners.asociados%rowtype;
  v_token text;
  v_hash text;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: emitir_credencial_asociado exige sesion DG';
  end if;
  select * into v_asoc from partners.asociados where id = p_asociado_id;
  if v_asoc.id is null then
    raise exception 'asociado_no_existe';
  end if;
  if v_asoc.estado <> 'activo' then
    raise exception 'asociado_no_activo: estado %', v_asoc.estado;
  end if;
  -- Token: 32 bytes aleatorios en base64url (43 caracteres, sin relleno).
  v_token := rtrim(replace(replace(encode(gen_random_bytes(32), 'base64'), '+', '-'), '/', '_'), '=');
  v_hash := encode(sha256(convert_to(v_token, 'UTF8')), 'hex');
  update partners.credenciales_asociado set revocada = true, revocada_en = now()
   where asociado_id = p_asociado_id and revocada = false;
  insert into partners.credenciales_asociado (asociado_id, token_hash, revocada)
  values (p_asociado_id, v_hash, false);
  -- La auditoria NUNCA registra el token, solo el hash (PSEG-14).
  perform partners.auditar('credenciales_asociado', p_asociado_id, 'emitir_credencial_asociado', auth.uid(), 'direccion_general', 'credencial emitida; anteriores revocadas',
    jsonb_build_object('token_hash', v_hash));
  return v_token;
end;
$func$;

-- ---- 5.11 verificar_credencial_asociado (publico, por hash) -----------------
create or replace function partners.verificar_credencial_asociado(p_token text)
returns jsonb
language sql
security definer
set search_path to 'partners', 'public'
as $func$
  select jsonb_build_object(
    'vigente', exists (select 1 from partners.credenciales_asociado where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and revocada = false),
    'institucion', 'Grupo DRAKON',
    'registro', 'CE0059-OC181-25'
  );
$func$;

-- ============================================================================
-- 03-rpc.sql (parte 3 de 3): campanas, publicidad, lecturas, reportes, avisos.
-- Adaptaciones en esta parte:
--   A-QR: preparar_publicidad devuelve el enlace y la carga util del QR
--     (payload), no una imagen: el QR se genera en el portal con un
--     generador local sin red (EF-02). El dominio del enlace es
--     drakon.com.mx, pendiente de confirmacion de la ruta del portal.
--   A-CECAEML: las campanas de certificacion NUNCA devuelven el logo
--     CECAEML hasta D-02 (INC-12).
--   A-RECIBO: registrar_credencial_recibo y verificar_recibo_publico
--     son los contrapartes en base de datos de EF-02 y EF-01: la EF
--     genera el token y el cifrado AES-GCM fuera de la base (Postgres
--     no hace AES-GCM) y persiste solo hash + cifrado + key_id;
--     verificar_recibo_publico busca por hash y devuelve solo valido,
--     folio y emisor (INC-24). Sin estas dos funciones la credencial
--     de recibo no tendria donde guardarse.
--   A-AVISO: sincronizar_avisos admite tambien la identidad de tarea
--     programada (sesion sin usuario con current_user postgres o
--     service_role); en Supabase seria service_role. El canal correo
--     no se usa: sin proveedor ni consentimiento registrado (D-06).
-- ============================================================================

-- ---- 5.12 crear_campana (DG) -------------------------------------------------
create or replace function partners.crear_campana(
  p_tipo text, p_titulo text, p_texto text, p_precio_centavos integer,
  p_formatos text[], p_vigencia_desde date, p_vigencia_hasta date,
  p_autorizacion_certificacion boolean default false
)
returns uuid
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_id uuid;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: crear_campana exige sesion DG';
  end if;
  if p_tipo not in ('curso', 'certificacion') then
    raise exception 'tipo_campana_invalido: %', p_tipo;
  end if;
  if p_tipo = 'certificacion' and p_autorizacion_certificacion is not true then
    raise exception 'certificacion_sin_autorizacion: se exige autorizacion de certificacion (INC-12)';
  end if;
  if p_formatos is null or cardinality(p_formatos) = 0 then
    raise exception 'formatos_obligatorios';
  end if;
  if exists (select 1 from unnest(p_formatos) as f where f not in ('cuadrado', 'historia', 'vertical')) then
    raise exception 'formato_invalido: solo cuadrado, historia, vertical';
  end if;
  if p_precio_centavos is not null and p_precio_centavos < 0 then
    raise exception 'precio_invalido';
  end if;
  if p_titulo is null or btrim(p_titulo) = '' or p_texto is null or btrim(p_texto) = '' then
    raise exception 'titulo_texto_obligatorios';
  end if;
  insert into partners.campanas (tipo, titulo, texto, precio_centavos, formatos, estado, autorizacion_certificacion, vigencia_desde, vigencia_hasta)
  values (p_tipo, p_titulo, p_texto, p_precio_centavos, p_formatos, 'borrador', coalesce(p_autorizacion_certificacion, false), p_vigencia_desde, p_vigencia_hasta)
  returning id into v_id;
  perform partners.auditar('campanas', v_id, 'crear_campana', auth.uid(), 'direccion_general', 'campana creada en borrador',
    jsonb_build_object('tipo', p_tipo, 'titulo', p_titulo));
  return v_id;
end;
$func$;

-- ---- 5.12 autorizar_campana (DG) ---------------------------------------------
create or replace function partners.autorizar_campana(p_campana_id uuid)
returns text
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_cam partners.campanas%rowtype;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: autorizar_campana exige sesion DG';
  end if;
  select * into v_cam from partners.campanas where id = p_campana_id;
  if v_cam.id is null then
    raise exception 'campana_no_existe';
  end if;
  if v_cam.estado <> 'borrador' then
    raise exception 'campana_no_borrador: estado %', v_cam.estado;
  end if;
  update partners.campanas set estado = 'autorizada' where id = p_campana_id;
  perform partners.auditar('campanas', p_campana_id, 'autorizar_campana', auth.uid(), 'direccion_general', 'campana autorizada',
    jsonb_build_object('tipo', v_cam.tipo, 'titulo', v_cam.titulo));
  return 'autorizada';
end;
$func$;

-- ---- 5.13 validar_telefono_publicidad (DG) -----------------------------------
create or replace function partners.validar_telefono_publicidad(p_asociado_id uuid, p_telefono text)
returns boolean
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: validar_telefono_publicidad exige sesion DG';
  end if;
  if p_telefono is null or p_telefono !~ '^[0-9]{10}$' then
    raise exception 'telefono_invalido: se exigen 10 digitos';
  end if;
  if not exists (select 1 from partners.asociados where id = p_asociado_id) then
    raise exception 'asociado_no_existe';
  end if;
  update partners.asociados
     set telefono_publicidad = p_telefono, telefono_publicidad_validado = true, telefono_publicidad_validado_en = now()
   where id = p_asociado_id;
  perform partners.auditar('asociados', p_asociado_id, 'validar_telefono_publicidad', auth.uid(), 'direccion_general', 'telefono de publicidad validado',
    jsonb_build_object('telefono_publicidad', p_telefono));
  return true;
end;
$func$;

-- ---- 5.14 preparar_publicidad (asociado activo) ------------------------------
create or replace function partners.preparar_publicidad(p_campana_id uuid, p_formato text)
returns jsonb
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_asoc partners.asociados%rowtype;
  v_cam partners.campanas%rowtype;
  v_hoy date := (timezone('America/Mexico_City', now()))::date;
  v_enlace text;
begin
  select * into v_asoc from partners.asociados where user_id = auth.uid() and estado = 'activo';
  if v_asoc.id is null then
    raise exception 'asociado_no_activo: solo un asociado activo prepara publicidad';
  end if;
  select * into v_cam from partners.campanas where id = p_campana_id;
  if v_cam.id is null then
    raise exception 'campana_no_existe';
  end if;
  if v_cam.estado <> 'autorizada' then
    raise exception 'campana_no_autorizada: estado %', v_cam.estado;
  end if;
  if (v_cam.vigencia_desde is not null and v_hoy < v_cam.vigencia_desde) or (v_cam.vigencia_hasta is not null and v_hoy > v_cam.vigencia_hasta) then
    raise exception 'campana_fuera_de_vigencia';
  end if;
  if p_formato is null or not (p_formato = any (v_cam.formatos)) then
    raise exception 'formato_no_permitido: %', p_formato;
  end if;
  if v_asoc.codigo_publico is null or v_asoc.telefono_publicidad_validado is not true or v_asoc.telefono_publicidad is null then
    raise exception 'publicidad_incompleta: codigo publico y telefono validado obligatorios';
  end if;
  v_enlace := concat('https://drakon.com.mx/partners/', v_asoc.codigo_publico);
  return jsonb_build_object(
    'titulo', v_cam.titulo,
    'texto', v_cam.texto,
    'precio_centavos', v_cam.precio_centavos,
    'telefono', v_asoc.telefono_publicidad,
    'referencia', v_asoc.codigo_publico,
    'enlace', v_enlace,
    'qr_payload', concat(v_enlace, '?campana=', v_cam.id::text),
    'logos', case v_cam.tipo when 'curso' then array['ICSD', 'DRAKON', 'CONOCER'] else array['DRAKON', 'CONOCER'] end,
    'registro', 'CE0059-OC181-25',
    'tipo', v_cam.tipo,
    'formato', p_formato
  );
end;
$func$;

-- ---- 5.15 lecturas propias del asociado --------------------------------------
create or replace function partners.mis_referidos(p_limite integer default 50, p_desplazamiento integer default 0)
returns setof partners.preinscripciones
language sql
security definer
set search_path to 'partners', 'public'
as $func$
  select p.* from partners.preinscripciones p
   where p.asociado_id = partners.mi_asociado_id()
     and exists (select 1 from partners.asociados a where a.id = partners.mi_asociado_id() and a.estado = 'activo')
   order by p.created_at desc
   limit least(greatest(coalesce(p_limite, 50), 1), 200)
  offset greatest(coalesce(p_desplazamiento, 0), 0);
$func$;

create or replace function partners.mis_comisiones(p_limite integer default 50, p_desplazamiento integer default 0)
returns setof partners.comisiones
language sql
security definer
set search_path to 'partners', 'public'
as $func$
  select c.* from partners.comisiones c
   where c.asociado_id = partners.mi_asociado_id()
     and exists (select 1 from partners.asociados a where a.id = partners.mi_asociado_id() and a.estado = 'activo')
   order by c.created_at desc
   limit least(greatest(coalesce(p_limite, 50), 1), 200)
  offset greatest(coalesce(p_desplazamiento, 0), 0);
$func$;

create or replace function partners.mis_liquidaciones(p_limite integer default 50, p_desplazamiento integer default 0)
returns setof partners.liquidaciones
language sql
security definer
set search_path to 'partners', 'public'
as $func$
  select l.* from partners.liquidaciones l
   where l.asociado_id = partners.mi_asociado_id()
     and exists (select 1 from partners.asociados a where a.id = partners.mi_asociado_id() and a.estado = 'activo')
   order by l.created_at desc
   limit least(greatest(coalesce(p_limite, 50), 1), 200)
  offset greatest(coalesce(p_desplazamiento, 0), 0);
$func$;

create or replace function partners.mis_recibos(p_limite integer default 50, p_desplazamiento integer default 0)
returns setof partners.recibos
language sql
security definer
set search_path to 'partners', 'public'
as $func$
  select r.* from partners.recibos r
   where r.asociado_id = partners.mi_asociado_id()
     and exists (select 1 from partners.asociados a where a.id = partners.mi_asociado_id() and a.estado = 'activo')
   order by r.created_at desc
   limit least(greatest(coalesce(p_limite, 50), 1), 200)
  offset greatest(coalesce(p_desplazamiento, 0), 0);
$func$;

-- ---- 5.16 indicadores_direccion (DG) e indicadores_propios (asociado) --------
create or replace function partners.indicadores_direccion()
returns jsonb
language sql
security definer
set search_path to 'partners', 'public'
as $func$
  select case when not partners.es_dg() then
    jsonb_build_object('error', 'solo_direccion_general')
  else jsonb_build_object(
    'exigible_total', coalesce((select sum(exigible) from partners.obligaciones), 0),
    'ingresos_confirmados', coalesce((select sum(importe) from partners.pagos where estado = 'confirmado'), 0),
    'saldo_por_cubrir', coalesce((select sum(partners.saldo_obligacion(id)) from partners.obligaciones where estado in ('pendiente', 'parcial')), 0),
    'comisiones_generadas', coalesce((select sum(monto) from partners.comisiones where estado in ('generada', 'en_revision', 'autorizada', 'ajustada', 'pagada')), 0),
    'comisiones_pagadas', coalesce((select sum(monto) from partners.comisiones where estado = 'pagada'), 0),
    'liquidaciones_pagadas', coalesce((select sum(total) from partners.liquidaciones where estado = 'pagada'), 0),
    'liquidaciones_autorizadas', coalesce((select sum(total) from partners.liquidaciones where estado = 'autorizada'), 0),
    'por_asociado', coalesce((select jsonb_agg(row_to_json(t)) from (
      select a.id as asociado_id, a.nombre, a.codigo_publico,
        (select count(*) from partners.preinscripciones p where p.asociado_id = a.id) as referencias,
        (select count(*) from partners.preinscripciones p where p.asociado_id = a.id and p.estado = 'aceptada') as aceptados,
        coalesce((select sum(c.monto) from partners.comisiones c where c.asociado_id = a.id), 0) as comisiones,
        coalesce((select sum(l.total) from partners.liquidaciones l where l.asociado_id = a.id and l.estado = 'pagada'), 0) as liquidado
        from partners.asociados a order by comisiones desc
    ) t), '[]'::jsonb),
    'por_sede', coalesce((select jsonb_agg(row_to_json(t)) from (
      select sede, count(*) as referencias
        from partners.preinscripciones group by sede order by sede
    ) t), '[]'::jsonb)
  ) end;
$func$;

create or replace function partners.indicadores_propios()
returns jsonb
language sql
security definer
set search_path to 'partners', 'public'
as $func$
  select case when partners.mi_asociado_id() is null then
    jsonb_build_object('error', 'asociado_no_identificado')
  when not exists (select 1 from partners.asociados a where a.id = partners.mi_asociado_id() and a.estado = 'activo') then
    jsonb_build_object('error', 'asociado_no_activo')
  else jsonb_build_object(
    'referencias', (select count(*) from partners.preinscripciones where asociado_id = partners.mi_asociado_id()),
    'aceptados', (select count(*) from partners.preinscripciones where asociado_id = partners.mi_asociado_id() and estado = 'aceptada'),
    'comisiones_generadas', coalesce((select sum(monto) from partners.comisiones where asociado_id = partners.mi_asociado_id()), 0),
    'liquidado', coalesce((select sum(total) from partners.liquidaciones where asociado_id = partners.mi_asociado_id() and estado = 'pagada'), 0)
  ) end;
$func$;

-- ---- 5.17 sincronizar_avisos (DG o tarea programada) -------------------------
create or replace function partners.sincronizar_avisos(p_hoy date)
returns integer
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_creados integer := 0;
  v_tarea boolean := (auth.uid() is null and current_user in ('postgres', 'service_role'));
  v_lote uuid := gen_random_uuid();
  v_o record;
  v_dif integer;
  v_etapa text;
  v_canal text;
  v_saldo integer;
begin
  if not partners.es_dg() and not v_tarea then
    raise exception 'solo_direccion_general_o_tarea: sincronizar_avisos exige DG o tarea programada';
  end if;
  if p_hoy is null then
    raise exception 'fecha_obligatoria';
  end if;
  -- Cancelar avisos pendientes de obligaciones ya saldadas.
  update partners.avisos_cobranza set estado = 'cancelado'
   where estado = 'pendiente'
     and partners.saldo_obligacion(obligacion_id) = 0;
  for v_o in select * from partners.obligaciones where tipo = 'mensualidad' and estado in ('pendiente', 'parcial') loop
    v_saldo := partners.saldo_obligacion(v_o.id);
    if v_saldo > 0 then
      v_dif := (v_o.vence - p_hoy)::integer;
      v_etapa := case v_dif when 5 then 'preventivo' when 1 then 'proximo' when 0 then 'vence' when -3 then 'vencido' when -7 then 'alerta' else null end;
      if v_etapa is not null then
        v_canal := case v_etapa when 'alerta' then 'administracion' else 'interno' end;
        insert into partners.avisos_cobranza (obligacion_id, inscripcion_id, etapa, canal, vence, saldo_centavos, estado)
        values (v_o.id, v_o.inscripcion_id, v_etapa, v_canal, v_o.vence, v_saldo, 'pendiente')
        on conflict (obligacion_id, vence, etapa, canal) do nothing;
        if found then
          v_creados := v_creados + 1;
        end if;
      end if;
    end if;
  end loop;
  perform partners.auditar('avisos_cobranza', v_lote, 'sincronizar_avisos', auth.uid(), case when v_tarea then 'tarea_programada' else 'direccion_general' end, 'sincronizacion diaria de avisos',
    jsonb_build_object('hoy', p_hoy::text, 'creados', v_creados, 'lote', v_lote::text));
  return v_creados;
end;
$func$;

-- ---- 5.18 cerrar_periodo y avanzar_estado_periodo (DG o tarea; INC-19) -------
-- Correccion Frente R (OT-DT-PARTNERS-04): el candidato PARTNERS-03 tenia los
-- 7 estados de periodo y la ventana de 5 dias habiles, pero ninguna funcion
-- creaba el periodo siguiente ni movia el estado: el corte mensual solo
-- existia en los fixtures sembrados a mano. cerrar_periodo ejecuta el corte
-- al ultimo dia del mes (estado abierto a en_conciliacion, fecha_corte y
-- fecha_limite_liquidacion al 5o dia habil del mes siguiente cuando el
-- calendario esta sembrado) y abre el periodo siguiente en estado abierto.
-- avanzar_estado_periodo mueve el estado por las transiciones del anexo
-- AS-01.4. La programacion mensual del corte (pg_cron o llamada a la tarea)
-- es despliegue y queda para DT; en aislado se ejecuta la RPC.
create or replace function partners.cerrar_periodo(p_periodo text)
returns text
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_tarea boolean := (auth.uid() is null and current_user in ('postgres', 'service_role'));
  v_per partners.periodos_liquidacion%rowtype;
  v_corte date;
  v_mes_sig date;
  v_sig text;
  v_sembrado boolean;
  v_limite date;
begin
  if not partners.es_dg() and not v_tarea then
    raise exception 'solo_direccion_general_o_tarea: cerrar_periodo exige DG o tarea programada';
  end if;
  if p_periodo is null or p_periodo !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'periodo_invalido: %', coalesce(p_periodo, '');
  end if;
  select * into v_per from partners.periodos_liquidacion where periodo = p_periodo;
  if v_per.id is null then
    raise exception 'periodo_no_existe: %', p_periodo;
  end if;
  if v_per.estado <> 'abierto' then
    raise exception 'periodo_no_abierto: estado %', v_per.estado;
  end if;
  v_corte := ((p_periodo || '-01')::date + interval '1 month' - interval '1 day')::date;
  v_mes_sig := ((p_periodo || '-01')::date + interval '1 month')::date;
  v_sig := to_char(v_mes_sig, 'YYYY-MM');
  select exists (select 1 from partners.calendario_dias_habiles where fecha >= v_mes_sig and fecha < v_mes_sig + interval '1 month') into v_sembrado;
  if v_sembrado then
    select fecha into v_limite from partners.calendario_dias_habiles
     where fecha >= v_mes_sig and es_habil is true order by fecha limit 1 offset 4;
  end if;
  update partners.periodos_liquidacion
     set estado = 'en_conciliacion', fecha_corte = v_corte, fecha_limite_liquidacion = v_limite
   where periodo = p_periodo;
  insert into partners.periodos_liquidacion (periodo, estado, fecha_corte, fecha_limite_liquidacion)
  values (v_sig, 'abierto', null, null)
  on conflict (periodo) do nothing;
  perform partners.auditar('periodos_liquidacion', v_per.id, 'cerrar_periodo', auth.uid(),
    case when v_tarea then 'tarea_programada' else 'direccion_general' end,
    'corte mensual ejecutado; periodo siguiente abierto',
    jsonb_build_object('periodo', p_periodo, 'fecha_corte', v_corte::text,
      'fecha_limite_liquidacion', v_limite::text, 'periodo_siguiente', v_sig, 'ventana_validada', v_sembrado));
  return v_sig;
end;
$func$;

create or replace function partners.avanzar_estado_periodo(p_periodo text, p_destino text)
returns text
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_per partners.periodos_liquidacion%rowtype;
  v_permitido boolean;
begin
  if not partners.es_dg() then
    raise exception 'solo_direccion_general: avanzar_estado_periodo exige sesion DG';
  end if;
  select * into v_per from partners.periodos_liquidacion where periodo = p_periodo;
  if v_per.id is null then
    raise exception 'periodo_no_existe: %', p_periodo;
  end if;
  v_permitido := case v_per.estado
    when 'en_conciliacion' then p_destino = 'pendiente_de_autorizacion'
    when 'pendiente_de_autorizacion' then p_destino = 'autorizado'
    when 'autorizado' then p_destino in ('parcialmente_liquidado', 'liquidado')
    when 'parcialmente_liquidado' then p_destino = 'liquidado'
    when 'liquidado' then p_destino = 'cerrado'
    else false end;
  if not coalesce(v_permitido, false) then
    raise exception 'transicion_periodo_no_permitida: % a %', v_per.estado, coalesce(p_destino, '');
  end if;
  update partners.periodos_liquidacion set estado = p_destino where periodo = p_periodo;
  perform partners.auditar('periodos_liquidacion', v_per.id, 'avanzar_estado_periodo', auth.uid(), 'direccion_general',
    'transicion de estado de periodo',
    jsonb_build_object('periodo', p_periodo, 'origen', v_per.estado, 'destino', p_destino));
  return p_destino;
end;
$func$;

-- ---- Extra: credencial de recibo (contrapartes de EF-02 y EF-01) -------------
-- La Edge Function genera el token y el cifrado AES-GCM y persiste aqui
-- solo hash + cifrado + key_id. El token en claro nunca llega a la base.
create or replace function partners.registrar_credencial_recibo(
  p_recibo_id uuid, p_token_hash text, p_cifrado jsonb, p_key_id text
)
returns uuid
language plpgsql
security definer
set search_path to 'partners', 'public'
as $func$
declare
  v_rec partners.recibos%rowtype;
  v_id uuid;
begin
  if not partners.es_dg() and current_user not in ('postgres', 'service_role') then
    raise exception 'solo_direccion_general_o_servicio: registrar_credencial_recibo';
  end if;
  select * into v_rec from partners.recibos where id = p_recibo_id;
  if v_rec.id is null then
    raise exception 'recibo_no_existe';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'token_hash_invalido';
  end if;
  if p_cifrado is null or p_key_id is null or btrim(p_key_id) = '' then
    raise exception 'cifrado_key_id_obligatorios';
  end if;
  insert into partners.credenciales_recibo (recibo_id, folio, token_hash, cifrado, key_id)
  values (p_recibo_id, v_rec.folio, p_token_hash, p_cifrado, p_key_id)
  on conflict (recibo_id) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from partners.credenciales_recibo where recibo_id = p_recibo_id;
  end if;
  return v_id;
end;
$func$;

-- Verificacion publica de recibo: solo valido, folio y emisor (INC-24).
create or replace function partners.verificar_recibo_publico(p_token text)
returns jsonb
language sql
security definer
set search_path to 'partners', 'public'
as $func$
  select case when exists (
    select 1 from partners.credenciales_recibo
     where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
  ) then
    jsonb_build_object('valido', true, 'folio', (select folio from partners.credenciales_recibo where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') limit 1), 'emisor', 'Grupo DRAKON')
  else
    jsonb_build_object('valido', false, 'folio', null, 'emisor', 'Grupo DRAKON')
  end;
$func$;

do $$
declare
  n integer;
begin
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'partners' and p.proname not in ('tocar_updated_at', 'auditar');
  raise notice 'RPC partners: % funciones: 29 RPC (diseno 24 + crear_contrato_asociado + registrar_credencial_recibo + verificar_recibo_publico + cerrar_periodo + avanzar_estado_periodo) y 8 de apoyo.', n;
end $$;
