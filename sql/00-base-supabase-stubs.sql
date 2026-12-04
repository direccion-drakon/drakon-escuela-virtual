-- ============================================================================
-- EV-REACT-07-LU, ítem 2 — 00-base-supabase-stubs.sql
-- Capa de adaptación: objetos que Supabase crea por defecto en su Postgres
-- gestionado y que NO existen en PostgreSQL 17.12 vainilla.
-- Entorno AISLADO, datos sintéticos. No tocar producción.
-- Se aplica ANTES de supabase-respaldo-pre-migracion.sql y de
-- supabase-admin-tarea01.sql, y antes de las migraciones 01.11 → 01.14.
-- Orden completo de aplicación (ver setup-pg17.sh):
--   00-base-supabase-stubs.sql  (este archivo)
--   supabase-respaldo-pre-migracion.sql (copia de desarrollo, solo lectura)
--   supabase-admin-tarea01.sql  (copia de desarrollo, solo lectura)
--   supabase-contenidos-curp-01-11.sql
--   supabase-correcciones-01-12.sql
--   supabase-correcciones-01-13.sql
--   supabase-correcciones-01-14.sql
--   seed-sintetico.sql
-- ============================================================================
--
-- ADAPTACIONES DOCUMENTADAS (cada una con su código A-n):
--
-- A-1. Roles web de Supabase. En el Postgres gestionado existen los roles
--      anon, authenticated y service_role. En vainilla no existen: se crean
--      como roles NOLOGIN. Las migraciones hacen GRANT/REVOKE sobre ellos.
--
-- A-2. Esquema auth y tabla auth.users (mínima). Supabase la crea con
--      GoTrue (decenas de columnas: email, encrypted_password,
--      email_confirmed_at, raw_user_meta_data, etc.). Aquí se crea solo
--      con las columnas que usan las migraciones 01.11–01.14 y la TAREA
--      01.1: id (PK), email, created_at. Las FK de perfiles.id,
--      perfiles.estado_actualizado_por, contenidos.autor_id/revisor_id,
--      revisiones.revisor_id, inscripciones.validado_por y
--      cambios_estado.admin_id apuntan a auth.users(id).
--      HUECO DECLARADO: no es la tabla real de GoTrue. Los flujos de
--      registro/inicio de sesión no se pueden probar contra este stub;
--      para probarlos se usa una base separada con el binario GoTrue del
--      stack (ver INFORME-ITEM-2.txt, sección Auth).
--
-- A-3. Función auth.uid(). En Supabase lee el JWT de la sesión
--      (request.jwt.claims). Aquí lee la variable de sesión app.uid, que
--      las pruebas fijan con SET LOCAL app.uid = '<uuid>'. Sin app.uid
--      devuelve NULL (mismo efecto que una sesión sin usuario).
--      Las funciones SECURITY DEFINER (es_administrador, estado_actual)
--      siguen leyendo la variable de sesión del llamador, como en
--      Supabase, porque las GUC de sesión no cambian con SECURITY DEFINER.
--
-- A-4. Esquema storage y tablas buckets/objects (mínimas). Supabase las
--      crea con el servicio Storage. Aquí se crean solo con las columnas
--      que usan las migraciones: buckets(id, name, public,
--      file_size_limit, allowed_mime_types); objects(id, bucket_id, name,
--      owner, created_at, updated_at, metadata jsonb). La migración 01.11
--      inserta los buckets contenidos y constancias; la 01.13 actualiza
--      sus límites. Las vistas de 01.12 leen objects.created_at y
--      objects.metadata->>'size'.
--      HUECO DECLARADO: no hay servidor de Storage. No hay subida,
--      descarga ni URL firmada; los archivos son solo filas. Las
--      políticas sobre storage.objects se prueban a nivel SQL (qué fila
--      ve cada rol), no a nivel HTTP.
--
-- A-5. Función storage.foldername(text). En Supabase forma parte del
--      esquema storage y devuelve los segmentos de la ruta. Aquí se
--      implementa como string_to_array(p_ruta, '/'). Las políticas de
--      constancias usan (storage.foldername(name))[1] = auth.uid()::text.
--
-- A-6. RLS en storage.objects. En Supabase viene habilitado. Aquí hay
--      que habilitarlo explícitamente para que las políticas de las
--      migraciones tengan efecto. En storage.buckets NO se habilita RLS
--      (ninguna migración crea políticas sobre buckets; los INSERT/UPDATE
--      de las migraciones corren como superusuario y no deben bloquearse).
--
-- A-7. Tabla public.perfiles previa a TAREA 01. Supabase ya la tenía
--      (creada por la aplicación/crear-alumno) con id, nombre_completo,
--      correo, telefono, rol, autorizado. Aquí se crea con esa forma
--      mínima; la migración TAREA 01.1 añade created_at, estado,
--      estado_actualizado_en/por, autorizado_original y migrado_en.
--
-- A-8. Extensión pg_trgm. La crea la propia migración TAREA 01.1
--      (create extension if not exists pg_trgm). Requiere el módulo
--      contrib compilado e instalado (make -C contrib/pg_trgm install).
--      No se necesita ninguna otra extensión: gen_random_uuid() es
--      parte del núcleo desde PostgreSQL 13.
--
-- A-9. Superusuario 'postgres'. Las migraciones asumen que el dueño de
--      la base y de las funciones SECURITY DEFINER se llama 'postgres'
--      (el trigger perfiles_proteger_rol_estado compara
--      current_user <> 'postgres'). La instancia se crea con
--      initdb -U postgres. El usuario de sistema que ejecuta el servidor
--      es 'pg17' (distinto del superusuario de la base).
--
-- A-10. USAGE en los esquemas auth y storage para los roles web. En el
--      Postgres gestionado de Supabase, anon/authenticated/service_role
--      tienen USAGE en ambos esquemas; en vainilla no, y sin él toda
--      lectura/escritura en storage.objects falla con "permission denied
--      for schema storage" antes de que RLS se evalúe (detectado en las
--      pruebas 03 de este ítem). No se concede nada sobre auth.users.
--
-- ============================================================================

-- A-1. Roles web de Supabase (NOLOGIN; solo existen para GRANT/REVOKE
-- y para SET ROLE en las pruebas).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin;
  end if;
end $$;

-- A-2. Esquema auth y tabla auth.users mínima.
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key,
  email text,
  created_at timestamptz not null default now()
);
comment on table auth.users is 'STUB mínimo para PostgreSQL vainilla (A-2). No es la tabla real de GoTrue: solo id, email y created_at.';

-- A-3. auth.uid() basada en la variable de sesión app.uid, con
-- alternativas del mecanismo real de Supabase (PostgREST fija, por
-- petición, request.jwt.claim.sub, request.jwt.claim.role y
-- request.jwt.claims con el JWT; el auth.uid() real de GoTrue lee
-- request.jwt.claim.sub). Prioridad: app.uid (comodidad de las
-- pruebas SQL), luego request.jwt.claim.sub, luego el 'sub' de
-- request.jwt.claims. Así un JWT real emitido por GoTrue funciona
-- también aquí, sin PostgREST, fijando las variables de sesión.
create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select case
    when current_setting('app.uid', true) is not null
      and current_setting('app.uid', true) <> '' then current_setting('app.uid', true)::uuid
    when current_setting('request.jwt.claim.sub', true) is not null
      and current_setting('request.jwt.claim.sub', true) <> '' then current_setting('request.jwt.claim.sub', true)::uuid
    when current_setting('request.jwt.claims', true) is not null
      and current_setting('request.jwt.claims', true) <> '' then (current_setting('request.jwt.claims', true)::json ->> 'sub')::uuid
    else null
  end;
$$;
comment on function auth.uid() is 'STUB para PostgreSQL vainilla (A-3). Lee app.uid, request.jwt.claim.sub o el sub de request.jwt.claims (mecanismo real de Supabase/GoTrue).';

-- A-4. Esquema storage y tablas mínimas.
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null references storage.buckets(id),
  name text not null,
  owner uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  metadata jsonb
);
comment on table storage.objects is 'STUB mínimo para PostgreSQL vainilla (A-4). Sin servidor de Storage: las filas no tienen bytes detrás.';

-- A-5. storage.foldername(text): segmentos de la ruta.
create or replace function storage.foldername(p_ruta text)
returns text[]
language sql
immutable
as $$
  select string_to_array(p_ruta, '/');
$$;

-- A-6. RLS en storage.objects (en Supabase ya viene habilitado).
alter table storage.objects enable row level security;

-- A-10. USAGE en los esquemas auth y storage para los roles web. En el
-- Postgres gestionado de Supabase, anon/authenticated/service_role
-- tienen USAGE en auth y storage; en vainilla no. Sin este GRANT, toda
-- lectura/escritura en storage.objects falla con "permission denied for
-- schema storage" antes de que RLS siquiera se evalúe (detectado en las
-- pruebas 03 de este ítem). No se concede nada sobre auth.users (la
-- aplicación no la lee directamente; los RPC la evitan).
grant usage on schema auth to anon, authenticated, service_role;
grant usage on schema storage to anon, authenticated, service_role;
-- Privilegios de tabla sobre storage (en Supabase los pone la
-- plataforma, no las migraciones): los roles web necesitan el permiso
-- de tabla para que RLS siquiera se evalúe; sin él, SELECT/DELETE en
-- storage.objects fallan con "permission denied for table objects".
grant select, insert, update, delete on storage.objects to anon, authenticated, service_role;
grant select on storage.buckets to anon, authenticated;
grant all on storage.buckets to service_role;

-- A-7. Tabla public.perfiles previa a TAREA 01 (forma mínima asumida
-- por supabase-admin-tarea01.sql, sección 0e).
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id),
  nombre_completo text,
  correo text,
  telefono text,
  rol text,
  autorizado boolean
);

-- Verificación de la capa base (aborta si algo falta).
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon')
     or not exists (select 1 from pg_roles where rolname = 'authenticated')
     or not exists (select 1 from pg_roles where rolname = 'service_role')
     or not exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users')
     or not exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets')
     or not exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects')
     or not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'perfiles') then
    raise exception 'Capa base incompleta (A-1..A-7). Revisar 00-base-supabase-stubs.sql.';
  end if;
  raise notice 'Capa base OK: roles anon/authenticated/service_role, auth.users, auth.uid(), storage.buckets/objects, storage.foldername(), public.perfiles.';
end $$;
