-- Draft: validate on a non-production Postgres copy before applying.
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
create function public.ce_expediente_digital(p_op text,p_caso uuid,p_datos jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 uid uuid:=auth.uid(); lista jsonb; caso jsonb; rol text; tipo text; contenido jsonb; anterior uuid;
 doc ficha_priv.ce_digital_version; res jsonb; clave jsonb; aciertos integer; i integer; trazo text; h text;
begin
 if uid is null or p_caso is null then raise exception 'Acceso no autorizado' using errcode='42501';end if;
 -- Reuse existing access control. Never trust a role supplied by the client.
 lista:=public.centro_ec('lista',null::uuid,'{}'::jsonb);
 select x into caso from jsonb_array_elements(coalesce(lista->'casos','[]'::jsonb)) x where x->>'id'=p_caso::text;
 rol:=coalesce(caso->>'rol',lista->>'rol');
 if caso is null or rol is null or rol not in ('direccion','coordinador','evaluador','candidato') then raise exception 'Expediente no autorizado' using errcode='42501';end if;
 if p_op='listar' then
 return coalesce((select jsonb_agg(to_jsonb(d)-'autor'-'caso'||jsonb_build_object('firmas',
   coalesce((select jsonb_agg(jsonb_build_object('rol',s.rol,'fecha',s.fecha,'trazo',s.trazo,'huella',s.huella)) from ficha_priv.ce_digital_firma s where s.documento=d.id),'[]'::jsonb))) from
  (select distinct on (v.tipo) v.* from ficha_priv.ce_digital_version v where v.caso=p_caso and (rol<>'candidato' or v.tipo<>'iec') order by v.tipo,v.version desc) d),'[]'::jsonb);
 end if;
 if not coalesce((caso->>'activo')::boolean,false) then raise exception 'Expediente suspendido' using errcode='42501'; end if;
 if p_op='guardar' then
 tipo:=p_datos->>'tipo';contenido:=p_datos->'contenido';
 if tipo is null or not ((rol='candidato' and tipo in ('ficha','diagnostico','ercep1','ercep2','ercep3','satisfaccion','ercep4')) or (rol in ('direccion','coordinador','evaluador') and tipo='plan') or (rol in ('direccion','evaluador') and tipo in ('iec','cedula'))) then raise exception 'Operación no autorizada' using errcode='42501';end if;
 if contenido is null or jsonb_typeof(contenido)<>'object' or octet_length(contenido::text)>250000 then raise exception 'Contenido inválido';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_caso::text||':'||tipo,0));
 select * into doc from ficha_priv.ce_digital_version v where v.caso=p_caso and v.tipo=tipo order by version desc limit 1;
 anterior:=nullif(p_datos->>'anterior','')::uuid;
 if doc.id is distinct from anterior then raise exception 'Existe una versión más reciente. Recarga el expediente.';end if;
 if tipo='diagnostico' then
 select valor into clave from ficha_priv.ce_digital_clave where ce_digital_clave.clave='diagnostico_cecaeml_v1';
 if clave is null or jsonb_typeof(clave)<>'array' or jsonb_array_length(clave)<>30 then raise exception 'Clave privada de diagnóstico pendiente de instalación autorizada';end if;
 if (select count(*) from jsonb_object_keys(contenido))<>30 then raise exception 'Responde los 30 reactivos';end if;
 aciertos:=0;
 for i in 1..30 loop
 if coalesce(contenido->>i::text,'')='' then raise exception 'Diagnóstico incompleto';end if;
 if contenido->>i::text=clave->>(i-1) then aciertos:=aciertos+1; end if;
 end loop;
 res:=jsonb_build_object('aciertos',aciertos,'porcentaje',round(aciertos*100.0/30,2),'recomendacion',case when aciertos>=27 then 'Evaluarse' else 'Asesorarse (no condiciona la evaluación)' end);
 elsif tipo='iec' then
 if (select count(*) from jsonb_object_keys(contenido))<>123 or contenido->>'via100' not in ('Campo','Gabinete') or contenido->>'via100' is null then raise exception 'IEC incompleto';end if;
 for i in 1..122 loop
 if coalesce(contenido->i::text->>'valor','') not in ('SI','NO') then raise exception 'IEC incompleto';end if;
 end loop;
 res:=jsonb_build_object('estado','borrador','motivo','Umbral IEC 98.76 versus plan histórico 94.96. Pendiente de confirmación por OC.');
 end if;
 h:=encode(sha256(convert_to(jsonb_build_object('caso',p_caso,'tipo',tipo,'version',coalesce(doc.version,0)+1,'contenido',contenido,'resultado',res)::text,'UTF8')),'hex');
 insert into ficha_priv.ce_digital_version(caso,tipo,version,contenido,resultado,huella,autor) values(p_caso,tipo,coalesce(doc.version,0)+1,contenido,res,h,uid) returning * into doc;
 return jsonb_build_object('id',doc.id,'version',doc.version,'huella',doc.huella,'resultado',doc.resultado);
 elsif p_op='firmar' then
 select * into doc from ficha_priv.ce_digital_version v where v.id=(p_datos->>'id')::uuid and v.caso=p_caso;
 if doc.id is null or not ((rol='candidato' and doc.tipo in ('ficha','diagnostico','plan')) or (rol in ('direccion','evaluador') and doc.tipo='plan')) then raise exception 'Documento no autorizado para firma' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_caso::text||':'||doc.tipo,0));
 if exists(select 1 from ficha_priv.ce_digital_version v where v.caso=p_caso and v.tipo=doc.tipo and v.version>doc.version) then raise exception 'Firma la versión vigente';end if;
 trazo:=p_datos->>'trazo';
 if p_datos->'consentimiento' is distinct from 'true'::jsonb or trazo is null or length(trazo) not between 100 and 250000 or trazo !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Firma o consentimiento inválido';end if;
 if substring(decode(split_part(trazo,',',2),'base64') from 1 for 8)<>decode('89504e470d0a1a0a','hex') then raise exception 'Firma inválida';end if;
 insert into ficha_priv.ce_digital_firma(documento,firmante,rol,huella,trazo) values(doc.id,uid,rol,doc.huella,trazo);
 return jsonb_build_object('id',doc.id,'huella',doc.huella,'firma',true);
 end if;
 raise exception 'Operación inválida' using errcode='22023';
end $$;
revoke all on function public.ce_expediente_digital(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.ce_expediente_digital(text,uuid,jsonb) to authenticated;
commit;
