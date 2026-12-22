create function aula_priv.pendientes_lectura_modulo(p_modulo integer) returns jsonb language sql stable security invoker set search_path='pg_catalog' as $fn$
 select coalesce(jsonb_agg(jsonb_build_object('sesion',s,'prueba',prueba,'revision',revision) order by s) filter(where prueba or revision),'[]'::jsonb)
 from (
 select s,not exists(select 1 from public.aula_lectura_intentos t where t.alumno_id=auth.uid() and t.sesion=s and t.version=l.pregunta->>'version') prueba,
 not exists(select 1 from public.aula_lecturas r where r.alumno_id=auth.uid() and r.sesion=s and r.version_contenido=btrim(l.version)) revision
 from generate_series(8*p_modulo-7,8*p_modulo) g(s)
 left join aula_priv.lecciones l on l.modulo=p_modulo and l.sesion=s and l.estado='publicado'
 ) req;
$fn$;
revoke all on function aula_priv.pendientes_lectura_modulo(integer) from public,anon,authenticated;;
CREATE OR REPLACE FUNCTION public.aula_final_unidad_panel()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare c jsonb; uid uuid:=auth.uid();
begin
 c:=aula_priv.contexto();
 if not (c->>'habilitado')::boolean then raise exception 'El aula está en preparación'; end if;
 if aula_priv.es_personal() then
  return jsonb_build_object('personal',true,'entregas',coalesce((
   select jsonb_agg(to_jsonb(q) order by q.entregada_en)
   from (
    select e.id,e.alumno_id,e.modulo,e.preguntas,e.respuestas,e.entregada_en,
      coalesce(nullif(p.nombre_completo,''),'Alumno') nombre
    from aula_priv.entregas_final_unidad e join public.perfiles p on p.id=e.alumno_id
    where e.estado='pendiente' and aula_priv.puede(e.alumno_id,true)
    order by e.entregada_en,e.id limit 100
   ) q
  ),'[]'::jsonb));
 end if;
 if c->>'rol'<>'alumno' or not aula_priv.puede(uid,false) then raise exception 'Cuenta sin acceso'; end if;
 return jsonb_build_object('personal',false,'unidades',(
   select jsonb_agg(jsonb_build_object('modulo',b.modulo,
    'disponible',(m.estado->>'disponible')::boolean,
    'aprobado',(m.estado->>'aprobado')::boolean,
    'pendientes_lectura',req.faltan,
    'preguntas',case when (m.estado->>'disponible')::boolean and req.faltan='[]'::jsonb then b.preguntas end,
    'entrega',case when e.id is not null then jsonb_build_object('estado',e.estado,'observacion',e.observacion,'entregada_en',e.entregada_en) end)
    order by b.modulo)
   from aula_priv.banco_final_unidad b
   cross join lateral (select aula_priv.estado_base(uid)->'modulos'->(b.modulo-1) estado) m
   cross join lateral (select case when (m.estado->>'disponible')::boolean then aula_priv.pendientes_lectura_modulo(b.modulo) end faltan offset 0) req
   left join lateral (
    select id,estado,observacion,entregada_en from aula_priv.entregas_final_unidad
    where alumno_id=uid and modulo=b.modulo order by entregada_en desc,id desc limit 1
   ) e on true
 ));
end
$function$
;
CREATE OR REPLACE FUNCTION public.aula_teoria_unidad_preguntas(p_modulo smallint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare c jsonb:=aula_priv.contexto(); uid uuid:=auth.uid();
begin
 if c->>'rol'<>'alumno' or not aula_priv.puede(uid,false) or not aula_priv.habilitado()
 or p_modulo is null or p_modulo not between 1 and 8
 or not coalesce((aula_priv.estado_base(uid)->'modulos'->(p_modulo-1)->>'disponible')::boolean,false)
 then raise exception 'La evaluación de esta unidad no está disponible'; end if;
 if aula_priv.pendientes_lectura_modulo(p_modulo)<>'[]'::jsonb then raise exception 'Responde la prueba de lectura y marca como revisadas las ocho sesiones del módulo.' using errcode='23514';end if;
 return (select jsonb_agg(jsonb_build_object('sesion',sesion,'question',pregunta->'question','options',pregunta->'options') order by sesion)
 from aula_priv.banco_teoria_unidad where modulo=p_modulo);
end
$function$
;
CREATE OR REPLACE FUNCTION public.aula_final_unidad_entregar(p_id uuid, p_modulo smallint, p_respuestas jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare uid uuid:=auth.uid(); c jsonb; estado_modulo jsonb; prev aula_priv.entregas_final_unidad;
 preguntas_unidad jsonb; respuestas_limpias jsonb;
begin
 c:=aula_priv.contexto();
 if c->>'rol'<>'alumno' or not aula_priv.puede(uid,false) then raise exception 'Solo el alumno puede entregar su evaluación'; end if;
 if not (c->>'habilitado')::boolean then raise exception 'El aula está en preparación'; end if;
 if p_id is null or p_modulo is null or p_modulo not between 1 and 8 then raise exception 'Selecciona una unidad válida'; end if;
 if p_respuestas is null or jsonb_typeof(p_respuestas)<>'array' then raise exception 'Completa las tres respuestas'; end if;
 if jsonb_array_length(p_respuestas)<>3 or exists (
  select 1 from jsonb_array_elements(p_respuestas) r
  where jsonb_typeof(r)<>'string' or length(btrim(r#>>'{}')) not between 3 and 2000
 ) then raise exception 'Cada respuesta debe tener entre 3 y 2000 caracteres'; end if;
 select jsonb_agg(btrim(r#>>'{}') order by pos) into respuestas_limpias
 from jsonb_array_elements(p_respuestas) with ordinality as vals(r,pos);
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select * into prev from aula_priv.entregas_final_unidad where id=p_id;
 if found then
  if prev.alumno_id=uid and prev.modulo=p_modulo and prev.respuestas=respuestas_limpias then
   return jsonb_build_object('id',prev.id,'estado',prev.estado);
  end if;
  raise exception 'Esta entrega ya está registrada con otros datos';
 end if;
 estado_modulo:=aula_priv.estado_base(uid)->'modulos'->(p_modulo-1);
 if not (estado_modulo->>'disponible')::boolean then raise exception 'Esta unidad todavía está bloqueada'; end if;
 if (estado_modulo->>'aprobado')::boolean then raise exception 'Esta unidad ya está aprobada'; end if;
 if exists(select 1 from aula_priv.entregas_final_unidad where alumno_id=uid and modulo=p_modulo and estado='pendiente') then
  raise exception 'Tu instructor ya tiene una entrega pendiente de esta unidad';
 end if;
 if aula_priv.pendientes_lectura_modulo(p_modulo)<>'[]'::jsonb then raise exception 'Responde la prueba de lectura y marca como revisadas las ocho sesiones del módulo.' using errcode='23514';end if;
 select preguntas into preguntas_unidad from aula_priv.banco_final_unidad where modulo=p_modulo;
 insert into aula_priv.entregas_final_unidad(id,alumno_id,modulo,preguntas,respuestas)
 values(p_id,uid,p_modulo,preguntas_unidad,respuestas_limpias);
 return jsonb_build_object('id',p_id,'estado','pendiente');
end
$function$
;