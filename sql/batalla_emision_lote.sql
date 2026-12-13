create function public.batalla_emitir_lote(p_participantes jsonb)
returns jsonb language plpgsql security invoker set search_path = pg_catalog as $$
declare
  fila jsonb;
  folios jsonb := '[]'::jsonb;
begin
  if not public.batalla_puede_emitir() then
    raise exception 'Solo Dirección General puede emitir constancias' using errcode = '42501';
  end if;
  if jsonb_typeof(p_participantes) is distinct from 'array' then
    raise exception 'Lista no válida' using errcode = '22023';
  end if;
  if jsonb_array_length(p_participantes) not between 1 and 100 then
    raise exception 'Se admiten de 1 a 100 constancias por lote' using errcode = '22023';
  end if;

  for fila in select value from jsonb_array_elements(p_participantes)
  loop
    if fila - array['solicitud', 'nombre'] <> '{}'::jsonb then
      raise exception 'Datos adicionales en el lote' using errcode = '22023';
    end if;
    folios := folios || to_jsonb(public.batalla_emitir_constancia(
      (fila->>'solicitud')::uuid, false, fila->>'nombre'
    ));
  end loop;
  return folios;
end;
$$;
revoke all on function public.batalla_emitir_lote(jsonb) from public, anon, authenticated;
grant execute on function public.batalla_emitir_lote(jsonb) to authenticated;
