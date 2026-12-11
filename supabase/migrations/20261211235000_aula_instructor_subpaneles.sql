create table aula_priv.banco_teoria_unidad as
select sesion,modulo,pregunta from aula_priv.lecciones
where pregunta ? 'answer' and jsonb_typeof(pregunta->'options')='array' and estado='publicado';
alter table aula_priv.banco_teoria_unidad add primary key(sesion);
alter table aula_priv.banco_teoria_unidad enable row level security;
revoke all on aula_priv.banco_teoria_unidad from public,anon,authenticated;

alter table aula_priv.entregas_final_unidad add column teoria jsonb, add column practica jsonb;

create function public.aula_teoria_unidad_preguntas(p_modulo smallint) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog
as $teoria$
declare c jsonb:=aula_priv.contexto(); uid uuid:=auth.uid();
begin
 if c->>'rol'<>'alumno' or not aula_priv.puede(uid,false) or not aula_priv.habilitado()
 or p_modulo is null or p_modulo not between 1 and 8
 or not coalesce((aula_priv.estado_base(uid)->'modulos'->(p_modulo-1)->>'disponible')::boolean,false)
 then raise exception 'La evaluación de esta unidad no está disponible'; end if;
 return (select jsonb_agg(jsonb_build_object('sesion',sesion,'question',pregunta->'question','options',pregunta->'options') order by sesion)
 from aula_priv.banco_teoria_unidad where modulo=p_modulo);
end
$teoria$;

create function public.aula_final_unidad_entregar_calificada(p_id uuid,p_modulo smallint,p_respuestas jsonb,p_opciones jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog
as $califica$
declare publicas jsonb; cantidad integer; aciertos integer; anterior jsonb; salida jsonb;
begin
 publicas:=public.aula_teoria_unidad_preguntas(p_modulo);
 cantidad:=coalesce(jsonb_array_length(publicas),0);
 if cantidad<>8 or jsonb_typeof(p_opciones) is distinct from 'array' then raise exception 'Completa las ocho preguntas de opción múltiple'; end if;
 if jsonb_array_length(p_opciones)<>cantidad or exists(
 select 1 from jsonb_array_elements(p_opciones) with ordinality r(value,pos)
 where jsonb_typeof(value)<>'number' or value::text !~ '^[0-9]$' or
 (value::text)::integer>=jsonb_array_length(publicas->(pos::int-1)->'options')
 ) then raise exception 'Selecciona una opción válida en cada pregunta'; end if;
 salida:=public.aula_final_unidad_entregar(p_id,p_modulo,p_respuestas);
 select teoria into anterior from aula_priv.entregas_final_unidad where id=p_id and alumno_id=auth.uid();
 if anterior is not null then
  if anterior->'opciones' is distinct from p_opciones then raise exception 'Esta evaluación ya tiene respuestas registradas'; end if;
  return salida;
 end if;
 select count(*) into aciertos from (
  select pregunta, row_number() over(order by sesion)::int-1 posicion
  from aula_priv.banco_teoria_unidad where modulo=p_modulo
 ) b where b.pregunta->'answer'=p_opciones->b.posicion;
 update aula_priv.entregas_final_unidad set teoria=jsonb_build_object('aciertos',aciertos,'total',cantidad,'opciones',p_opciones)
 where id=p_id and alumno_id=auth.uid() and estado='pendiente';
 return salida;
end
$califica$;

create function public.aula_final_unidad_panel_docente() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog
as $docente$
declare panel jsonb:=public.aula_final_unidad_panel(); lista jsonb; historial jsonb;
begin
 if not (panel->>'personal')::boolean then
  select jsonb_agg(
   case when t.valor is null then item else jsonb_set(item,'{entrega,teoria}',t.valor) end order by ord
  ) into lista from jsonb_array_elements(panel->'unidades') with ordinality u(item,ord)
  left join lateral (
   select e.teoria-'opciones' valor from aula_priv.entregas_final_unidad e
   where e.alumno_id=auth.uid() and e.modulo=(item->>'modulo')::smallint
   order by e.entregada_en desc,e.id desc limit 1
  ) t on true;
  return jsonb_set(panel,'{unidades}',coalesce(lista,'[]'::jsonb));
 end if;
 select coalesce(jsonb_agg(item||jsonb_build_object('teoria',e.teoria-'opciones','practica',e.practica) order by ord),'[]'::jsonb)
 into lista from jsonb_array_elements(panel->'entregas') with ordinality q(item,ord)
 join aula_priv.entregas_final_unidad e on e.id=(item->>'id')::uuid;
 select coalesce(jsonb_agg(to_jsonb(r) order by r.revisada_en desc),'[]'::jsonb) into historial from (
  select e.modulo,e.estado,e.revisada_en,e.teoria-'opciones' teoria,p.nombre_completo nombre
  from aula_priv.entregas_final_unidad e join public.perfiles p on p.id=e.alumno_id
  where e.estado<>'pendiente' and aula_priv.puede(e.alumno_id,true) order by e.revisada_en desc limit 100
 ) r;
 return jsonb_set(panel,'{entregas}',lista)||jsonb_build_object('historial',historial);
end
$docente$;

create function public.aula_final_unidad_practica(p_entrega uuid,p_aprobar boolean,p_observacion text,p_cotejo jsonb,p_evidencia text,p_criterios jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog
as $practica$
declare salida jsonb;
begin
 if not aula_priv.es_personal() then raise exception 'Solo el instructor puede evaluar la práctica'; end if;
 if jsonb_typeof(p_cotejo) is distinct from 'array' or jsonb_typeof(p_criterios) is distinct from 'array'
 or length(btrim(coalesce(p_evidencia,''))) not between 3 and 300 then
  raise exception 'Completa la lista de cotejo y la referencia del taller';
 end if;
 if jsonb_array_length(p_cotejo)<>3 or jsonb_array_length(p_criterios)<>3 or exists(
 select 1 from jsonb_array_elements_text(p_cotejo) r where r not in ('logrado','en_proceso','no_observado') or r is null
 ) or exists(select 1 from jsonb_array_elements_text(p_criterios) c where length(c) not between 3 and 180 or c is null)
 then raise exception 'Revisa los tres observables'; end if;
 if p_aprobar and p_cotejo<>'["logrado","logrado","logrado"]'::jsonb then
  raise exception 'Para aprobar, confirma que se lograron los tres criterios del taller';
 end if;
 salida:=public.aula_final_unidad_revisar(p_entrega,p_aprobar,p_observacion);
 update aula_priv.entregas_final_unidad set practica=jsonb_build_object('criterios',p_criterios,'cotejo',p_cotejo,'evidencia',btrim(p_evidencia))
 where id=p_entrega and practica is null and revisor_id=auth.uid();
 return salida;
end
$practica$;

revoke all on function public.aula_teoria_unidad_preguntas(smallint),public.aula_final_unidad_entregar_calificada(uuid,smallint,jsonb,jsonb),public.aula_final_unidad_panel_docente(),public.aula_final_unidad_practica(uuid,boolean,text,jsonb,text,jsonb) from public,anon;
grant execute on function public.aula_teoria_unidad_preguntas(smallint),public.aula_final_unidad_entregar_calificada(uuid,smallint,jsonb,jsonb),public.aula_final_unidad_panel_docente(),public.aula_final_unidad_practica(uuid,boolean,text,jsonb,text,jsonb) to authenticated;

CREATE OR REPLACE FUNCTION aula_priv.guardar_diario(p_id uuid, p_alumno uuid, p_sesion smallint, p_fecha date, p_anterior uuid, p_datos jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare i jsonb;previo public.aula_diario;ultimo public.aula_diario;nuevo public.aula_diario;ausente boolean;restringida boolean;apoyo jsonb;valoracion jsonb;servicios jsonb;servicio jsonb;ejecutados jsonb;tipo text;seguridad text;mejora text;observacion text;cantidad integer;rev integer;ref uuid;
begin
 if not aula_priv.puede(p_alumno,true) then raise exception 'Sin permiso sobre este alumno' using errcode='42501';end if;
 if not aula_priv.habilitado() then raise exception 'Aula nueva pendiente de habilitación' using errcode='55000';end if;
 if p_id is null or p_fecha is null or p_fecha>(clock_timestamp() at time zone 'America/Mexico_City')::date or p_sesion is null or p_sesion not between 1 and 64 or jsonb_typeof(p_datos) is distinct from 'object' then raise exception 'Revisa sesión, fecha y registro' using errcode='22023';end if;
 if octet_length(p_datos::text)>20000 or exists(select 1 from jsonb_object_keys(p_datos) k where k not in ('asistencia','tipo','apoyo','valoracion','seguridad','mejora','observacion','motivo','original','servicios','seguimiento','ahv')) then raise exception 'El registro contiene campos no permitidos' using errcode='22023';end if;
 if p_datos ? 'ahv' then
  if jsonb_typeof(p_datos->'ahv') is distinct from 'array' then raise exception 'Revisa actitudes, hábitos y valores'; end if;
  if jsonb_array_length(p_datos->'ahv')<>3 or exists(select 1 from jsonb_array_elements_text(p_datos->'ahv') v where v is null or v not in ('observado','en_proceso','no_observado')) then raise exception 'Revisa actitudes, hábitos y valores'; end if;
  if coalesce(p_datos->>'asistencia','') not in ('Presente','Retardo') then raise exception 'Solo registra actitudes, hábitos y valores cuando el alumno asistió'; end if;
 end if;
 if exists(select 1 from jsonb_object_keys(p_datos) k where k in ('asistencia','tipo','seguridad','mejora','observacion','motivo','original','seguimiento') and jsonb_typeof(p_datos->k)<>'string') then raise exception 'Los campos de texto deben ser texto' using errcode='22023';end if;
 select instrumento into i from aula_priv.instrumentos_diario where sesion=p_sesion;if not found then raise exception 'Instrumento de sesión no disponible' using errcode='23514';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_alumno::text||'/'||p_sesion||'/'||p_fecha,0));
 select * into previo from public.aula_diario where id=p_id;
 if found then if previo.alumno_id=p_alumno and previo.sesion=p_sesion and previo.fecha=p_fecha and previo.anterior_id is not distinct from p_anterior and previo.datos=p_datos and previo.creado_por=auth.uid() then return to_jsonb(previo);end if;raise exception 'El identificador conserva otra captura' using errcode='23505';end if;
 select * into ultimo from public.aula_diario where alumno_id=p_alumno and sesion=p_sesion and fecha=p_fecha order by revision desc limit 1;
 if ultimo.id is distinct from p_anterior then raise exception 'Hay otra versión. Actualiza antes de guardar' using errcode='23514';end if;
 if ultimo.id is null then perform aula_priv.exigir_sesion(p_alumno,p_sesion,true);end if;
 if ultimo.id is not null and length(btrim(coalesce(p_datos->>'motivo',''))) not between 3 and 300 then raise exception 'Explica por qué corriges el registro' using errcode='22023';end if;
 if ultimo.id is null and coalesce(p_datos->>'motivo','')<>'' then raise exception 'El primer registro no lleva motivo de corrección' using errcode='22023';end if;
 tipo:=p_datos->>'tipo';seguridad:=p_datos->>'seguridad';mejora:=p_datos->>'mejora';observacion:=coalesce(p_datos->>'observacion','');apoyo:=p_datos->'apoyo';valoracion:=p_datos->'valoracion';servicios:=coalesce(p_datos->'servicios','[]'::jsonb);
 if coalesce(p_datos->>'asistencia','') not in ('Presente','Retardo','Falta','Justificada','Sesión no realizada') or coalesce(tipo,'') not in ('Actividad habitual','Recuperación','Corrección de registro') or length(observacion)>600 then raise exception 'Revisa asistencia, tipo y observación' using errcode='22023';end if;
 if tipo='Corrección de registro' and ultimo.id is null then raise exception 'No hay un registro previo que corregir' using errcode='23514';end if;
 if tipo='Recuperación' then
  begin ref:=(p_datos->>'original')::uuid;exception when invalid_text_representation then raise exception 'Selecciona un evento anterior de recuperación' using errcode='22023';end;
  if ref is null or not exists(select 1 from public.aula_diario where id=ref and alumno_id=p_alumno and sesion=p_sesion and fecha<p_fecha) then raise exception 'La recuperación debe vincular un evento anterior del mismo alumno y sesión' using errcode='23514';end if;
 elsif coalesce(p_datos->>'original','')<>'' then raise exception 'Solo una recuperación se vincula a otro día' using errcode='22023';end if;
 restringida:=coalesce((i->>'restricted')::boolean,false);ausente:=(p_datos->>'asistencia') in ('Falta','Justificada','Sesión no realizada') or restringida;
 if jsonb_typeof(apoyo) is distinct from 'array' or jsonb_typeof(valoracion) is distinct from 'array' or jsonb_typeof(servicios) is distinct from 'array' then raise exception 'Revisa las observaciones y servicios' using errcode='22023';end if;
 if ausente then
  if jsonb_array_length(apoyo)<>0 or jsonb_array_length(valoracion)<>0 or coalesce(seguridad,'')<>'' or coalesce(mejora,'')<>'' then raise exception 'La ausencia o restricción no acredita observables' using errcode='23514';end if;
 else
  if exists(select 1 from jsonb_array_elements(apoyo) v where jsonb_typeof(v)<>'string') or exists(select 1 from jsonb_array_elements(valoracion) v where jsonb_typeof(v)<>'string') or jsonb_array_length(apoyo)<>jsonb_array_length(i->'criteria') or jsonb_array_length(valoracion)<>jsonb_array_length(i->'criteria') or exists(select 1 from jsonb_array_elements_text(apoyo) v where v not in ('Apoyo paso a paso','Con indicaciones','Autónomo','No observado','Pendiente por restricción','No aplica')) or exists(select 1 from jsonb_array_elements_text(valoracion) v where v not in ('logrado','en_proceso','no_demostrado','pendiente','no_aplica')) then raise exception 'Completa cada observable con apoyo y valoración separados' using errcode='22023';end if;
  if coalesce(seguridad,'') not in ('Sin incidencia observada','Requiere revisión','Actividad detenida','No observado') or not (i->'improvements' ? coalesce(mejora,'')) then raise exception 'Indica seguridad y siguiente mejora de la sesión' using errcode='22023';end if;
  if (apoyo ? 'No aplica' or valoracion ? 'no_aplica' or seguridad='Actividad detenida' or mejora='Otro caso') and length(btrim(observacion))<3 then raise exception 'Explica brevemente la excepción' using errcode='22023';end if;
  if seguridad in ('Requiere revisión','Actividad detenida') and mejora='Mantener desempeño' then raise exception 'Indica cómo atender la incidencia' using errcode='23514';end if;
  if p_sesion=5 and (apoyo->>1 not in ('No observado','Pendiente por restricción') or apoyo->>2 not in ('No observado','Pendiente por restricción') or valoracion->>1<>'pendiente' or valoracion->>2<>'pendiente') then raise exception 'Cantidad, puntos y filtro dependen del fabricante: esos pasos siguen pendientes' using errcode='23514';end if;
  if p_sesion=17 and exists(select 1 from generate_series(3,5) n where apoyo->>n not in ('No observado','Pendiente por restricción') or valoracion->>n<>'pendiente') then raise exception 'S17 conserva pendiente la ejecución E1–E3' using errcode='23514';end if;
 end if;
 cantidad:=coalesce((i->>'serviceCount')::integer,0);
 if jsonb_array_length(servicios)<>cantidad then raise exception 'Registra exactamente los servicios previstos; la asistencia es única' using errcode='23514';end if;
 ejecutados:='[]'::jsonb;
 for servicio in select value from jsonb_array_elements(servicios) loop
  if jsonb_typeof(servicio) is distinct from 'object' or exists(select 1 from jsonb_object_keys(servicio) k where k not in ('estado','referencia','evidencia')) or coalesce(servicio->>'estado','') not in ('pendiente','parcial','completo','interrumpido','restringido','observador') or length(coalesce(servicio->>'referencia',''))>80 or length(coalesce(servicio->>'evidencia',''))>300 then raise exception 'Revisa el estado y evidencia de cada servicio' using errcode='22023';end if;
  if ausente and (servicio->>'estado' not in ('pendiente','restringido') or coalesce(servicio->>'referencia','')<>'' or coalesce(servicio->>'evidencia','')<>'') then raise exception 'No registrar servicios ejecutados en ausencia o restricción' using errcode='23514';end if;
  if servicio->>'estado' in ('parcial','completo','interrumpido') then
   if coalesce((i->>'conceptualOnly')::boolean,false) or length(btrim(coalesce(servicio->>'referencia','')))<3 or length(btrim(coalesce(servicio->>'evidencia','')))<3 then raise exception 'Cada servicio requiere referencia y evidencia propias, dentro de su alcance' using errcode='23514';end if;
   ejecutados:=ejecutados||jsonb_build_array(servicio);
  end if;
 end loop;
 if (select count(*) from jsonb_array_elements(ejecutados))<>(select count(distinct lower(btrim(v->>'referencia'))) from jsonb_array_elements(ejecutados) v) or (select count(*) from jsonb_array_elements(ejecutados))<>(select count(distinct lower(btrim(v->>'evidencia'))) from jsonb_array_elements(ejecutados) v) then raise exception 'Dos servicios requieren referencias y evidencias diferentes' using errcode='23514';end if;
 if coalesce(p_datos->>'seguimiento','')<>'' and not (coalesce(i->'followUpOptions','[]'::jsonb) ? (p_datos->>'seguimiento')) then raise exception 'Seguimiento no previsto para esta sesión' using errcode='22023';end if;

 rev:=coalesce(ultimo.revision,0)+1;
 insert into public.aula_diario(id,alumno_id,sesion,fecha,revision,anterior_id,datos,instrumento,creado_por) values(p_id,p_alumno,p_sesion,p_fecha,rev,p_anterior,p_datos,i,auth.uid()) returning * into nuevo;return to_jsonb(nuevo);
end $function$;
