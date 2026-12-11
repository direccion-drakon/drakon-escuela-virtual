create table aula_priv.banco_final_unidad (
 modulo smallint primary key check (modulo between 1 and 8),
 preguntas jsonb not null check (jsonb_typeof(preguntas)='array' and jsonb_array_length(preguntas)=3)
);
insert into aula_priv.banco_final_unidad values
(1,'["Describe cómo ordenarías una estación y separarías el material limpio del usado.","Encuentras una clavija dañada y falta el manual de la máquina. ¿Qué decisiones tomarías y a quién avisarías?","Compara la tijera de corte con la de entresacar y explica cuándo elegirías cada una."]'),
(2,'["Escribe tres preguntas que harías para confirmar lo que espera un cliente antes del servicio.","Describe qué datos registrarías al observar una cabellera y cuáles dejarías sin confirmar si no tienes evidencia.","Explica cómo presentarías dos opciones de corte cuando el largo disponible no permite copiar la primera propuesta."]'),
(3,'["Dibuja en tu cuaderno o describe con palabras las zonas que separarías. Explica dónde conservarías tu guía.","Explica cómo compararías el largo de dos secciones vecinas y qué comprobarías antes de rectificar.","Describe los pasos que revisarías desde el acuerdo del corte básico hasta la comprobación del resultado."]'),
(4,'["Explica cómo sostendrías la estructura de un corte clásico con una guía y secciones.","Al revisar un remolino notas un mechón levantado. ¿Qué observas antes de plantear una corrección?","Compara dos cortes realizados en taller o dos ejemplos de lectura. Explica qué revisarías en el segundo."]'),
(5,'["Distingue un fade bajo, uno medio y uno alto por sus zonas de referencia.","Describe cómo identificarías un salto y qué parte del diseño conservarías mientras revisas la transición.","Explica cómo una diferencia en el crecimiento del cabello puede modificar tu propuesta de degradado."]'),
(6,'["Describe qué observaciones puedes comunicar sobre la piel antes del servicio y cuándo pedirías orientación.","Compara los contornos de una barba redondeada y una angular. ¿Cómo confirmarías la preferencia del cliente?","Ordena en papel las etapas estudiadas del servicio de barba y explica qué revisarías en cada una."]'),
(7,'["Plantea un corte actual para un cliente ficticio y una alternativa que conserve su preferencia principal.","Explica en qué se distingue la textura de una reducción excesiva de volumen y qué observarías para comprobarlo.","Compara dos opciones de estilizado y justifica cómo escogerías un producto leyendo su etiqueta."]'),
(8,'["Escribe cómo atenderías una inconformidad y cómo confirmarías el acuerdo antes de cerrar.","Describe qué comprobarías para dejar una estación preparada para la siguiente atención.","Explica qué incluirías en una agenda y un presupuesto básicos de barbería usando un caso ficticio."]');

create table aula_priv.entregas_final_unidad (
 id uuid primary key,
 alumno_id uuid not null references public.perfiles(id),
 modulo smallint not null references aula_priv.banco_final_unidad(modulo),
 preguntas jsonb not null,
 respuestas jsonb not null,
 entregada_en timestamptz not null default clock_timestamp(),
 estado text not null default 'pendiente' check (estado in ('pendiente','aprobada','ajustes')),
 revisada_en timestamptz,
 revisor_id uuid references public.perfiles(id),
 observacion text,
 evaluacion_id uuid references public.aula_resultados_modulo(id)
);
create unique index aula_final_unidad_entrega_pendiente
 on aula_priv.entregas_final_unidad(alumno_id,modulo) where estado='pendiente';
create index aula_final_unidad_historial
 on aula_priv.entregas_final_unidad(alumno_id,modulo,entregada_en desc);
alter table aula_priv.banco_final_unidad enable row level security;
alter table aula_priv.entregas_final_unidad enable row level security;
revoke all on aula_priv.banco_final_unidad,aula_priv.entregas_final_unidad from public,anon,authenticated;

create function public.aula_final_unidad_panel() returns jsonb
language plpgsql stable security definer set search_path=pg_catalog
as $panel$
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
    'preguntas',case when (m.estado->>'disponible')::boolean then b.preguntas end,
    'entrega',case when e.id is not null then jsonb_build_object('estado',e.estado,'observacion',e.observacion,'entregada_en',e.entregada_en) end)
    order by b.modulo)
   from aula_priv.banco_final_unidad b
   cross join lateral (select aula_priv.estado_base(uid)->'modulos'->(b.modulo-1) estado) m
   left join lateral (
    select id,estado,observacion,entregada_en from aula_priv.entregas_final_unidad
    where alumno_id=uid and modulo=b.modulo order by entregada_en desc,id desc limit 1
   ) e on true
 ));
end
$panel$;

create function public.aula_final_unidad_entregar(p_id uuid,p_modulo smallint,p_respuestas jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog
as $entregar$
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
 select preguntas into preguntas_unidad from aula_priv.banco_final_unidad where modulo=p_modulo;
 insert into aula_priv.entregas_final_unidad(id,alumno_id,modulo,preguntas,respuestas)
 values(p_id,uid,p_modulo,preguntas_unidad,respuestas_limpias);
 return jsonb_build_object('id',p_id,'estado','pendiente');
end
$entregar$;

create function public.aula_final_unidad_revisar(p_entrega uuid,p_aprobar boolean,p_observacion text) returns jsonb
language plpgsql security definer set search_path=pg_catalog
as $revisar$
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
$revisar$;

revoke all on function public.aula_final_unidad_panel() from public,anon;
revoke all on function public.aula_final_unidad_entregar(uuid,smallint,jsonb) from public,anon;
revoke all on function public.aula_final_unidad_revisar(uuid,boolean,text) from public,anon;
grant execute on function public.aula_final_unidad_panel() to authenticated;
grant execute on function public.aula_final_unidad_entregar(uuid,smallint,jsonb) to authenticated;
grant execute on function public.aula_final_unidad_revisar(uuid,boolean,text) to authenticated;
