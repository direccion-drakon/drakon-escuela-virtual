alter table aula_priv.batalla_constancias add column lugar smallint check (lugar between 1 and 3);

create function public.batalla_emitir_reconocimiento(p_solicitud uuid, p_prueba boolean, p_nombre text, p_lugar integer)
returns text language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_folio text;
  v_nombre text := btrim(p_nombre);
begin
  if not coalesce(partners.es_dg(), false) then
    raise exception 'Solo Dirección General puede emitir reconocimientos' using errcode = '42501';
  end if;
  if v_nombre is null or char_length(v_nombre) not between 1 and 90 then
    raise exception 'Ingresa el nombre del participante' using errcode = '22023';
  end if;
  if p_lugar is null or p_lugar not between 1 and 3 then
    raise exception 'Selecciona un lugar válido' using errcode = '22023';
  end if;
  insert into aula_priv.batalla_constancias as constancia (solicitud, prueba, nombre_participante, lugar)
  values (p_solicitud, p_prueba, v_nombre, p_lugar)
  on conflict (solicitud) do update set solicitud = excluded.solicitud
  where constancia.nombre_participante = excluded.nombre_participante
    and constancia.prueba = excluded.prueba
    and constancia.lugar = excluded.lugar
  returning folio into v_folio;
  if v_folio is null then
    raise exception 'La solicitud ya se registró con otros datos' using errcode = '22023';
  end if;
  return v_folio;
end;
$$;
revoke all on function public.batalla_emitir_reconocimiento(uuid, boolean, text, integer) from public, anon, authenticated;
grant execute on function public.batalla_emitir_reconocimiento(uuid, boolean, text, integer) to authenticated;

create or replace function public.batalla_verificar_constancia(p_folio text)
returns jsonb language sql stable security definer set search_path = pg_catalog as $$
  select jsonb_build_object(
    'folio', folio, 'fecha', (emitida_en at time zone 'America/Mexico_City')::date,
    'prueba', prueba, 'nombre', nombre_participante, 'lugar', lugar
  )
  from aula_priv.batalla_constancias
  where folio = upper(trim(p_folio))
    and upper(trim(p_folio)) ~ '^BB-2026-[0-9A-F]{32}$';
$$;
