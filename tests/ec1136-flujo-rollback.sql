-- Prueba administrativa EC1136 con usuarios y firmas ficticios. No envía correos ni escribe Storage. El bloque se revierte deliberadamente.
DO $prueba$
DECLARE
 c uuid:=gen_random_uuid(); e uuid:=gen_random_uuid(); k uuid:=gen_random_uuid(); x uuid:=gen_random_uuid(); caso uuid:=gen_random_uuid(); otro uuid:=gen_random_uuid();
 correo text; doc jsonb; contenido jsonb; t text; i int; sign text:='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAAAtCAIAAACIxtbuAAACXklEQVR4nO2b7XHDIAyGnV6X6CCdpHNmkgySMdIfvvMRhGR9YRvyPtcfydmAJF6EsNPb6/VaAGjxdbYB4LpAHIAF4gAsEAdggTgAC8QBWCAOwAJxABaIA7AcJ46f37/177ARg6ymDmRwOh5xfEK8SmV8gr9NbtZ3K2Wkno+7o5Wp4fFwUriyzZ2wZY7p15Dg4PS+UwzioNFRxmu7bVt8Fww0rYeej3uVLS5odle04pg7LtS7TRYfuJtsqMQRqRho2kghq1TUJIzy69yLpGJfHE1luDeIlJ2lOkq4uxIShqnVrOyII3jKSE8bnBQcE7abMKqrweF8Vh0JHVo6ysrK0Ew8d49PNJrA+Za+0oyuB3K3VYmDViOy4tAEQp5j4apVHELgrDENzkEPfeyKvrcKuYG+Ne3Prdjl6Vw/l/esnwVFNvtR8nzcq7HcwZHtoR4tsYlwPNxrZA69MiK5QemwSaaJCUYmqxTT9NCcVHfGNTWvxWF1211V6G/QG9NsRemxFxxQtShVkvj4/00cDtObc2zNCulbgH5bjWB6zZS4U5tONJGB3mqOckM9sc6Ix7GqDNz96EcRio/0Am73WVGWp+2aI/IMVC8vzTuXoJ+rL5Gycbf/8qv8LLXfeuvkoPmVPcUtjurmUw76cag+BnWE0j7KunHvSpc6PJugh9vy0hkWpZGQOZZYCp1jnY0rboHkzLHiDs24Md3yx7guULqIw8RWqYwe1tHtp+RsK0u3322AE8H/rQCWtMwB5gOZA7BAHIAF4gAsEAdggTgAC8QBWCAOwAJxABaIA7BAHIDlHz6lntji3XEHAAAAAElFTkSuQmCC'; pasos text[]:=array[]::text[]; vals jsonb; ids jsonb; bad boolean; 
BEGIN
 BEGIN
  INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES
    (c,'prueba-ec1136-'||c||'@example.invalid',now(),'{"portal":"ec1136"}'),
    (e,'prueba-ec1136-'||e||'@example.invalid',now(),'{"portal":"ec1136"}'),
    (k,'prueba-ec1136-'||k||'@example.invalid',now(),'{"portal":"ec1136"}'),
    (x,'prueba-ec1136-'||x||'@example.invalid',now(),'{"portal":"ec1136"}');
  INSERT INTO public.certificacion_accesos(id,correo,nombre,etapa,autorizado_por) VALUES (caso,'prueba-ec1136-'||c||'@example.invalid','CANDIDATO FICTICIO','evaluacion',k),(otro,'prueba-ec1136-'||x||'@example.invalid','EXTERNO FICTICIO','evaluacion',k);
  INSERT INTO ficha_priv.ce_equipo VALUES(e,'evaluador','EVALUADOR FICTICIO'),(k,'coordinador','COORDINADOR FICTICIO');
  INSERT INTO ficha_priv.ce_ficha(a,evaluador) VALUES(caso,e);
  INSERT INTO ficha_priv.ce_evento(id,a,autor,tipo,nota,visible,notificar) VALUES(gen_random_uuid(),caso,e,'Evidencia','EVIDENCIA FICTICIA; sin archivo',false,false);
  EXECUTE 'set local role authenticated';
  PERFORM set_config('request.jwt.claim.sub',c::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true);
  bad:=false; BEGIN PERFORM public.ce_expediente_digital('listar',otro,'{}'); EXCEPTION WHEN insufficient_privilege THEN bad:=true; END; IF NOT bad THEN RAISE EXCEPTION 'Fallo: acceso ajeno';END IF;
  bad:=false; BEGIN PERFORM public.ce_expediente_digital('catalogo',caso,'{}'); EXCEPTION WHEN insufficient_privilege THEN bad:=true;END;IF NOT bad THEN RAISE EXCEPTION 'Fallo: candidato ve catálogo reservado';END IF;
  bad:=false; BEGIN PERFORM public.ce_expediente_digital('guardar',caso,'{"tipo":"diagnostico","contenido":{}}'); EXCEPTION WHEN raise_exception THEN bad:=true;END;IF NOT bad THEN RAISE EXCEPTION 'Fallo: omisión ficha';END IF;
  IF NOT ficha_priv.ce_archivo_huerfano(caso::text||'/'||gen_random_uuid()::text) OR ficha_priv.ce_archivo_huerfano(otro::text||'/'||gen_random_uuid()::text) THEN RAISE EXCEPTION 'Falló control de cargas temporales';END IF;
  pasos:=array_append(pasos,'acceso ajeno, catálogo y salto de etapa bloqueados; limpieza de carga propia autorizada');
  contenido:=jsonb_build_object('nombre','CANDIDATO FICTICIO','curp','PRUEBA SIN CURP REAL','nacimiento','2000-01-01','nacionalidad','Prueba','domicilio','Prueba','telefono','0000000000','correo','prueba@example.invalid','escolaridad','Prueba','renap','No','derechos','Sí','acuse','Sí');
  doc:=public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','ficha','contenido',jsonb_set(contenido,'{acuse}','"No"')));
  PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true));
  bad:=false;BEGIN PERFORM public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','diagnostico','contenido',(select jsonb_object_agg(j::text,case when j<=15 then 'A' when j<=25 then 'V' else 'SI' end) from generate_series(1,30) j)));EXCEPTION WHEN raise_exception THEN bad:=true;END;IF NOT bad THEN RAISE EXCEPTION 'Diagnóstico sin acuse';END IF;
  doc:=public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','ficha','contenido',contenido,'anterior',doc->>'id'));
  PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true));
  contenido:=(select jsonb_object_agg(j::text,case when j<=15 then 'A' when j<=25 then 'V' else 'SI' end) from generate_series(1,30) j);
  doc:=public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','diagnostico','contenido',contenido)); IF doc->'resultado'->>'aciertos' is null THEN RAISE EXCEPTION 'Falta diagnóstico';END IF;
  PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true));
  contenido:=(select jsonb_object_agg(j::text,'10') from generate_series(1,7) j);
  bad:=false; BEGIN PERFORM public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','ercep1','contenido',contenido)); EXCEPTION WHEN raise_exception THEN bad:=true;END;IF NOT bad THEN RAISE EXCEPTION 'ERCEP1 admite respuesta inválida';END IF;
  contenido:=jsonb_set(contenido,'{6}','"No"');
  PERFORM public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','ercep1','contenido',contenido));
  PERFORM set_config('request.jwt.claim.sub',e::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',e,'role','authenticated')::text,true);
  PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true));
  contenido:=jsonb_build_object('fecha','2026-12-15','hora','12:00','sede','Prueba','evaluador','EVALUADOR FICTICIO','diagnostico','Prueba','capacitacion','No','alineacion','Aceptó','recursos','Prueba','actividades','Prueba','criterios','98.76','resultados','Prueba');
  doc:=public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','plan','contenido',contenido));
  PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true));
  PERFORM set_config('request.jwt.claim.sub',c::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true);
  PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true));
  contenido:='{"1":"10","2":"Sí","3":"Sí","4":"Sí","5":"10","6":"Sí"}'::jsonb;
  PERFORM public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','ercep2','contenido',contenido));
  pasos:=array_append(pasos,'ficha, diagnóstico, ERCEP1, plan y ERCEP2 con firmas');
  PERFORM set_config('request.jwt.claim.sub',e::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',e,'role','authenticated')::text,true);
  contenido:=(select jsonb_object_agg(j::text,jsonb_build_object('valor','SI','nota','FICTICIO')) from generate_series(1,122) j)||'{"via100":"Campo"}';
  doc:=public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','iec','contenido',contenido));
  IF (doc->'resultado'->>'puntos')::numeric<>100.18 OR doc->'resultado'->>'juicio'<>'COMPETENTE' THEN RAISE EXCEPTION 'Fallo puntaje máximo';END IF;
  vals:=jsonb_set(contenido,'{100,valor}','"NO"');
  doc:=public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','iec','anterior',doc->>'id','contenido',vals));
  IF (doc->'resultado'->>'puntos')::numeric<>98.26 OR doc->'resultado'->>'juicio'<>'TODAVÍA NO COMPETENTE' THEN RAISE EXCEPTION 'Fallo puntaje insuficiente';END IF;
  vals:=jsonb_set(contenido,'{1,valor}','"NO"');
  doc:=public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','iec','anterior',doc->>'id','contenido',vals));
  IF (doc->'resultado'->>'puntos')::numeric<>99.48 OR doc->'resultado'->>'juicio'<>'TODAVÍA NO COMPETENTE' THEN RAISE EXCEPTION 'Fallo criterio omitido';END IF;
  doc:=public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','iec','anterior',doc->>'id','contenido',contenido));
  PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true));
  PERFORM set_config('request.jwt.claim.sub',c::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true);
  PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true));
  pasos:=array_append(pasos,'100.18 competente; 98.26 insuficiente; 99.48 criterio omitido no competente');
  PERFORM set_config('request.jwt.claim.sub',e::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',e,'role','authenticated')::text,true);
  contenido:=jsonb_build_object('fecha','2026-12-15','mejores','FICTICIO','oportunidades','FICTICIO','nocubiertos','Ninguno','recomendaciones','FICTICIO','observaciones','FICTICIO');
  doc:=public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','cedula','contenido',contenido));
  PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true));
  PERFORM set_config('request.jwt.claim.sub',c::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',c,'role','authenticated')::text,true);
  bad:=false; BEGIN PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true)); EXCEPTION WHEN raise_exception THEN bad:=true;END; IF NOT bad THEN RAISE EXCEPTION 'Fallo conformidad omitida';END IF;
  PERFORM public.ce_expediente_digital('firmar',caso,jsonb_build_object('id',doc->>'id','trazo',sign,'consentimiento',true,'acuerdo','NO'));
  vals:=public.ce_expediente_digital('listar',caso,'{}');if not exists(select 1 from jsonb_array_elements(vals) d cross join lateral jsonb_array_elements(d->'firmas') f where d->>'tipo'='cedula' and f->>'rol'='candidato' and f->>'acuerdo'='NO') then raise exception 'Fallo registro de inconformidad'; end if;
  pasos:=array_append(pasos,'respuesta de conformidad requerida; NO aceptado y registrado');
  contenido:=(select jsonb_object_agg(j::text,case when j=8 then 'Sí' else '10' end) from generate_series(1,8) j);
  PERFORM public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','ercep3','contenido',contenido));
  bad:=false;BEGIN PERFORM public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','satisfaccion','contenido',contenido));EXCEPTION WHEN raise_exception THEN bad:=true;END;IF NOT bad THEN RAISE EXCEPTION 'Satisfacción admite respuesta inválida';END IF;
  contenido:=(select jsonb_object_agg(j::text,'Muy de acuerdo') from generate_series(1,8) j);
  PERFORM public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','satisfaccion','contenido',contenido));
  bad:=false;BEGIN PERFORM public.ce_expediente_digital('guardar',caso,jsonb_build_object('tipo','ercep4','contenido',(select jsonb_object_agg(j::text,'10') from generate_series(1,7) j)));EXCEPTION WHEN raise_exception THEN bad:=true;END;IF NOT bad THEN RAISE EXCEPTION 'Fallo ERCEP4 prematuro';END IF;
  PERFORM set_config('request.jwt.claim.sub',k::text,true);PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',k,'role','authenticated')::text,true);
  vals:=public.ce_expediente_digital('listar',caso,'{}');IF jsonb_array_length(vals)<>9 THEN RAISE EXCEPTION 'Documentos esperados 9: %',jsonb_array_length(vals);END IF;
  ids:=(select jsonb_object_agg(d->>'tipo',d->>'id') from jsonb_array_elements(vals) d);
  bad:=false;BEGIN PERFORM public.ce_expediente_digital('validar_portafolio',caso,jsonb_build_object('documentos',ids,'anexos','[]'::jsonb));EXCEPTION WHEN raise_exception THEN bad:=true;END;IF NOT bad THEN RAISE EXCEPTION 'Fallo: permite portafolio sin identificación';END IF;
  pasos:=array_append(pasos,'9 documentos, cédula y firmas; ERCEP4 prematuro y cierre sin anexos bloqueados');
  RAISE EXCEPTION SQLSTATE 'PT111' USING MESSAGE='ROLLBACK PROGRAMADO';
 EXCEPTION WHEN SQLSTATE 'PT111' THEN
  PERFORM set_config('drakon.prueba_resultado',array_to_string(pasos,' | '),true);
 END;
END $prueba$;
select current_setting('drakon.prueba_resultado',true) as resultado, (select count(*) from auth.users where email like 'prueba-ec1136-%@example.invalid') as usuarios_residuales;
