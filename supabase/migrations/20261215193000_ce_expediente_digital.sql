-- EC1136 digital; minimum 98.76 authorized by DG 2026-12-15.
begin;
create table ficha_priv.ce_digital_version (
 id uuid primary key default gen_random_uuid(),
 caso uuid not null references public.certificacion_accesos(id),
 tipo text not null check(tipo in ('ficha','diagnostico','ercep1','plan','ercep2','iec','ercep3','cedula','satisfaccion','ercep4')),
 version integer not null check(version>0),
 contenido jsonb not null check(jsonb_typeof(contenido)='object' and octet_length(contenido::text)<=250000),
 resultado jsonb,
 huella text not null,
 autor uuid not null,
 fecha timestamptz not null default now(),
 unique(caso,tipo,version)
);
create table ficha_priv.ce_digital_firma (
 documento uuid not null references ficha_priv.ce_digital_version(id),
 firmante uuid not null,
 rol text not null,
 nombre_firmante text not null,
 huella text not null,
 trazo text not null check(length(trazo)<=250000),
 fecha timestamptz not null default now(),
 primary key(documento,firmante)
);
create table ficha_priv.ce_digital_clave (
 clave text primary key, valor jsonb not null
);
alter table ficha_priv.ce_digital_version enable row level security;
alter table ficha_priv.ce_digital_firma enable row level security;
alter table ficha_priv.ce_digital_clave enable row level security;
revoke all on ficha_priv.ce_digital_version,ficha_priv.ce_digital_firma,ficha_priv.ce_digital_clave from public,anon,authenticated;
-- The answer key is intentionally NOT seeded in this PUBLIC repository.
-- It must be loaded by an authorized administrator directly in the private DB from the supplied CECAEML document.
create function ficha_priv.ce_expediente_digital(p_op text,p_caso uuid,p_datos jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 uid uuid:=auth.uid(); registro public.certificacion_accesos; rol text; v_tipo text; contenido jsonb; anterior uuid;
 doc ficha_priv.ce_digital_version; res jsonb; v_clave jsonb; aciertos integer; i integer; trazo text; h text; puntos integer; fallas jsonb; item jsonb; iec_doc uuid;
begin
 if uid is null or p_caso is null then raise exception 'Acceso no autorizado' using errcode='42501';end if;
 -- Reuse existing access control. Never trust a role supplied by the client.
 if not exists(select 1 from auth.users u where u.id=uid and u.email_confirmed_at is not null and u.deleted_at is null) then raise exception 'Sesión no autorizada' using errcode='42501';end if;
 rol:=ficha_priv.ce_rol(p_caso);
 select * into registro from public.certificacion_accesos c where c.id=p_caso;
 if registro.id is null or rol is null or rol not in ('direccion','coordinador','evaluador','candidato') then raise exception 'Expediente no autorizado' using errcode='42501';end if;
 if p_op='catalogo' then
 if rol not in ('direccion','evaluador') then raise exception 'Instrumento restringido' using errcode='42501';end if;
 return (select valor from ficha_priv.ce_digital_clave where clave='iec_catalogo_v2');
 elsif p_op='plantillas' then
 if rol not in ('direccion','coordinador','evaluador') then raise exception 'Acceso no autorizado' using errcode='42501';end if;
 return (select coalesce(jsonb_object_agg(clave,valor),'{}'::jsonb) from ficha_priv.ce_digital_clave where clave in ('triptico_pdf','caratula2_pdf','caratula3_pdf','contraportada_pdf'));
 elsif p_op='listar' then
 return coalesce((select jsonb_agg(to_jsonb(d)-'autor'-'caso'||jsonb_build_object('firmas',
   coalesce((select jsonb_agg(jsonb_build_object('rol',s.rol,'nombre',s.nombre_firmante,'fecha',s.fecha,'trazo',s.trazo,'huella',s.huella)) from ficha_priv.ce_digital_firma s where s.documento=d.id),'[]'::jsonb))) from
  (select distinct on (v.tipo) v.* from ficha_priv.ce_digital_version v where v.caso=p_caso and (rol in ('direccion','coordinador') or (rol='evaluador' and v.tipo in ('diagnostico','plan','iec','cedula')) or (rol='candidato' and (v.tipo not in ('iec','cedula') or exists(select 1 from ficha_priv.ce_digital_firma firm where firm.documento=v.id and firm.rol in ('direccion','evaluador'))))) order by v.tipo,v.version desc) d),'[]'::jsonb);
 end if;
 if not registro.activo then raise exception 'Expediente suspendido' using errcode='42501'; end if;
 if p_op='guardar' then
 v_tipo:=p_datos->>'tipo';contenido:=p_datos->'contenido';
 if v_tipo is null or not ((rol='candidato' and v_tipo in ('ficha','diagnostico','ercep1','ercep2','ercep3','satisfaccion','ercep4')) or (rol in ('direccion','coordinador','evaluador') and v_tipo='plan') or (rol in ('direccion','evaluador') and v_tipo in ('iec','cedula'))) then raise exception 'Operación no autorizada' using errcode='42501';end if;
 if contenido is null or jsonb_typeof(contenido)<>'object' or octet_length(contenido::text)>250000 then raise exception 'Contenido inválido';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_caso::text||':'||v_tipo,0));
 select * into doc from ficha_priv.ce_digital_version v where v.caso=p_caso and v.tipo=v_tipo order by version desc limit 1;
 anterior:=nullif(p_datos->>'anterior','')::uuid;
 if doc.id is distinct from anterior then raise exception 'Existe una versión más reciente. Recarga el expediente.';end if;
 if v_tipo='diagnostico' then
 select valor into v_clave from ficha_priv.ce_digital_clave where ce_digital_clave.clave='diagnostico_cecaeml_v1';
 if v_clave is null or jsonb_typeof(v_clave)<>'array' or jsonb_array_length(v_clave)<>30 then raise exception 'Clave privada de diagnóstico pendiente de instalación autorizada';end if;
 if (select count(*) from jsonb_object_keys(contenido))<>30 then raise exception 'Responde los 30 reactivos';end if;
 aciertos:=0;
 for i in 1..30 loop
 if not coalesce(case when i<=10 then contenido->>i::text in ('A','B','C','D') when i<=15 then contenido->>i::text in ('A','B','C','D','E') when i<=25 then contenido->>i::text in ('V','F') else contenido->>i::text in ('SI','NO') end,false) then raise exception 'Diagnóstico incompleto';end if;
 if contenido->>i::text=v_clave->>(i-1) then aciertos:=aciertos+1; end if;
 end loop;
 res:=jsonb_build_object('aciertos',aciertos,'porcentaje',round(aciertos*100.0/30,2),'recomendacion',case when aciertos>=27 then 'Evaluarse' else 'Asesorarse (no condiciona la evaluación)' end);
 elsif v_tipo='iec' then
 if (select count(*) from jsonb_object_keys(contenido))<>123 or contenido->>'via100' not in ('Campo','Gabinete') or contenido->>'via100' is null then raise exception 'IEC incompleto';end if;
 for i in 1..122 loop
 if coalesce(contenido->i::text->>'valor','') not in ('SI','NO') then raise exception 'IEC incompleto';end if;
 end loop;
 select valor into v_clave from ficha_priv.ce_digital_clave where ce_digital_clave.clave='iec_pesos_v2';
 if v_clave is null or jsonb_array_length(v_clave)<>122 then raise exception 'Catálogo IEC no disponible';end if;
 select coalesce(sum(case when contenido->(z->>0)->>'valor'='SI' then greatest(0,(z->>3)::int) else least(0,(z->>3)::int) end),0) into puntos from jsonb_array_elements(v_clave) z;
 select coalesce(jsonb_agg(g),'[]'::jsonb) into fallas from (select z->>2 as g from jsonb_array_elements(v_clave) z group by z->>2 having not bool_or(contenido->(z->>0)->>'valor'='SI')) q;
 res:=jsonb_build_object('puntos',puntos/100.0,'umbral',98.76,'criterios_no_cubiertos',fallas,'juicio',case when puntos>=9876 and jsonb_array_length(fallas)=0 then 'COMPETENTE' else 'TODAVÍA NO COMPETENTE' end,'estado','Requiere firma y dictamen');
 elsif v_tipo='cedula' then
 select v.id,v.resultado into iec_doc,res from ficha_priv.ce_digital_version v where v.caso=p_caso and v.tipo='iec' order by v.version desc limit 1;
 if iec_doc is null or not exists(select 1 from ficha_priv.ce_digital_firma fi where fi.documento=iec_doc and fi.rol in ('direccion','evaluador')) then raise exception 'Primero firma el IEC aplicado';end if;
 res:=res||jsonb_build_object('iec_id',iec_doc);
 elsif v_tipo='ercep4' then
 if not exists(select 1 from ficha_priv.ce_ficha f where f.a=p_caso and f.tramite='Entregado') then raise exception 'La encuesta se habilita después de la entrega';end if;

 end if;
 h:=encode(sha256(convert_to(jsonb_build_object('caso',p_caso,'tipo',v_tipo,'version',coalesce(doc.version,0)+1,'contenido',contenido,'resultado',res)::text,'UTF8')),'hex');
 insert into ficha_priv.ce_digital_version(caso,tipo,version,contenido,resultado,huella,autor) values(p_caso,v_tipo,coalesce(doc.version,0)+1,contenido,res,h,uid) returning * into doc;
 return jsonb_build_object('id',doc.id,'version',doc.version,'huella',doc.huella,'resultado',doc.resultado);
 elsif p_op='firmar' then
 select * into doc from ficha_priv.ce_digital_version v where v.id=(p_datos->>'id')::uuid and v.caso=p_caso;
 if doc.id is null or not ((rol='candidato' and doc.tipo in ('ficha','diagnostico','plan','iec','cedula')) or (rol in ('direccion','evaluador') and doc.tipo in ('plan','iec','cedula'))) then raise exception 'Documento no autorizado para firma' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_caso::text||':'||doc.tipo,0));
 if exists(select 1 from ficha_priv.ce_digital_version v where v.caso=p_caso and v.tipo=doc.tipo and v.version>doc.version) then raise exception 'Firma la versión vigente';end if;
 if rol='candidato' and doc.tipo in ('iec','cedula') and not exists(select 1 from ficha_priv.ce_digital_firma fi where fi.documento=doc.id and fi.rol in ('direccion','evaluador')) then raise exception 'Primero firma el responsable de evaluación';end if;
 if doc.tipo='iec' and not exists(select 1 from ficha_priv.ce_evento e where e.a=p_caso and e.tipo='Evidencia') then raise exception 'Falta registrar evidencia de evaluación';end if;
 if doc.tipo='cedula' and not exists(select 1 from ficha_priv.ce_digital_version v where v.caso=p_caso and v.tipo='iec' and v.id=(doc.resultado->>'iec_id')::uuid and not exists(select 1 from ficha_priv.ce_digital_version newer where newer.caso=v.caso and newer.tipo='iec' and newer.version>v.version)) then raise exception 'La cédula no corresponde al IEC vigente';end if;
 trazo:=p_datos->>'trazo';
 if p_datos->'consentimiento' is distinct from 'true'::jsonb or trazo is null or length(trazo) not between 100 and 250000 or trazo !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Firma o consentimiento inválido';end if;
 if substring(decode(split_part(trazo,',',2),'base64') from 1 for 8)<>decode('89504e470d0a1a0a','hex') then raise exception 'Firma inválida';end if;
 insert into ficha_priv.ce_digital_firma(documento,firmante,rol,nombre_firmante,huella,trazo) values(doc.id,uid,rol,case when rol='candidato' then registro.nombre else coalesce((select e.nombre from ficha_priv.ce_equipo e where e.uid=uid),(select p.nombre_completo from public.perfiles p where p.id=uid),'Dirección General') end,doc.huella,trazo);
 return jsonb_build_object('id',doc.id,'huella',doc.huella,'firma',true);
 end if;
 raise exception 'Operación inválida' using errcode='22023';
end $$;
revoke all on function ficha_priv.ce_expediente_digital(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function ficha_priv.ce_expediente_digital(text,uuid,jsonb) to authenticated;
create function public.ce_expediente_digital(p_op text,p_caso uuid,p_datos jsonb default '{}'::jsonb) returns jsonb language sql security invoker set search_path='' as $$select ficha_priv.ce_expediente_digital(p_op,p_caso,p_datos)$$;
revoke all on function public.ce_expediente_digital(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.ce_expediente_digital(text,uuid,jsonb) to authenticated;
insert into ficha_priv.ce_digital_clave(clave,valor) values('iec_pesos_v2', '[[1,"1.1/1-AHV1E1","AHV1E1",-70,5],[2,"2.1/2-D1E1","D1E1",70,5],[3,"3.2/2-D1E1","D1E1",70,5],[4,"4.1/4-D2E1","D2E1",42,5],[5,"5.2/4-D2E1","D2E1",70,5],[6,"6.3/4-D2E1","D2E1",42,5],[7,"7.4/4-D2E1","D2E1",42,5],[8,"8.1/12-D3E1","D3E1",42,6],[9,"9.2/12-D3E1","D3E1",42,6],[10,"10.3/12-D3E1","D3E1",42,6],[11,"11.4/12-D3E1","D3E1",42,6],[12,"12.5/12-D3E1","D3E1",42,6],[13,"13.6/12-D3E1","D3E1",42,6],[14,"14.7/12-D3E1","D3E1",70,6],[15,"15.8/12-D3E1","D3E1",42,6],[16,"16.9/12-D3E1","D3E1",42,6],[17,"17.10/12-D3E1","D3E1",42,6],[18,"18.11/12-D3E1","D3E1",42,6],[19,"19.12/12-D3E1","D3E1",42,6],[20,"20.1/2-D4E1","D4E1",70,7],[21,"21.2/2-D4E1","D4E1",70,7],[22,"22.1/7-D5E1","D5E1",70,7],[23,"23.2/7-D5E1","D5E1",42,7],[24,"24.3/7-D5E1","D5E1",70,7],[25,"25.4/7-D5E1","D5E1",42,7],[26,"26.5/7-D5E1","D5E1",42,7],[27,"27.6/7-D5E1","D5E1",70,7],[28,"28.7/7-D5E1","D5E1",70,7],[29,"29.1/6-D6E1","D6E1",42,7],[30,"30.2/6-D6E1","D6E1",42,8],[31,"31.3/6-D6E1","D6E1",70,8],[32,"32.4/6-D6E1","D6E1",70,8],[33,"33.5/6-D6E1","D6E1",42,8],[34,"34.6/6-D6E1","D6E1",70,8],[35,"35.1/1-AHV2E1","AHV2E1",-70,8],[36,"36.1/4-P1E1","P1E1",42,8],[37,"37.2/4-P1E1","P1E1",42,8],[38,"38.3/4-P1E1","P1E1",70,8],[39,"39.4/4-P1E1","P1E1",42,8],[40,"40.1/5-D1E2","D1E2",42,9],[41,"41.2/5-D1E2","D1E2",42,9],[42,"42.3/5-D1E2","D1E2",70,9],[43,"43.4/5-D1E2","D1E2",42,9],[44,"44.5/5-D1E2","D1E2",70,9],[45,"45.1/4-D2E2","D2E2",70,9],[46,"46.2/4-D2E2","D2E2",70,9],[47,"47.3/4-D2E2","D2E2",192,10],[48,"48.4/4-D2E2","D2E2",192,10],[49,"49.1/7-D4E2","D4E2",70,10],[50,"50.2/7-D4E2","D4E2",70,10],[51,"51.3/7-D4E2","D4E2",192,10],[52,"52.4/7-D4E2","D4E2",192,10],[53,"53.5/7-D4E2","D4E2",192,10],[54,"54.6/7-D4E2","D4E2",70,10],[55,"55.7/7-D4E2","D4E2",70,10],[56,"56.1/10-D3E2","D3E2",42,10],[57,"57.2/10-D3E2","D3E2",42,10],[58,"58.3/10-D3E2","D3E2",42,10],[59,"59.4/10-D3E2","D3E2",42,10],[60,"60.5/10-D3E2","D3E2",42,11],[61,"61.6/10-D3E2","D3E2",42,11],[62,"62.7/10-D3E2","D3E2",42,11],[63,"63.8/10-D3E2","D3E2",42,11],[64,"64.9/10-D3E2","D3E2",42,11],[65,"65.10/10-D3E2","D3E2",42,11],[66,"66.1/15-D5E2","D5E2",70,11],[67,"67.2/15-D5E2","D5E2",42,11],[68,"68.3/15-D5E2","D5E2",70,11],[69,"69.4/15-D5E2","D5E2",42,11],[70,"70.5/15-D5E2","D5E2",192,11],[71,"71.6/15-D5E2","D5E2",192,11],[72,"72.7/15-D5E2","D5E2",70,11],[73,"73.8/15-D5E2","D5E2",192,11],[74,"74.9/15-D5E2","D5E2",70,12],[75,"75.10/15-D5E2","D5E2",192,12],[76,"76.11/15-D5E2","D5E2",192,12],[77,"77.12/15-D5E2","D5E2",192,12],[78,"78.13/15-D5E2","D5E2",192,12],[79,"79.14/15-D5E2","D5E2",70,12],[80,"80.15/15-D5E2","D5E2",192,12],[81,"81.1/15-D6E2","D6E2",192,12],[82,"82.2/15-D6E2","D6E2",70,12],[83,"83.3/15-D6E2","D6E2",70,12],[84,"84.4/15-D6E2","D6E2",192,12],[85,"85.5/15-D6E2","D6E2",192,12],[86,"86.6/15-D6E2","D6E2",192,12],[87,"87.7/15-D6E2","D6E2",70,12],[88,"88.8/15-D6E2","D6E2",70,13],[89,"89.9/15-D6E2","D6E2",70,13],[90,"90.10/15-D6E2","D6E2",70,13],[91,"91.11/15-D6E2","D6E2",192,13],[92,"92.12/15-D6E2","D6E2",192,13],[93,"93.13/15-D6E2","D6E2",70,13],[94,"94.14/15-D6E2","D6E2",70,13],[95,"95.15/15-D6E2","D6E2",192,13],[96,"96.1/4-D7E2","D7E2",42,13],[97,"97.2/4-D7E2","D7E2",42,13],[98,"98.3/4-D7E2","D7E2",70,13],[99,"99.4/4-D7E2","D7E2",70,13],[100,"100.1/1-R1E2","R1E2",192,13],[101,"101.1/1-AHV1E2","AHV1E2",-70,14],[102,"102.1/1-AHV2E2","AHV2E2",-70,14],[103,"103.1/4-P1E2","P1E2",70,14],[104,"104.2/4-P1E2","P1E2",70,14],[105,"105.3/4-P1E2","P1E2",70,14],[106,"106.4/4-P1E2","P1E2",70,14],[107,"107.1/2-P2E2","P2E2",70,15],[108,"108.2/2-P2E2","P2E2",192,15],[109,"109.1/10-D8E2","D8E2",42,15],[110,"110.2/10-D8E2","D8E2",42,15],[111,"111.3/10-D8E2","D8E2",192,15],[112,"112.4/10-D8E2","D8E2",42,15],[113,"113.5/10-D8E2","D8E2",42,15],[114,"114.6/10-D8E2","D8E2",42,15],[115,"115.7/10-D8E2","D8E2",42,15],[116,"116.8/10-D8E2","D8E2",70,15],[117,"117.9/10-D8E2","D8E2",42,16],[118,"118.10/10-D8E2","D8E2",42,16],[119,"119.1/1-AHV3E2","AHV3E2",-70,16],[120,"120.1/1-C1E2","C1E2",192,17],[121,"121.1/1-C2E2","C2E2",192,19],[122,"122.1/1-C3E2","C3E2",192,20]]'::jsonb);

commit;
