-- Confirmación explícita de recepción, con firma de la versión de ficha.
CREATE OR REPLACE FUNCTION ficha_priv.ce_expediente_digital(p_op text, p_caso uuid, p_datos jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
 v_uid uuid:=auth.uid(); registro public.certificacion_accesos; rol text; v_tipo text; contenido jsonb; anterior uuid;
 doc ficha_priv.ce_digital_version; res jsonb; v_clave jsonb; aciertos integer; i integer; trazo text; h text; puntos integer; fallas jsonb; item jsonb; iec_doc uuid; previo text; roles_requeridos text[]; firma_rol text; acuerdo text;
begin
 if v_uid is null or p_caso is null then raise exception 'Acceso no autorizado' using errcode='42501';end if;
 -- Reuse existing access control. Never trust a role supplied by the client.
 if not exists(select 1 from auth.users u where u.id=v_uid and u.email_confirmed_at is not null and u.deleted_at is null) then raise exception 'Sesión no autorizada' using errcode='42501';end if;
 rol:=ficha_priv.ce_rol(p_caso);
 select * into registro from public.certificacion_accesos c where c.id=p_caso;
 if registro.id is null or rol is null or rol not in ('direccion','coordinador','evaluador','candidato') then raise exception 'Expediente no autorizado' using errcode='42501';end if;
 if p_op in ('guardar','firmar','validar_portafolio','registrar_portafolio') then perform pg_advisory_xact_lock(hashtextextended(p_caso::text||':flujo',0));end if;
 if p_op in ('validar_portafolio','registrar_portafolio') then
 return ficha_priv.ce_portafolio_control(p_caso,p_datos,p_op='registrar_portafolio');
 elsif p_op='derechos' then
 return (select valor from ficha_priv.ce_digital_clave where clave='triptico_pdf');
 elsif p_op='catalogo' then
 if rol not in ('direccion','coordinador','evaluador') then raise exception 'Instrumento restringido' using errcode='42501';end if;
 return (select valor from ficha_priv.ce_digital_clave where clave='iec_catalogo_v2');
 elsif p_op='plantillas' then
 if rol not in ('direccion','coordinador','evaluador') then raise exception 'Acceso no autorizado' using errcode='42501';end if;
 return (select coalesce(jsonb_object_agg(clave,valor),'{}'::jsonb) from ficha_priv.ce_digital_clave where clave in ('triptico_pdf','caratula2_pdf','caratula3_pdf','contraportada_pdf'));
 elsif p_op='listar' then
 return coalesce((select jsonb_agg(to_jsonb(d)-'autor'-'caso'||jsonb_build_object('firmas',
   coalesce((select jsonb_agg(jsonb_build_object('rol',s.rol,'nombre',s.nombre_firmante,'fecha',s.fecha,'trazo',s.trazo,'huella',s.huella,'acuerdo',s.acuerdo)) from ficha_priv.ce_digital_firma s where s.documento=d.id),'[]'::jsonb))) from
  (select distinct on (v.tipo) v.* from ficha_priv.ce_digital_version v where v.caso=p_caso and (rol in ('direccion','coordinador') or (rol='evaluador' and v.tipo in ('diagnostico','plan','iec','cedula')) or (rol='candidato' and (v.tipo not in ('iec','cedula') or exists(select 1 from ficha_priv.ce_digital_firma firm where firm.documento=v.id and firm.rol in ('direccion','evaluador'))))) order by v.tipo,v.version desc) d),'[]'::jsonb);
 end if;
 if not registro.activo then raise exception 'Expediente suspendido' using errcode='42501'; end if;
 if p_op='guardar' then
 v_tipo:=p_datos->>'tipo';contenido:=p_datos->'contenido';
 if v_tipo is null or not ((rol='candidato' and v_tipo in ('ficha','diagnostico','ercep1','ercep2','ercep3','satisfaccion','ercep4')) or (rol in ('direccion','coordinador','evaluador') and v_tipo='plan') or (rol in ('direccion','evaluador') and v_tipo in ('iec','cedula'))) then raise exception 'Operación no autorizada' using errcode='42501';end if;
 -- The surveys follow their own procedural milestone, not merely the printed document order.
 foreach previo in array case v_tipo when 'diagnostico' then array['ficha'] when 'ercep1' then array['diagnostico'] when 'plan' then array['diagnostico','ercep1'] when 'ercep2' then array['plan'] when 'iec' then array['plan','ercep2'] when 'ercep3' then array['cedula'] when 'satisfaccion' then array['cedula','ercep3'] else array[]::text[] end loop
  select d.* into doc from ficha_priv.ce_digital_version d where d.caso=p_caso and d.tipo=previo order by d.version desc limit 1;
  if doc.id is null then raise exception 'Completa primero %',previo;end if;
  if previo='ficha' and (doc.contenido->>'acuse') is distinct from 'Sí' then raise exception 'Primero confirma la recepción del tríptico de derechos y obligaciones';end if;
  roles_requeridos:=case when previo='ficha' or (previo='diagnostico' and v_tipo='ercep1') then array['candidato'] when previo in ('diagnostico','plan','cedula') then array['candidato','responsable'] else array[]::text[] end;
  foreach firma_rol in array roles_requeridos loop
   if not exists(select 1 from ficha_priv.ce_digital_firma ff where ff.documento=doc.id and ff.huella=doc.huella and (ff.rol=firma_rol or (firma_rol='responsable' and ff.rol in ('direccion','evaluador')))) then raise exception 'Falta firma vigente de % en %',firma_rol,previo;end if;
  end loop;
 end loop;
 if contenido is null or jsonb_typeof(contenido)<>'object' or octet_length(contenido::text)>250000 then raise exception 'Contenido inválido';end if;
 if v_tipo not in ('iec','diagnostico') then
  if not (contenido ?& case v_tipo
   when 'ficha' then array['nombre','curp','nacimiento','nacionalidad','domicilio','telefono','correo','escolaridad','renap','derechos','acuse']
   when 'plan' then array['fecha','hora','sede','evaluador','diagnostico','capacitacion','alineacion','recursos','actividades','criterios','resultados']
   when 'cedula' then array['fecha','mejores','oportunidades','nocubiertos','recomendaciones','observaciones']
   when 'ercep1' then array['1','2','3','4','5','6','7']
   when 'ercep2' then array['1','2','3','4','5','6']
   when 'ercep3' then array['1','2','3','4','5','6','7','8']
   when 'ercep4' then array['1','2','3','4','5','6','7']
   when 'satisfaccion' then array['1','2','3','4','5','6','7','8'] end)
   or exists(select 1 from jsonb_each(contenido) j where jsonb_typeof(j.value)<>'string' or length(trim(j.value#>>'{}'))=0) then raise exception 'Completa los campos requeridos';end if;
 end if;
 -- Validate the fixed response choices again on the server; free text only where required.
 if v_tipo in ('ercep1','ercep2','ercep3','ercep4','satisfaccion') then
  if (select count(*) from jsonb_object_keys(contenido))<>(case v_tipo when 'ercep1' then 7 when 'ercep2' then 6 when 'ercep3' then 8 when 'ercep4' then 7 else 8 end) then raise exception 'Número de respuestas inválido';end if;
  for i in 1..(case v_tipo when 'ercep1' then 7 when 'ercep2' then 6 when 'ercep3' then 8 when 'ercep4' then 7 else 8 end) loop
   if not coalesce(case
    when v_tipo='ercep1' and i=6 then contenido->>i::text in ('Sí','No','Tomé capacitación porque no tenía conocimientos')
    when v_tipo='ercep2' and i=2 then contenido->>i::text in ('Sí','No','Decidí no tomarla')
    when v_tipo='ercep2' and i in (3,4,6) or v_tipo='ercep3' and i=8 then contenido->>i::text in ('Sí','No')
    when v_tipo='ercep4' and i=3 then contenido->>i::text in ('Físico','Digital','Ambos')
    when v_tipo='ercep4' and i=4 then contenido->>i::text in ('Sí','No','Tiene errores')
    when v_tipo='ercep4' and i=5 then contenido->>i::text in ('Sí','No','Otro')
    when v_tipo='ercep4' and i in (6,7) then length(trim(contenido->>i::text)) between 1 and 2000
    when v_tipo='satisfaccion' then contenido->>i::text in ('Totalmente en desacuerdo','Parcialmente en desacuerdo','De acuerdo','Muy de acuerdo')
    else contenido->>i::text ~ '^([1-9]|10)$' end,false) then raise exception 'Respuesta no válida en %: %',v_tipo,i;end if;
  end loop;
 end if;
 if v_tipo='ficha' and (contenido->>'renap' not in ('Sí','No') or contenido->>'derechos' not in ('Sí','No') or contenido->>'acuse' not in ('Sí','No')) then raise exception 'Selecciona las respuestas de la ficha';end if;
 if v_tipo='plan' and (contenido->>'capacitacion' not in ('Sí','No') or contenido->>'alineacion' not in ('Aceptó','No aceptó')) then raise exception 'Selecciona las respuestas del plan';end if;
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
 elsif v_tipo='plan' then
 select jsonb_build_object('diagnostico_id',d.id) into res from ficha_priv.ce_digital_version d where d.caso=p_caso and d.tipo='diagnostico' order by d.version desc limit 1;
 elsif v_tipo='iec' then
 if (select count(*) from jsonb_object_keys(contenido))<>123 or contenido->>'via100' not in ('Campo','Gabinete') or contenido->>'via100' is null then raise exception 'IEC incompleto';end if;
 for i in 1..122 loop
 if coalesce(contenido->i::text->>'valor','') not in ('SI','NO') then raise exception 'IEC incompleto';end if;
 end loop;
 select valor into v_clave from ficha_priv.ce_digital_clave where ce_digital_clave.clave='iec_pesos_v2';
 if v_clave is null or jsonb_array_length(v_clave)<>122 then raise exception 'Catálogo IEC no disponible';end if;
 select coalesce(sum(case when contenido->(z->>0)->>'valor'='SI' then greatest(0,(z->>3)::int) else least(0,(z->>3)::int) end),0) into puntos from jsonb_array_elements(v_clave) z;
 select coalesce(jsonb_agg(g),'[]'::jsonb) into fallas from (select z->>2 as g from jsonb_array_elements(v_clave) z group by z->>2 having not bool_or(contenido->(z->>0)->>'valor'='SI')) q;
 res:=jsonb_build_object('puntos',puntos/100.0,'umbral',98.76,'criterios_no_cubiertos',fallas,'juicio',case when puntos>=9876 and jsonb_array_length(fallas)=0 then 'COMPETENTE' else 'TODAVÍA NO COMPETENTE' end,'estado','Requiere firma y dictamen','plan_id',(select d.id from ficha_priv.ce_digital_version d where d.caso=p_caso and d.tipo='plan' order by d.version desc limit 1));
 elsif v_tipo='cedula' then
 select v.id,v.resultado into iec_doc,res from ficha_priv.ce_digital_version v where v.caso=p_caso and v.tipo='iec' order by v.version desc limit 1;
 if iec_doc is null or not exists(select 1 from ficha_priv.ce_digital_firma fi where fi.documento=iec_doc and fi.rol in ('direccion','evaluador')) then raise exception 'Primero firma el IEC aplicado';end if;
 res:=res||jsonb_build_object('iec_id',iec_doc);
 elsif v_tipo='ercep4' then
 if not exists(select 1 from ficha_priv.ce_ficha f where f.a=p_caso and f.tramite='Entregado') then raise exception 'La encuesta se habilita después de la entrega';end if;

 end if;
 h:=encode(sha256(convert_to(jsonb_build_object('caso',p_caso,'tipo',v_tipo,'version',coalesce(doc.version,0)+1,'contenido',contenido,'resultado',res)::text,'UTF8')),'hex');
 insert into ficha_priv.ce_digital_version(caso,tipo,version,contenido,resultado,huella,autor) values(p_caso,v_tipo,coalesce(doc.version,0)+1,contenido,res,h,v_uid) returning * into doc;
 return jsonb_build_object('id',doc.id,'version',doc.version,'huella',doc.huella,'resultado',doc.resultado);
 elsif p_op='firmar' then
 select * into doc from ficha_priv.ce_digital_version v where v.id=(p_datos->>'id')::uuid and v.caso=p_caso;
 if doc.id is null or not ((rol='candidato' and doc.tipo in ('ficha','diagnostico','plan','iec','cedula')) or (rol in ('direccion','evaluador') and doc.tipo in ('diagnostico','plan','iec','cedula'))) then raise exception 'Documento no autorizado para firma' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_caso::text||':'||doc.tipo,0));
 if exists(select 1 from ficha_priv.ce_digital_version v where v.caso=p_caso and v.tipo=doc.tipo and v.version>doc.version) then raise exception 'Firma la versión vigente';end if;
 if rol='candidato' and doc.tipo in ('iec','cedula') and not exists(select 1 from ficha_priv.ce_digital_firma fi where fi.documento=doc.id and fi.rol in ('direccion','evaluador')) then raise exception 'Primero firma el responsable de evaluación';end if;
 if doc.tipo='iec' and not exists(select 1 from ficha_priv.ce_evento e where e.a=p_caso and e.tipo='Evidencia') then raise exception 'Falta registrar evidencia de evaluación';end if;
 if doc.tipo='cedula' and not exists(select 1 from ficha_priv.ce_digital_version v where v.caso=p_caso and v.tipo='iec' and v.id=(doc.resultado->>'iec_id')::uuid and not exists(select 1 from ficha_priv.ce_digital_version newer where newer.caso=v.caso and newer.tipo='iec' and newer.version>v.version)) then raise exception 'La cédula no corresponde al IEC vigente';end if;
 if doc.tipo='cedula' and rol='candidato' then
  acuerdo:=p_datos->>'acuerdo';
  if acuerdo is null or acuerdo not in ('SI','NO') then raise exception 'Indica si estás de acuerdo con el juicio de evaluación y los comentarios';end if;
 elsif p_datos ? 'acuerdo' and p_datos->'acuerdo'<>'null'::jsonb then raise exception 'La respuesta de conformidad corresponde solo a la firma de la cédula por el candidato';end if;
 trazo:=p_datos->>'trazo';
 if p_datos->'consentimiento' is distinct from 'true'::jsonb or trazo is null or length(trazo) not between 100 and 250000 or trazo !~ '^data:image/png;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Firma o consentimiento inválido';end if;
 if substring(decode(split_part(trazo,',',2),'base64') from 1 for 8)<>decode('89504e470d0a1a0a','hex') then raise exception 'Firma inválida';end if;
 insert into ficha_priv.ce_digital_firma(documento,firmante,rol,nombre_firmante,huella,trazo,acuerdo) values(doc.id,v_uid,rol,case when rol='candidato' then registro.nombre else coalesce((select e.nombre from ficha_priv.ce_equipo e where e.uid=v_uid),(select p.nombre_completo from public.perfiles p where p.id=v_uid),'Dirección General') end,doc.huella,trazo,acuerdo);
 return jsonb_build_object('id',doc.id,'huella',doc.huella,'firma',true);
 end if;
 raise exception 'Operación inválida' using errcode='22023';
end $function$
;
CREATE OR REPLACE FUNCTION ficha_priv.ce_portafolio_control(p_caso uuid, p_datos jsonb, p_final boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
 u uuid:=auth.uid(); r text:=ficha_priv.ce_rol(p_caso);
 tipos text[]:=array['ficha','diagnostico','ercep1','plan','ercep2','iec','ercep3','cedula','satisfaccion'];
 t text; doc ficha_priv.ce_digital_version; docs jsonb:= '{}'::jsonb; anexos jsonb:=p_datos->'anexos'; item jsonb; e ficha_priv.ce_evento; grupo text;
 tiene_id boolean:=false; tiene_evidencia boolean:=false; historica boolean:=false; reporte boolean:=false; k uuid; ruta text; huella text;
begin
 if u is null or not exists(select 1 from auth.users au where au.id=u and au.email_confirmed_at is not null and au.deleted_at is null) or r not in ('direccion','coordinador') or not exists(select 1 from public.certificacion_accesos ca where ca.id=p_caso and ca.activo) then raise insufficient_privilege;end if;
 -- Same advisory lock as document saving and signing; establish a consistent manifest.
 foreach t in array tipos loop
  perform pg_advisory_xact_lock(hashtextextended(p_caso::text||':'||t,0));
  select * into doc from ficha_priv.ce_digital_version d where d.caso=p_caso and d.tipo=t order by d.version desc limit 1;
  if doc.id is null then raise exception 'Falta el documento %',t;end if;
  if t='ficha' and (doc.contenido->>'acuse') is distinct from 'Sí' then raise exception 'Falta el acuse de recepción del tríptico';end if;
  if t in ('ficha','diagnostico','plan','iec','cedula') and not exists(select 1 from ficha_priv.ce_digital_firma f where f.documento=doc.id and f.rol='candidato' and f.huella=doc.huella) then raise exception 'Falta firma vigente del candidato en %',t;end if;
  if t in ('diagnostico','plan','iec','cedula') and not exists(select 1 from ficha_priv.ce_digital_firma f where f.documento=doc.id and f.rol in ('direccion','evaluador') and f.huella=doc.huella) then raise exception 'Falta firma vigente del responsable en %',t;end if;
  if t='cedula' and not exists(select 1 from ficha_priv.ce_digital_firma f where f.documento=doc.id and f.rol='candidato' and f.huella=doc.huella and f.acuerdo in ('SI','NO')) then raise exception 'Falta respuesta de conformidad del candidato en la cédula';end if;
  docs:=docs||jsonb_build_object(t,doc.id);
 end loop;
 if not exists(select 1 from ficha_priv.ce_digital_version d where d.id=(docs->>'cedula')::uuid and d.resultado->>'iec_id'=docs->>'iec') then raise exception 'La cédula no corresponde al IEC vigente';end if;
 if not exists(select 1 from ficha_priv.ce_digital_version d where d.id=(docs->>'plan')::uuid and d.resultado->>'diagnostico_id'=docs->>'diagnostico') then raise exception 'El plan no corresponde al diagnóstico vigente';end if;
 if not exists(select 1 from ficha_priv.ce_digital_version d where d.id=(docs->>'iec')::uuid and d.resultado->>'plan_id'=docs->>'plan') then raise exception 'El IEC no corresponde al plan vigente';end if;
 if p_datos->'documentos' is distinct from docs then raise exception 'Las versiones cambiaron; vuelve a generar el portafolio';end if;
 if anexos is null or jsonb_typeof(anexos)<>'array' or jsonb_array_length(anexos)>100 then raise exception 'Anexos inválidos';end if;
 if (select count(distinct z->>'id') from jsonb_array_elements(anexos) z)<>jsonb_array_length(anexos) then raise exception 'Anexos repetidos';end if;
 for item in select value from jsonb_array_elements(anexos) loop
   grupo:=item->>'grupo';
   select * into e from ficha_priv.ce_evento ce where ce.id=(item->>'id')::uuid and ce.a=p_caso and ce.ruta is not null;
   if e.id is null or not coalesce(case grupo when 'identidad' then e.tipo in ('Identificación','Fotografía','Consentimiento','Aviso de privacidad','Contrato') when 'instrumento' then e.tipo='Instrumento' when 'complementaria' then e.tipo='Evidencia' when 'historica' then e.tipo='Evidencia' when 'reporte' then e.tipo in ('Evidencia','Documento firmado') else false end,false) then raise exception 'Anexo o clasificación no autorizada';end if;
   if not exists(select 1 from storage.objects o where o.bucket_id='centro-ec1136' and o.name=e.ruta and (o.metadata->>'size')::bigint>0) then raise exception 'Anexo no disponible en Storage';end if;
   if grupo='identidad' and e.tipo='Identificación' then tiene_id:=true;end if;
   if grupo in ('complementaria','historica') then tiene_evidencia:=true;end if;
   if grupo='historica' then historica:=true;end if;
   if grupo='reporte' then reporte:=true;end if;
 end loop;
 if not tiene_id then raise exception 'Falta identificación del candidato';end if;
 if not tiene_evidencia then raise exception 'Falta evidencia de evaluación en el portafolio';end if;
 if historica and not reporte then raise exception 'Falta reporte de comprobación de evidencia histórica';end if;
 if not p_final then return jsonb_build_object('validado',true,'documentos',docs);end if;
 k:=(p_datos->>'id')::uuid; huella:=p_datos->>'sha256'; ruta:=p_caso::text||'/'||k::text;
 if k is null or huella is null or huella !~ '^[0-9a-f]{64}$' then raise exception 'Falta identificador o huella del PDF';end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='centro-ec1136' and o.name=ruta and o.owner_id=u::text and o.metadata->>'mimetype'='application/pdf' and (o.metadata->>'size')::bigint between 1 and 52428800) then raise exception 'No se encontró el PDF autorizado';end if;
 insert into ficha_priv.ce_evento(id,a,autor,tipo,nota,ref,ruta,visible,notificar)
 values(k,p_caso,u,'Portafolio EC1136','Portafolio EC1136 generado · versiones '||docs::text,huella,ruta,false,false);
 return jsonb_build_object('registrado',true,'id',k,'documentos',docs);
end $function$
;
