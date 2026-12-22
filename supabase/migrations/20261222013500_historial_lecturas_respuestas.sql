CREATE OR REPLACE FUNCTION aula_priv.historial_lecturas(p_alumno uuid, p_antes bigint, p_limite integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare eventos jsonb;siguiente bigint;
begin
 if not aula_priv.puede(p_alumno,false) then raise exception 'Sin permiso sobre este alumno' using errcode='42501';end if;
 if not aula_priv.habilitado() then raise exception 'Aula nueva pendiente de habilitación' using errcode='55000';end if;
 if p_limite is null or p_limite not between 1 and 100 or (p_antes is not null and p_antes<1) then raise exception 'Página no válida' using errcode='22023';end if;
 with pagina as(select a.*,greatest(0,110-10*intento) maximo,case when correcta then greatest(0,110-10*intento) else 0 end calificacion from (select id,sesion,version,pregunta_id,respuesta,instrumento->>'question' as pregunta_texto,(instrumento->'options')->>(respuesta::integer) as respuesta_texto,correcta,creado_en,orden,row_number() over(partition by sesion,version order by orden) intento from public.aula_lectura_intentos where alumno_id=p_alumno) a where (p_antes is null or orden<p_antes) order by orden desc limit p_limite)
 select coalesce(jsonb_agg(to_jsonb(p) order by orden desc),'[]'::jsonb),case when count(*)=p_limite then min(orden) end into eventos,siguiente from pagina p;
 return jsonb_build_object('intentos',eventos,'siguiente',siguiente);
end $function$
;