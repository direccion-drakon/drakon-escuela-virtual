create function public.aula_calificaciones_por_alumno(p_alumno uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog
as $calificaciones$
declare alumnos jsonb; modulos jsonb;
begin
 if not aula_priv.es_personal() or not aula_priv.habilitado() then
  raise exception 'Sin acceso a las calificaciones' using errcode='42501';
 end if;
 if p_alumno is not null and not aula_priv.puede(p_alumno,true) then
  raise exception 'Este alumno no está asignado a tu cuenta' using errcode='42501';
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'nombre',nombre_completo,'correo',correo) order by nombre_completo,correo,id),'[]'::jsonb)
 into alumnos from public.perfiles
 where rol='alumno' and autorizado and estado='autorizado' and aula_priv.puede(id,true);
 if p_alumno is not null then
  select jsonb_agg(jsonb_build_object('modulo',m.n,'estado',e.estado,'fecha',e.entregada_en,'teoria',e.teoria-'opciones') order by m.n)
  into modulos from generate_series(1,8) m(n)
  left join lateral (
   select x.estado,x.entregada_en,x.teoria from aula_priv.entregas_final_unidad x
   where x.alumno_id=p_alumno and x.modulo=m.n
   order by x.entregada_en desc,x.id desc limit 1
  ) e on true;
 end if;
 return jsonb_build_object('alumnos',alumnos,'modulos',coalesce(modulos,'[]'::jsonb));
end
$calificaciones$;
revoke all on function public.aula_calificaciones_por_alumno(uuid) from public,anon;
grant execute on function public.aula_calificaciones_por_alumno(uuid) to authenticated;