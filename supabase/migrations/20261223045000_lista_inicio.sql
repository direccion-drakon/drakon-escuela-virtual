-- La agenda expone nombre, sede y hora. Rechazar coincidencias ambiguas.
create function aula_priv.lista_inicio(p_inicio timestamptz,p_sede text,p_grupo text,p_sesion smallint,p_marcas jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  hoy date := (now() at time zone 'America/Mexico_City')::date;
  grupo_id_actual uuid;
  fila record;
  marca text;
  ficha jsonb;
  datos jsonb;
  total integer := 0;
  lista jsonb := '[]';
begin
  if not exists(select 1 from public.perfiles where id=auth.uid() and rol='instructor'
      and autorizado and estado='autorizado') then raise insufficient_privilege; end if;
  if (p_inicio at time zone 'America/Mexico_City')::date is distinct from hoy
    or p_sesion is null or p_sesion not between 1 and 64
    or jsonb_typeof(p_marcas) is distinct from 'object' then raise invalid_parameter_value; end if;
  select g.id into strict grupo_id_actual
    from ficha_priv.op_turno t join public.aula_grupos g on g.id=t.grupo
    where t.docente=auth.uid() and t.inicio=p_inicio and t.sede=p_sede
      and g.nombre=p_grupo and t.estado<>'Cancelada' for share of t,g;
  for fila in select p.id,p.nombre_completo from public.aula_grupo_miembros m
      join public.perfiles p on p.id=m.alumno_id
      where m.grupo_id=grupo_id_actual and m.activo and p.rol='alumno'
      and p.autorizado and p.estado='autorizado' and aula_priv.puede(p.id,true)
      order by p.id for share of m
  loop
    ficha:=aula_priv.diario_ficha(fila.id,p_sesion,hoy);
    datos:=ficha#>'{ultimo,datos}';
    if p_marcas ? fila.id::text then
      marca:=p_marcas->>fila.id::text;
      if marca is null or marca not in ('Presente','Retardo','Falta','Justificada') then
        raise invalid_parameter_value;
      end if;
      -- Nunca reemplazar una captura del taller. El diario comprueba también la versión bajo bloqueo.
      if datos is not null then raise exception 'Asistencia registrada previamente' using errcode='23514'; end if;
      datos:=jsonb_build_object('tipo','Actividad habitual','asistencia',marca,'servicios',
        (select coalesce(jsonb_agg(jsonb_build_object('estado','pendiente','referencia','','evidencia','')),'[]')
          from generate_series(1,coalesce((ficha#>>'{instrumento,serviceCount}')::integer,0))));
      perform aula_priv.guardar_diario(gen_random_uuid(),fila.id,p_sesion,hoy,null,datos);
      total:=total+1;
    end if;
    lista:=lista||jsonb_build_array(jsonb_build_object('id',fila.id,'nombre',fila.nombre_completo,
      'disponible',ficha->'disponible','asistencia',datos->>'asistencia'));
  end loop;
  if total<>(select count(*) from jsonb_object_keys(p_marcas)) then raise insufficient_privilege; end if;
  return lista;
end $$;
revoke all on function aula_priv.lista_inicio(timestamptz,text,text,smallint,jsonb) from public,anon;
grant execute on function aula_priv.lista_inicio(timestamptz,text,text,smallint,jsonb) to authenticated;
create function public.aula_lista_inicio(p_inicio timestamptz,p_sede text,p_grupo text,p_sesion smallint,p_marcas jsonb)
returns jsonb language sql security invoker set search_path=pg_catalog as $$
  select aula_priv.lista_inicio(p_inicio,p_sede,p_grupo,p_sesion,p_marcas)
$$;
revoke all on function public.aula_lista_inicio(timestamptz,text,text,smallint,jsonb) from public,anon;
grant execute on function public.aula_lista_inicio(timestamptz,text,text,smallint,jsonb) to authenticated;
