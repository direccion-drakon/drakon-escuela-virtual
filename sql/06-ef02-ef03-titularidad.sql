-- ============================================================================
-- OT-DT-PARTNERS-05, Frente A - 06-ef02-ef03-titularidad.sql
-- Titularidad de EF-02 (preparar-qr-recibo) y EF-03 (emitir-pdf-recibo).
--
-- CONTRATO QUE ESTA MIGRACION ASEGURA
-- EF-02 y EF-03 determinan la titularidad invocando
-- partners.es_mi_inscripcion y partners.es_dg con el cliente del
-- llamante (anon key + Bearer del usuario), NO con service_role.
-- Ambas funciones leen auth.uid() del JWT del llamante: con
-- service_role auth.uid() es NULL y siempre devuelven falso, con lo
-- que todo llamante, incluido el titular y DG, recibia 403.
-- Para que esa invocacion funcione, el rol authenticated debe poder
-- ejecutar ambas funciones. Postgres concede EXECUTE a PUBLIC por
-- defecto, pero este GRANT explicito lo deja acreditado y protege la
-- integracion si ese defecto cambia. No cambia ninguna firma ni
-- ninguna politica RLS: es solo permiso de ejecucion.
-- El resto de la correccion vive en el codigo de las Edge Functions:
-- EF-03 incluye inscripcion_id en el select del recibo y ambas
-- deniegan (403) ante cualquier error de esas RPC.
--
-- APLICACION
-- Aplicar en el entorno aislado antes de desplegar las Edge
-- Functions corregidas, despues de 02-funciones-rls.sql.
-- Idempotente: puede repetirse sin efecto.
-- ============================================================================

grant execute on function partners.es_mi_inscripcion(uuid) to authenticated;
grant execute on function partners.es_dg() to authenticated;

-- Comprobacion de solo lectura: el rol authenticated puede ejecutarlas.
-- No se invoca aqui con un JWT real: auth.uid() es NULL sin sesion y
-- ambas devuelven falso, que es el comportamiento esperado sin llamante.
-- La prueba de titularidad con sesion real esta en
-- pruebas/ef02-ef03-titularidad.mjs (Frente A, OT-DT-PARTNERS-05).
do $$
begin
  if not has_function_privilege('authenticated', 'partners.es_mi_inscripcion(uuid)', 'execute') then
    raise exception 'sin EXECUTE authenticated sobre es_mi_inscripcion';
  end if;
  if not has_function_privilege('authenticated', 'partners.es_dg()', 'execute') then
    raise exception 'sin EXECUTE authenticated sobre es_dg';
  end if;
  raise notice 'EF-02 EF-03 titularidad: EXECUTE authenticated acreditado sobre es_mi_inscripcion y es_dg.';
end $$;
