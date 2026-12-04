-- ============================================================================
-- OT-DT-PARTNERS-03, Frente B — 99-reversion.sql
-- Reversión de la capa de servidor DRAKON PARTNERS en el entorno
-- AISLADO. Revierte únicamente lo instalado por las migraciones
-- 01, 02, 02b y 03 (esquema partners completo: 20 tablas, funciones,
-- RPC, políticas RLS, triggers y secuencias).
-- NO revierte la capa base (00-base-supabase-stubs.sql ni
-- 00b-esquema-real-adaptacion.sql): perfiles, inscripciones, personas,
-- auth.users y el calendario sembrado son base del entorno, no parte
-- del candidato. Si la reversión es total del entorno, se borra la
-- base partners_aislado entera (DROP DATABASE, ver REVERSION.txt).
-- En un proyecto Supabase real NO se debe borrar pgcrypto si otros
-- objetos lo usan: la línea de DROP EXTENSION va comentada por eso.
-- Ejecutar como superusuario postgres en el entorno aislado.
-- ============================================================================
drop schema if exists partners cascade;
-- drop extension if exists pgcrypto;
do $$
begin
  if exists (select 1 from information_schema.schemata where schema_name = 'partners') then
    raise exception 'Reversión incompleta: el esquema partners sigue existiendo.';
  end if;
  raise notice 'Reversión OK: esquema partners eliminado.';
end $$;
