-- ============================================================================
-- OT-DT-PARTNERS-03, Frente B — 00b-esquema-real-adaptacion.sql
-- Adapta la capa base (00-base-supabase-stubs.sql) al esquema REAL de
-- perfiles/inscripciones verificado en el entorno aislado (PR-01).
-- Fuente de verdad leida por el implementador, solo lectura:
--   base drakon17 (replica aislada del esquema de produccion) y
--   base ev01_replica (21 perfiles, mismos valores de rol/estado).
-- Entorno: base partners_aislado, PostgreSQL 17.12 local 127.0.0.1:5433.
-- No toca produccion ni ningun proyecto Supabase real.
-- ============================================================================
-- PR-01 VERIFICADO (drakon17, 2026-12-04):
--   perfiles: id uuid PK FK auth.users(id); nombre_completo, correo,
--     telefono, rol text, autorizado boolean; created_at timestamptz;
--     estado text NOT NULL default 'pendiente' CHECK (pendiente,
--     autorizado, rechazado, suspendido); estado_actualizado_en,
--     estado_actualizado_por FK auth.users(id), autorizado_original,
--     migrado_en. Valores reales de rol: 'administrador' y 'alumno'.
--   inscripciones: id uuid PK default gen_random_uuid(); perfil_id FK
--     perfiles(id); nombre_completo NOT NULL; correo NOT NULL con
--     check de formato; telefono; constancia_ruta; estado NOT NULL
--     default 'pre-registro' CHECK (pre-registro, inscrito, validado,
--     rechazado); validado_por FK auth.users(id); validado_en;
--     creado_en NOT NULL default now(); persona_id FK personas(id);
--     actualizado_en NOT NULL default now(); UNIQUE parcial
--     (perfil_id, persona_id) WHERE estado IN ('inscrito','validado').
--   roles_contenido: (perfil_id, rol) PK, rol CHECK (autor, revisor,
--     publicador). NO es fuente de rol DG: la fuente DG es
--     es_administrador() = perfiles.rol = 'administrador' AND
--     autorizado IS TRUE (definicion real leida de drakon17).
-- ADAPTACIONES RESPECTO AL DISENO (diseno-capa-servidor.txt):
--   A-DG: el diseno pide es_dg() con rol 'direccion_general' y estado
--     'activo'. Ese rol y ese estado NO existen en el esquema real.
--     es_dg() se implementa como es_administrador(): rol =
--     'administrador' AND autorizado IS TRUE. Sin esta adaptacion las
--     RPC de DG no podrian ejecutarse nunca contra el esquema real.
--   A-INS: el diseno dice "estado activo" para inscripciones. El
--     estado real equivalente es 'inscrito' o 'validado' (la unica
--     parcial del esquema). aceptar_preinscripcion rechaza si ya
--     existe una inscripcion del perfil en 'inscrito' o 'validado'.
--   A-TRIG: NO se copian los triggers de produccion
--     (perfiles_proteger_rol_estado, inscripciones_normalizar,
--     inscripciones_titular_inmutable, inscripciones_actualizado_trg):
--     el trigger de proteccion de rol compara current_user <>
--     'postgres' y bloquearia la siembra de fixtures de prueba; la
--     proteccion de rol la asumen las RPC (solo DG cambia estados).
--     Se documenta como hueco declarado del entorno aislado.
--   A-PER: personas se crea minima (id, nombre_completo, created_at):
--     solo su id es referenciado por inscripciones.persona_id; el
--     resto de columnas del esquema real no se leyo en este entorno
--     y no lo necesita la capa partners.
-- ============================================================================

-- Perfiles: completar la forma minima del stub hasta la forma real.
alter table public.perfiles
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists estado text not null default 'pendiente',
  add column if not exists estado_actualizado_en timestamptz,
  add column if not exists estado_actualizado_por uuid references auth.users(id),
  add column if not exists autorizado_original boolean,
  add column if not exists migrado_en timestamptz;
alter table public.perfiles
  add constraint perfiles_estado_check
  check (estado = any (array['pendiente'::text, 'autorizado'::text, 'rechazado'::text, 'suspendido'::text]));
create index if not exists perfiles_estado_idx on public.perfiles (estado);
create index if not exists perfiles_busqueda_correo_idx on public.perfiles (lower(correo));

-- Personas: minima, solo para sostener inscripciones.persona_id.
create table if not exists public.personas (
  id uuid primary key default gen_random_uuid(),
  nombre_completo text not null,
  created_at timestamptz not null default now()
);

-- Inscripciones: forma real completa (drakon17).
create table if not exists public.inscripciones (
  id uuid primary key default gen_random_uuid(),
  perfil_id uuid references public.perfiles(id),
  nombre_completo text not null,
  correo text not null,
  telefono text,
  constancia_ruta text,
  estado text not null default 'pre-registro',
  validado_por uuid references auth.users(id),
  validado_en timestamptz,
  creado_en timestamptz not null default now(),
  persona_id uuid references public.personas(id),
  actualizado_en timestamptz not null default now(),
  constraint inscripciones_estado_check
    check (estado = any (array['pre-registro'::text, 'inscrito'::text, 'validado'::text, 'rechazado'::text])),
  constraint inscripciones_correo_check
    check (correo ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'::text),
  constraint inscripciones_nombre_completo_check
    check (char_length(btrim(nombre_completo)) >= 3),
  constraint inscripciones_inscrito_requiere_persona
    check (estado <> 'inscrito'::text or persona_id is not null),
  constraint inscripciones_validado_requiere_persona
    check (estado <> 'validado'::text or persona_id is not null)
);
create unique index if not exists inscripciones_activa_unica
  on public.inscripciones (perfil_id, persona_id)
  where estado = any (array['inscrito'::text, 'validado'::text]);

-- es_administrador(): definicion REAL leida de drakon17 (copia literal).
create or replace function public.es_administrador()
returns boolean
language sql
stable security definer
set search_path to 'public'
as $function$
  select exists (
    select 1
      from public.perfiles
     where id = auth.uid()
       and rol = 'administrador'
       and autorizado is true
  );
$function$;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'perfiles' and column_name = 'estado')
     or not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'inscripciones')
     or not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'personas') then
    raise exception 'Adaptacion 00b incompleta.';
  end if;
  raise notice 'Adaptacion 00b OK: perfiles/inscripciones con forma real, es_administrador() copiado de drakon17.';
end $$;
