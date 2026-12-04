-- ============================================================================
-- OT-DT-PARTNERS-03, Frente B — 01-esquema.sql
-- Esquema partners: 20 tablas segun diseno-capa-servidor.txt seccion 2.
-- Base partners_aislado, PostgreSQL 17.12 local 127.0.0.1:5433.
-- Importes siempre en centavos enteros MXN. Fechas de vencimiento en
-- date, marcas de tiempo en timestamptz. Zona de negocio
-- America/Mexico_City (se fija por sesion en las RPC).
-- Sin caracter de tuberia en este archivo: concatenacion con concat().
-- Adaptaciones respecto al diseno (ver 00b y el informe):
--   A-FOLIO: secuencias_folio con PK (tipo, clave) en lugar de PK tipo
--     con columna anio: el folio de liquidacion es LIQ-AAAA-MM-NNNN con
--     secuencia POR PERIODO (diseno 2.9); con PK tipo solo habria una
--     secuencia por tipo. Contrato usa clave = anio (AAAA); liquidacion
--     usa clave = periodo (AAAA-MM). Misma tecnica FOR UPDATE.
--   A-CURP: curp_hash es SHA-256 hex de 64; la CURP en claro nunca se
--     guarda en este esquema (INC-10).
--   A-TOK: token_hash es SHA-256 hex de 64; el token en claro nunca se
--     guarda (INC-05, INC-24).
-- Reversion: 99-reversion.sql (DROP SCHEMA partners CASCADE en aislado).
-- ============================================================================

create schema if not exists partners;

-- pgcrypto: gen_random_bytes() para los tokens de credencial (5.10).
-- Sin esta extension emitir_credencial_asociado falla (detectado por
-- PF-22 en la primera ejecucion de pruebas).
create extension if not exists pgcrypto;

-- Funcion generica updated_at.
create or replace function partners.tocar_updated_at()
returns trigger
language plpgsql
as $func$
begin
  new.updated_at = now();
  return new;
end;
$func$;

-- 2.1 asociados (INC-06 expediente completo, INC-23 publicidad).
create table partners.asociados (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete restrict,
  codigo_publico text unique not null,
  tipo text not null,
  nombre text not null,
  representante text,
  telefono text not null,
  correo text not null unique,
  domicilio text,
  sede_referencia text not null,
  telefono_publicidad text,
  telefono_publicidad_validado boolean not null default false,
  telefono_publicidad_validado_en timestamptz,
  estado text not null default 'pendiente',
  datos_liquidacion jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint asociados_codigo_check check (codigo_publico ~ '^[A-Za-z0-9_-]{8,80}$'),
  constraint asociados_tipo_check check (tipo in ('persona', 'negocio')),
  constraint asociados_representante_check check (tipo <> 'negocio' or (representante is not null and btrim(representante) <> '')),
  constraint asociados_telefono_check check (telefono ~ '^[0-9]{10}$'),
  constraint asociados_correo_check check (correo ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
  constraint asociados_sede_check check (sede_referencia in ('Apatzingan', 'Buenavista', 'Tepalcatepec')),
  constraint asociados_tel_pub_check check (telefono_publicidad is null or telefono_publicidad ~ '^[0-9]{10}$'),
  constraint asociados_estado_check check (estado in ('pendiente', 'en_revision', 'contrato_pendiente', 'activo', 'suspendido', 'baja_voluntaria', 'baja_administrativa'))
);
create index asociados_user_id_idx on partners.asociados (user_id);
create index asociados_estado_idx on partners.asociados (estado);
create index asociados_sede_idx on partners.asociados (sede_referencia);

-- 2.2 contratos_asociado (INC-06).
create table partners.contratos_asociado (
  id uuid primary key default gen_random_uuid(),
  asociado_id uuid not null references partners.asociados(id) on delete restrict,
  folio text not null unique,
  estado text not null default 'vigente',
  fecha_firma date,
  fecha_vigencia_hasta date,
  documento_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contratos_estado_check check (estado in ('vigente', 'vencido', 'rescindido')),
  constraint contratos_folio_check check (folio ~ '^CTR-[0-9]{4}-[0-9]{6}$')
);
create index contratos_asociado_idx on partners.contratos_asociado (asociado_id);
create index contratos_estado_idx on partners.contratos_asociado (estado);

-- 2.3 preinscripciones (INC-10 hash, INC-17 timestamptz, INC-18 canal/municipio/etapa/folio servidor).
create table partners.preinscripciones (
  id uuid primary key default gen_random_uuid(),
  folio text not null unique,
  asociado_id uuid not null references partners.asociados(id) on delete restrict,
  curp_hash text not null,
  nombre text not null,
  telefono text not null,
  correo text not null,
  sede text not null,
  curso text not null default 'barberia',
  horario text,
  canal text not null,
  municipio text,
  etapa_contacto text not null default 'pre_registro',
  estado text not null default 'pendiente',
  fecha timestamptz not null default now(),
  vence timestamptz not null,
  inscripcion_id uuid references public.inscripciones(id) on delete restrict,
  motivo_rechazo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pre_curp_hash_check check (curp_hash ~ '^[0-9a-f]{64}$'),
  constraint pre_telefono_check check (telefono ~ '^[0-9]{10}$'),
  constraint pre_correo_check check (correo ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
  constraint pre_sede_check check (sede in ('Apatzingan', 'Buenavista', 'Tepalcatepec')),
  constraint pre_canal_check check (canal in ('manual', 'enlace', 'qr', 'referido', 'otro')),
  constraint pre_etapa_check check (etapa_contacto in ('prospecto', 'contacto', 'pre_registro', 'validacion', 'aceptada', 'rechazada', 'vencida')),
  constraint pre_estado_check check (estado in ('pendiente', 'aceptada', 'rechazada', 'vencida', 'cancelada'))
);
-- Un solo pre-registro vivo por curp_hash (prioridad al primer registro valido).
create unique index pre_curp_vivo_unico on partners.preinscripciones (curp_hash)
  where estado not in ('rechazada', 'vencida', 'cancelada');
create index pre_asociado_idx on partners.preinscripciones (asociado_id);
create index pre_curp_idx on partners.preinscripciones (curp_hash);
create index pre_estado_idx on partners.preinscripciones (estado);
create index pre_vence_idx on partners.preinscripciones (vence);

-- 2.4 obligaciones (INC-03 vence obligatoria, INC-04 duracion 6-8, INC-13 inscripcion UUID).
create table partners.obligaciones (
  id uuid primary key default gen_random_uuid(),
  inscripcion_id uuid not null references public.inscripciones(id) on delete restrict,
  perfil_id uuid references public.perfiles(id) on delete restrict,
  preinscripcion_id uuid references partners.preinscripciones(id) on delete restrict,
  asociado_id uuid not null references partners.asociados(id) on delete restrict,
  tipo text not null,
  mensualidad integer not null default 0,
  duracion_meses integer not null,
  exigible integer not null,
  vence date not null,
  estado text not null default 'pendiente',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint obl_tipo_check check (tipo in ('inscripcion', 'mensualidad')),
  constraint obl_mensualidad_check check (mensualidad between 0 and 8),
  constraint obl_mensualidad_tipo_check check ((tipo = 'inscripcion' and mensualidad = 0) or (tipo = 'mensualidad' and mensualidad between 1 and 8)),
  constraint obl_duracion_check check (duracion_meses in (6, 7, 8)),
  constraint obl_mensualidad_duracion_check check (mensualidad <= duracion_meses),
  constraint obl_exigible_check check (exigible >= 0),
  constraint obl_estado_check check (estado in ('pendiente', 'parcial', 'liquidada', 'cancelada')),
  constraint obl_unica unique (inscripcion_id, mensualidad)
);
create index obl_inscripcion_idx on partners.obligaciones (inscripcion_id);
create index obl_asociado_idx on partners.obligaciones (asociado_id);
create index obl_estado_idx on partners.obligaciones (estado);
create index obl_vence_idx on partners.obligaciones (vence);

-- 2.5 pagos (idempotencia, confirmacion solo DG).
create table partners.pagos (
  id uuid primary key default gen_random_uuid(),
  idempotencia_key text not null unique,
  obligacion_id uuid not null references partners.obligaciones(id) on delete restrict,
  importe integer not null,
  canal text not null,
  referencia_externa text,
  confirmado_por uuid references public.perfiles(id),
  confirmado_en timestamptz,
  estado text not null default 'registrado',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pagos_importe_check check (importe > 0),
  constraint pagos_canal_check check (canal in ('institucional')),
  constraint pagos_estado_check check (estado in ('registrado', 'confirmado', 'rechazado'))
);
create index pagos_obligacion_idx on partners.pagos (obligacion_id);
create index pagos_estado_idx on partners.pagos (estado);

-- 2.6 comisiones (INC-07 siete estados, una por obligacion).
create table partners.comisiones (
  id uuid primary key default gen_random_uuid(),
  obligacion_id uuid not null unique references partners.obligaciones(id) on delete restrict,
  asociado_id uuid not null references partners.asociados(id) on delete restrict,
  inscripcion_id uuid not null references public.inscripciones(id) on delete restrict,
  monto integer not null,
  periodo text not null,
  estado text not null default 'pendiente',
  fecha_generacion timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint com_monto_check check (monto >= 0),
  constraint com_periodo_check check (periodo ~ '^[0-9]{4}-[0-9]{2}$'),
  constraint com_estado_check check (estado in ('pendiente', 'generada', 'en_revision', 'autorizada', 'pagada', 'ajustada', 'cancelada'))
);
create index com_asociado_idx on partners.comisiones (asociado_id);
create index com_periodo_idx on partners.comisiones (periodo);
create index com_estado_idx on partners.comisiones (estado);

-- 2.7 ajustes_comision (INC-07 devoluciones con autorizacion, sin borrar).
create table partners.ajustes_comision (
  id uuid primary key default gen_random_uuid(),
  comision_id uuid not null references partners.comisiones(id) on delete restrict,
  tipo text not null,
  monto integer not null,
  motivo text not null,
  estado text not null default 'pendiente',
  autorizado_por uuid references public.perfiles(id),
  autorizado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint aj_tipo_check check (tipo in ('ajuste', 'devolucion')),
  constraint aj_monto_check check (monto <> 0),
  constraint aj_estado_check check (estado in ('pendiente', 'autorizado', 'aplicado', 'rechazado'))
);
create index aj_comision_idx on partners.ajustes_comision (comision_id);
create index aj_estado_idx on partners.ajustes_comision (estado);

-- 2.8 periodos_liquidacion (INC-19 siete estados, corte y ventana).
create table partners.periodos_liquidacion (
  id uuid primary key default gen_random_uuid(),
  periodo text not null unique,
  estado text not null default 'abierto',
  fecha_corte date,
  fecha_limite_liquidacion date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint per_periodo_check check (periodo ~ '^[0-9]{4}-[0-9]{2}$'),
  constraint per_estado_check check (estado in ('abierto', 'en_conciliacion', 'pendiente_de_autorizacion', 'autorizado', 'parcialmente_liquidado', 'liquidado', 'cerrado'))
);

-- 2.9 liquidaciones (INC-16, INC-19).
create table partners.liquidaciones (
  id uuid primary key default gen_random_uuid(),
  folio text not null unique,
  asociado_id uuid not null references partners.asociados(id) on delete restrict,
  periodo_id uuid not null references partners.periodos_liquidacion(id) on delete restrict,
  periodo text not null,
  total integer not null,
  estado text not null default 'revision',
  evidencia_url text,
  autorizado_por uuid references public.perfiles(id),
  pagado_por uuid references public.perfiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint liq_folio_check check (folio ~ '^LIQ-[0-9]{4}-[0-9]{2}-[0-9]{4}$'),
  constraint liq_periodo_check check (periodo ~ '^[0-9]{4}-[0-9]{2}$'),
  constraint liq_total_check check (total > 0),
  constraint liq_estado_check check (estado in ('revision', 'autorizada', 'pagada', 'cancelada'))
);
create index liq_asociado_idx on partners.liquidaciones (asociado_id);
create index liq_periodo_idx on partners.liquidaciones (periodo);
create index liq_estado_idx on partners.liquidaciones (estado);

-- 2.10 liquidacion_partidas (anti-doble-compromiso por unique + RPC).
create table partners.liquidacion_partidas (
  id uuid primary key default gen_random_uuid(),
  liquidacion_id uuid not null references partners.liquidaciones(id) on delete cascade,
  comision_id uuid not null references partners.comisiones(id) on delete restrict,
  obligacion_id uuid not null references partners.obligaciones(id) on delete restrict,
  monto integer not null,
  created_at timestamptz not null default now(),
  constraint part_monto_check check (monto > 0),
  constraint part_unica unique (liquidacion_id, comision_id)
);
create index part_liquidacion_idx on partners.liquidacion_partidas (liquidacion_id);
create index part_comision_idx on partners.liquidacion_partidas (comision_id);

-- 2.11 recibos (INC-08 secuencia por anio).
create table partners.recibos (
  id uuid primary key default gen_random_uuid(),
  folio text not null unique,
  anio integer not null,
  consecutivo integer not null,
  pago_id uuid not null unique references partners.pagos(id) on delete restrict,
  inscripcion_id uuid not null references public.inscripciones(id) on delete restrict,
  asociado_id uuid references partners.asociados(id) on delete restrict,
  concepto text not null,
  mensualidad integer not null default 0,
  importe integer not null,
  fecha timestamptz not null,
  estado text not null default 'emitido',
  motivo_cancelacion text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rec_folio_check check (folio ~ '^DRK-[0-9]{4}-[0-9]{6}$'),
  constraint rec_anio_consec_unico unique (anio, consecutivo),
  constraint rec_concepto_check check (concepto in ('inscripcion', 'mensualidad')),
  constraint rec_mensualidad_check check (mensualidad between 0 and 8),
  constraint rec_importe_check check (importe > 0),
  constraint rec_estado_check check (estado in ('emitido', 'cancelado'))
);
create index rec_pago_idx on partners.recibos (pago_id);
create index rec_inscripcion_idx on partners.recibos (inscripcion_id);
create index rec_asociado_idx on partners.recibos (asociado_id);

-- 2.12 credenciales_recibo (INC-24, H2: solo hash + cifrado + key_id).
create table partners.credenciales_recibo (
  id uuid primary key default gen_random_uuid(),
  recibo_id uuid not null unique references partners.recibos(id) on delete restrict,
  folio text not null unique,
  token_hash text not null unique,
  cifrado jsonb not null,
  key_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cr_hash_check check (token_hash ~ '^[0-9a-f]{64}$')
);

-- 2.13 credenciales_asociado (INC-05: solo hash).
create table partners.credenciales_asociado (
  id uuid primary key default gen_random_uuid(),
  asociado_id uuid not null references partners.asociados(id) on delete restrict,
  token_hash text not null unique,
  revocada boolean not null default false,
  fecha_emision timestamptz not null default now(),
  revocada_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ca_hash_check check (token_hash ~ '^[0-9a-f]{64}$')
);
create index ca_asociado_idx on partners.credenciales_asociado (asociado_id);
create index ca_revocada_idx on partners.credenciales_asociado (revocada);

-- 2.14 campanas (INC-23; CECAEML sin uso hasta D-02).
create table partners.campanas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null,
  titulo text not null,
  texto text not null,
  precio_centavos integer,
  formatos text[] not null,
  estado text not null default 'borrador',
  autorizacion_certificacion boolean not null default false,
  vigencia_desde date,
  vigencia_hasta date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cam_tipo_check check (tipo in ('curso', 'certificacion')),
  constraint cam_precio_check check (precio_centavos is null or precio_centavos >= 0),
  constraint cam_formatos_check check (cardinality(formatos) > 0 and formatos <@ array['cuadrado', 'historia', 'vertical']),
  constraint cam_estado_check check (estado in ('borrador', 'autorizada', 'vencida', 'retirada')),
  constraint cam_cert_check check (tipo <> 'certificacion' or autorizacion_certificacion is true)
);
create index cam_tipo_idx on partners.campanas (tipo);
create index cam_estado_idx on partners.campanas (estado);

-- 2.15 avisos_cobranza (INC-03: solo de obligaciones con vence real).
create table partners.avisos_cobranza (
  id uuid primary key default gen_random_uuid(),
  obligacion_id uuid not null references partners.obligaciones(id) on delete restrict,
  inscripcion_id uuid not null references public.inscripciones(id) on delete restrict,
  etapa text not null,
  canal text not null,
  vence date not null,
  saldo_centavos integer not null,
  estado text not null default 'pendiente',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint av_etapa_check check (etapa in ('preventivo', 'proximo', 'vence', 'vencido', 'alerta')),
  constraint av_canal_check check (canal in ('interno', 'correo', 'administracion')),
  constraint av_saldo_check check (saldo_centavos >= 0),
  constraint av_estado_check check (estado in ('pendiente', 'enviado', 'cancelado')),
  constraint av_unico unique (obligacion_id, vence, etapa, canal)
);
create index av_obligacion_idx on partners.avisos_cobranza (obligacion_id);
create index av_estado_idx on partners.avisos_cobranza (estado);
create index av_vence_idx on partners.avisos_cobranza (vence);

-- 2.16 auditoria (solo insercion y lectura; sin UPDATE ni DELETE por RLS).
create table partners.auditoria (
  id uuid primary key default gen_random_uuid(),
  tabla text not null,
  registro_id uuid not null,
  accion text not null,
  actor_id uuid,
  actor_rol text,
  motivo text,
  detalle jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index aud_registro_idx on partners.auditoria (registro_id);
create index aud_accion_idx on partners.auditoria (accion);
create index aud_created_idx on partners.auditoria (created_at);

-- 2.17 calendario_dias_habiles (INC-19; lo siembra DG cada anio).
create table partners.calendario_dias_habiles (
  fecha date primary key,
  es_habil boolean not null default true,
  descripcion text
);

-- 2.18 secuencias_recibo (INC-08; bloqueo FOR UPDATE en la RPC).
create table partners.secuencias_recibo (
  anio integer primary key,
  ultimo integer not null default 0,
  constraint sec_rec_ultimo_check check (ultimo >= 0)
);

-- 2.19 secuencias_folio (A-FOLIO: PK (tipo, clave); contrato clave=anio, liquidacion clave=periodo).
create table partners.secuencias_folio (
  tipo text not null,
  clave text not null,
  ultimo integer not null default 0,
  primary key (tipo, clave),
  constraint sec_folio_tipo_check check (tipo in ('contrato', 'liquidacion')),
  constraint sec_folio_ultimo_check check (ultimo >= 0)
);

-- 2.20 notificaciones (solo portal; sin proveedor de correo: D-06).
create table partners.notificaciones (
  id uuid primary key default gen_random_uuid(),
  destinatario_user_id uuid references auth.users(id),
  asociado_id uuid references partners.asociados(id),
  tipo text not null,
  titulo text not null,
  cuerpo text not null,
  leida boolean not null default false,
  created_at timestamptz not null default now(),
  constraint not_tipo_check check (tipo in ('captacion', 'inscripcion', 'pago', 'corte', 'comprobante', 'campana', 'aviso'))
);
create index not_dest_idx on partners.notificaciones (destinatario_user_id);
create index not_leida_idx on partners.notificaciones (leida);

-- Triggers updated_at en las tablas que lo llevan.
do $$
declare
  t text;
begin
  for t in select table_name from information_schema.tables
    where table_schema = 'partners'
      and table_name in ('asociados','contratos_asociado','preinscripciones','obligaciones','pagos','comisiones','ajustes_comision','periodos_liquidacion','liquidaciones','recibos','credenciales_recibo','credenciales_asociado','campanas','avisos_cobranza','notificaciones')
  loop
    execute format('drop trigger if exists %I on partners.%I', concat(t, '_upd_trg'), t);
    execute format('create trigger %I before update on partners.%I for each row execute function partners.tocar_updated_at()', concat(t, '_upd_trg'), t);
  end loop;
end $$;

-- RLS activado en las 20 tablas (las politicas van en 02-funciones-rls.sql).
do $$
declare
  t text;
begin
  for t in select table_name from information_schema.tables where table_schema = 'partners' and table_type = 'BASE TABLE'
  loop
    execute format('alter table partners.%I enable row level security', t);
  end loop;
end $$;

do $$
declare
  n integer;
begin
  select count(*) into n from information_schema.tables where table_schema = 'partners' and table_type = 'BASE TABLE';
  if n <> 20 then
    raise exception 'Esquema partners incompleto: % tablas, se esperaban 20.', n;
  end if;
  raise notice 'Esquema partners OK: 20 tablas, RLS activado, triggers updated_at.';
end $$;
