CREATE FUNCTION aula_priv.resolver_practica_interna(p_entrega uuid, p_aprobar boolean, p_observacion text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare e aula_priv.entregas_final_unidad; estado_modulo jsonb; evaluacion uuid:=gen_random_uuid();
 salida text; nota text:=btrim(coalesce(p_observacion,''));
begin
 if not aula_priv.es_personal() then raise exception 'Solo el personal autorizado puede revisar entregas'; end if;
 if p_aprobar is null or length(nota) not between 3 and 1000 then raise exception 'Indica el resultado y escribe una observación'; end if;
 select * into e from aula_priv.entregas_final_unidad where id=p_entrega;
 if not found or not aula_priv.puede(e.alumno_id,true) then raise exception 'Esta entrega no está asignada a tu cuenta'; end if;
 perform pg_advisory_xact_lock(hashtextextended(e.alumno_id::text,0));
 select * into e from aula_priv.entregas_final_unidad where id=p_entrega for update;
 salida:=case when p_aprobar then 'aprobada' else 'ajustes' end;
 if e.estado<>'pendiente' then
  if e.estado=salida and e.revisor_id=auth.uid() and e.observacion=nota then
   return jsonb_build_object('estado',e.estado,'alumno',e.alumno_id,'modulo',e.modulo);
  end if;
  raise exception 'La entrega ya fue revisada';
 end if;
 estado_modulo:=aula_priv.estado_base(e.alumno_id)->'modulos'->(e.modulo-1);
 if not (estado_modulo->>'aprobado')::boolean then
  perform aula_priv.registrar_resultado(evaluacion,e.alumno_id,e.modulo,
   case when p_aprobar then 'aprobado' else 'no_aprobado' end,
   'Evaluación final entregada en el aula. Folio: '||e.id);
  perform aula_priv.dictaminar(gen_random_uuid(),evaluacion,
   case when p_aprobar then 'favorable' else 'no_favorable' end,nota);
 else
  if not p_aprobar then raise exception 'La unidad ya está aprobada'; end if;
  evaluacion:=(estado_modulo->>'evaluacion_id')::uuid;
 end if;
 update aula_priv.entregas_final_unidad set estado=salida,observacion=nota,
  revisada_en=clock_timestamp(),revisor_id=auth.uid(),evaluacion_id=evaluacion where id=e.id;
 return jsonb_build_object('estado',salida,'alumno',e.alumno_id,'modulo',e.modulo);
end
$function$
;
revoke execute on function aula_priv.resolver_practica_interna(uuid,boolean,text),aula_priv.registrar_resultado(uuid,uuid,smallint,text,text),aula_priv.dictaminar(uuid,uuid,text,text) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.aula_final_unidad_revisar(p_entrega uuid, p_aprobar boolean, p_observacion text)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $body$
begin
 if p_aprobar is true then raise exception 'Para aprobar la práctica, completa la lista de cotejo del módulo.' using errcode='23514'; end if;
 return aula_priv.resolver_practica_interna(p_entrega,p_aprobar,p_observacion);
end $body$;
CREATE OR REPLACE FUNCTION public.aula_registrar_resultado(p_id uuid, p_alumno uuid, p_modulo smallint, p_resultado text, p_evidencia text)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $body$
begin
 if p_resultado='aprobado' then raise exception 'Para aprobar la práctica, completa la lista de cotejo del módulo.' using errcode='23514'; end if;
 return aula_priv.registrar_resultado(p_id,p_alumno,p_modulo,p_resultado,p_evidencia);
end $body$;
CREATE OR REPLACE FUNCTION public.aula_dictaminar_modulo(p_id uuid, p_evaluacion uuid, p_resultado text, p_evidencia text)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $body$
begin
 if p_resultado='favorable' then raise exception 'Para aprobar la práctica, completa la lista de cotejo del módulo.' using errcode='23514'; end if;
 return aula_priv.dictaminar(p_id,p_evaluacion,p_resultado,p_evidencia);
end $body$;
CREATE OR REPLACE FUNCTION public.aula_final_unidad_practica(p_entrega uuid, p_aprobar boolean, p_observacion text, p_cotejo jsonb, p_evidencia text, p_criterios jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare salida jsonb; modulo_actual integer; lista jsonb:=$rub$[["Organiza la estación y distingue material limpio y usado","Identifica y usa las herramientas según la actividad autorizada","Comprueba y comunica las condiciones de seguridad"],["Recibe al cliente y confirma el servicio","Describe el cabello sin inventar observaciones","Prepara la cabellera y plantea una recomendación coherente"],["Secciona y mantiene una guía","Conecta zonas en el corte básico autorizado","Comprueba simetría, largos y acabado"],["Conserva la estructura del corte clásico","Adapta la ejecución a la referencia acordada","Revisa el resultado y registra lo observado"],["Respeta la altura acordada para el fade","Comprueba la continuidad y la simetría","Revisa el acabado y corrige solo lo autorizado"],["Identifica las condiciones antes de preparar la piel","Organiza la estación y el equipo para las actividades habilitadas","Explica qué observó y qué debe quedar pendiente"],["Confirma una propuesta actual con el cliente","Aplica corte o estilizado según las actividades habilitadas","Comprueba y explica el acabado final"],["Confirma el servicio y documenta su resultado","Reacondiciona la estación según las tareas autorizadas","Organiza registros y comunica pendientes"]]$rub$::jsonb;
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
 select modulo into modulo_actual from aula_priv.entregas_final_unidad where id=p_entrega and aula_priv.puede(alumno_id,true);
 if not found then raise exception 'Esta entrega no está asignada a tu cuenta' using errcode='42501'; end if;
 if p_aprobar and p_criterios is distinct from lista->(modulo_actual-1) then
   raise exception 'La lista no corresponde al módulo. Actualiza la evaluación.' using errcode='23514';
 end if;
 salida:=aula_priv.resolver_practica_interna(p_entrega,p_aprobar,p_observacion);
 update aula_priv.entregas_final_unidad set practica=jsonb_build_object('criterios',p_criterios,'cotejo',p_cotejo,'evidencia',btrim(p_evidencia))
 where id=p_entrega and practica is null and revisor_id=auth.uid();
 if p_aprobar and not exists(select 1 from aula_priv.entregas_final_unidad where id=p_entrega and estado='aprobada' and revisor_id=auth.uid() and practica->'cotejo'=p_cotejo and practica->'criterios'=p_criterios and practica->>'evidencia'=btrim(p_evidencia)) then
  raise exception 'La práctica no coincide con el registro de aprobación.' using errcode='23514';
 end if;
 return salida;
end
$function$
;