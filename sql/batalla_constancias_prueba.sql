alter table aula_priv.batalla_constancias add column prueba boolean not null default false;

update aula_priv.batalla_constancias set prueba = true
where folio = 'BB-2026-B0E4C4BA3ED94EB4BC348A1EA017BFAD';

create function public.batalla_emitir_constancia(p_solicitud uuid, p_prueba boolean)
returns text language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_folio text;
begin
  if not coalesce(partners.es_dg(), false) then
    raise exception 'Solo Dirección General puede emitir constancias' using errcode = '42501';
  end if;
  insert into aula_priv.batalla_constancias (solicitud, prueba)
  values (p_solicitud, p_prueba)
  on conflict (solicitud) do update set solicitud = excluded.solicitud
  returning folio into v_folio;
  return v_folio;
end;
$$;
revoke all on function public.batalla_emitir_constancia(uuid, boolean) from public, anon, authenticated;
grant execute on function public.batalla_emitir_constancia(uuid, boolean) to authenticated;

create or replace function public.batalla_emitir_constancia(p_solicitud uuid)
returns text language sql security invoker set search_path = pg_catalog as $$
  select public.batalla_emitir_constancia(p_solicitud, false);
$$;

create or replace function public.batalla_verificar_constancia(p_folio text)
returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object('folio', folio, 'fecha', (emitida_en at time zone 'America/Mexico_City')::date, 'prueba', prueba)
  from aula_priv.batalla_constancias
  where folio = upper(trim(p_folio))
    and upper(trim(p_folio)) ~ '^BB-2026-[0-9A-F]{32}$';
$$;
