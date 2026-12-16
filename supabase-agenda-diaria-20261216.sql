-- Agenda de clases del día; no modifica la programación ni las evaluaciones.
-- El cálculo y el alcance se resuelven en el servidor, no en el navegador.
create or replace function ficha_priv.agenda_diaria()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  u uuid := auth.uid();
  hoy date := (now() at time zone 'America/Mexico_City')::date;
  desde timestamptz := hoy::timestamp at time zone 'America/Mexico_City';
  hasta timestamptz := (hoy + 1)::timestamp at time zone 'America/Mexico_City';
  perfil text;
  sede_asociado text;
  clases jsonb;
begin
  if u is null then raise insufficient_privilege; end if;
  if coalesce(partners.es_dg(), false) then
    perfil := 'direccion_general';
  else
    select a.sede_referencia into sede_asociado
    from partners.asociados a where a.user_id = u and a.estado = 'activo';
    if found then
      perfil := 'asociado';
    else
      select p.rol into perfil from public.perfiles p
      where p.id = u and p.autorizado is true and p.estado = 'autorizado';
    end if;
  end if;
  if perfil is null or perfil not in ('direccion_general','administrador','alumno','instructor','asociado') then
    raise insufficient_privilege;
  end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'sede', h.sede,
    'grupo', g.nombre,
    'inicio', h.inicio,
    'fin', h.fin,
    'estado', case when h.estado = 'Cancelada' then 'Cancelada'
                  when h.fin <= now() then 'Horario concluido'
                  when h.inicio <= now() then 'En horario'
                  else 'Programada' end,
    'instructor', case when perfil <> 'asociado' then d.nombre_completo end
  )) order by h.inicio, h.sede, g.nombre), '[]'::jsonb)
  into clases
  from ficha_priv.op_turno h
  join public.aula_grupos g on g.id = h.grupo
  join public.perfiles d on d.id = h.docente
  where h.inicio >= desde and h.inicio < hasta
    and (
      perfil in ('direccion_general','administrador')
      or (perfil = 'instructor' and h.docente = u)
      or (perfil = 'alumno' and exists (
        select 1 from public.aula_grupo_miembros m
        where m.grupo_id = h.grupo and m.alumno_id = u and m.activo is true
      ))
      or (perfil = 'asociado' and sede_asociado is not null
        and translate(lower(btrim(h.sede)), 'áéíóúü', 'aeiouu') =
            translate(lower(btrim(sede_asociado)), 'áéíóúü', 'aeiouu'))
    );
  return jsonb_build_object('fecha',hoy,'perfil',perfil,'sede',sede_asociado,'clases',clases);
end
$$;

revoke all on function ficha_priv.agenda_diaria() from public, anon, authenticated;
grant execute on function ficha_priv.agenda_diaria() to authenticated;

create or replace function public.drakon_agenda_diaria()
returns jsonb
language sql stable security invoker
set search_path = ''
as $$ select ficha_priv.agenda_diaria() $$;

revoke all on function public.drakon_agenda_diaria() from public, anon, authenticated;
grant execute on function public.drakon_agenda_diaria() to authenticated;
notify pgrst, 'reload schema';
