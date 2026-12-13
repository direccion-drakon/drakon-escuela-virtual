create table aula_priv.batalla_constancias (
  solicitud uuid primary key,
  folio text not null unique default ('BB-2026-' || upper(replace(gen_random_uuid()::text, '-', ''))),
  emitida_en timestamptz not null default now()
);
alter table aula_priv.batalla_constancias enable row level security;
revoke all on aula_priv.batalla_constancias from public, anon, authenticated;

create function public.batalla_puede_emitir()
returns boolean language sql stable security invoker set search_path = pg_catalog as $$
  select coalesce(partners.es_dg(), false);
$$;
revoke all on function public.batalla_puede_emitir() from public, anon, authenticated;
grant execute on function public.batalla_puede_emitir() to authenticated;

create function public.batalla_emitir_constancia(p_solicitud uuid)
returns text language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_folio text;
begin
  if not coalesce(partners.es_dg(), false) then
    raise exception 'Solo Dirección General puede emitir constancias' using errcode = '42501';
  end if;
  insert into aula_priv.batalla_constancias (solicitud)
  values (p_solicitud)
  on conflict (solicitud) do update set solicitud = excluded.solicitud
  returning folio into v_folio;
  return v_folio;
end;
$$;
revoke all on function public.batalla_emitir_constancia(uuid) from public, anon, authenticated;
grant execute on function public.batalla_emitir_constancia(uuid) to authenticated;

create function public.batalla_verificar_constancia(p_folio text)
returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object('folio', folio, 'fecha', (emitida_en at time zone 'America/Mexico_City')::date)
  from aula_priv.batalla_constancias
  where folio = upper(trim(p_folio))
    and upper(trim(p_folio)) ~ '^BB-2026-[0-9A-F]{32}$';
$$;
revoke all on function public.batalla_verificar_constancia(text) from public, anon, authenticated;
grant execute on function public.batalla_verificar_constancia(text) to anon, authenticated;
