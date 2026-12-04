-- ============================================================================
-- OT-DT-PARTNERS-03, Frente B — 02b-proteger-estado.sql
-- Endurecimiento encontrado por PSEG-10 en la primera ejecucion de
-- pruebas: la politica RLS de UPDATE de asociados usa WITH CHECK con
-- es_asociado_activo(id), pero esa funcion lee la tabla y ve la fila
-- ANTERIOR (la actualizacion aun no se aplico), asi que un asociado
-- activo podia cambiar su propio estado por UPDATE directo. La RLS
-- sola no puede comparar OLD con NEW; la proteccion se hace con
-- triggers BEFORE UPDATE (mismo patron que el trigger
-- perfiles_proteger_rol_estado de produccion).
-- La funcion del trigger es SECURITY INVOKER (por defecto): current_user
-- es quien ejecuta la sentencia. Dentro de las RPC SECURITY DEFINER de
-- DG, current_user es postgres (dueno de la funcion) y el cambio se
-- permite; un DG directo se permite por es_dg().
-- Reglas:
--   asociados: solo DG cambia estado, codigo_publico, user_id, correo,
--     tipo, sede_referencia y telefono de publicidad (y su validacion).
--     El asociado solo cambia telefono, domicilio y datos_liquidacion.
--   notificaciones: solo DG cambia todo salvo DELETE; el asociado solo
--     cambia leida (marcar como leida).
-- ============================================================================

create or replace function partners.proteger_asociado()
returns trigger
language plpgsql
set search_path to 'partners', 'public'
as $func$
begin
  if partners.es_dg() or current_user in ('postgres', 'service_role') then
    return new;
  end if;
  if new.estado is distinct from old.estado
     or new.codigo_publico is distinct from old.codigo_publico
     or new.user_id is distinct from old.user_id
     or new.correo is distinct from old.correo
     or new.tipo is distinct from old.tipo
     or new.sede_referencia is distinct from old.sede_referencia
     or new.telefono_publicidad is distinct from old.telefono_publicidad
     or new.telefono_publicidad_validado is distinct from old.telefono_publicidad_validado
     or new.telefono_publicidad_validado_en is distinct from old.telefono_publicidad_validado_en then
    raise exception 'cambio_no_permitido_asociado: solo DG cambia estado, codigo, acceso, correo, tipo, sede y telefono de publicidad';
  end if;
  return new;
end;
$func$;

drop trigger if exists asociados_proteger_trg on partners.asociados;
create trigger asociados_proteger_trg before update on partners.asociados
  for each row execute function partners.proteger_asociado();

create or replace function partners.proteger_notificacion()
returns trigger
language plpgsql
set search_path to 'partners', 'public'
as $func$
begin
  if partners.es_dg() or current_user in ('postgres', 'service_role') then
    return new;
  end if;
  if new.destinatario_user_id is distinct from old.destinatario_user_id
     or new.asociado_id is distinct from old.asociado_id
     or new.tipo is distinct from old.tipo
     or new.titulo is distinct from old.titulo
     or new.cuerpo is distinct from old.cuerpo then
    raise exception 'cambio_no_permitido_notificacion: el asociado solo marca leida';
  end if;
  return new;
end;
$func$;

drop trigger if exists notificaciones_proteger_trg on partners.notificaciones;
create trigger notificaciones_proteger_trg before update on partners.notificaciones
  for each row execute function partners.proteger_notificacion();

do $$
begin
  raise notice 'Proteccion de estado OK: triggers en asociados y notificaciones.';
end $$;
