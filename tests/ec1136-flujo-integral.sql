-- Execute manually; simulated actors and test rows are reverted.
begin;
do $test$
declare dg uuid; ca uuid:=gen_random_uuid(); ev uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid(); c uuid; c2 uuid; x jsonb; v jsonb; plan uuid; diag uuid; iec uuid; cedula uuid; ficha uuid; trazo text:='data:image/png;base64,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'; typ text; n int; ruta text; k uuid:=gen_random_uuid();
begin
 select perfil_id into dg from partners.autorizaciones_dg limit 1;
 if dg is null then raise exception 'Sin DG';end if;
 insert into auth.users(id,email,email_confirmed_at,role,aud,raw_user_meta_data) values
 (ca,'candidato-test-'||ca||'@example.invalid',now(),'authenticated','authenticated','{"portal":"ec1136"}'),
 (ev,'evaluador-test-'||ev||'@example.invalid',now(),'authenticated','authenticated','{"portal":"ec1136"}'),
 (outsider,'externo-test-'||outsider||'@example.invalid',now(),'authenticated','authenticated','{"portal":"ec1136"}');
 insert into ficha_priv.ce_equipo(uid,rol,nombre) values(ev,'evaluador','EVALUADOR FICTICIO');
 insert into public.certificacion_accesos(correo,nombre,etapa,activo,autorizado_por) values('candidato-test-'||ca||'@example.invalid','CANDIDATO FICTICIO','alineacion',true,dg) returning id into c;
 insert into public.certificacion_accesos(correo,nombre,etapa,activo,autorizado_por) values('externo-test-'||outsider||'@example.invalid','OTRO EXPEDIENTE FICTICIO','evaluacion',true,dg) returning id into c2;
 select jsonb_object_agg(a.i::text,a.v) into v from ficha_priv.ce_digital_clave k cross join lateral jsonb_array_elements_text(k.valor) with ordinality a(v,i) where k.clave='diagnostico_cecaeml_v1';
 perform set_config('request.jwt.claim.sub',dg::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',dg,'role','authenticated')::text,true);execute 'set local role authenticated';
 perform public.centro_ec('agenda',c,jsonb_build_object('id',gen_random_uuid(),'evaluador',ev,'cita','2026-12-16T09:00','sede','SEDE FICTICIA','nota','Plan simulado'));
 perform public.centro_ec('etapa',c,jsonb_build_object('etapa','evaluacion'));
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',ca::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',ca,'role','authenticated')::text,true);execute 'set local role authenticated';
 begin perform public.ce_expediente_digital('listar',c2,'{}');raise exception 'Acceso cruzado permitido';exception when insufficient_privilege then null;end;
 begin perform public.ce_expediente_digital('catalogo',c,'{}');raise exception 'Catálogo restringido expuesto';exception when insufficient_privilege then null;end;
 x:=public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo','ficha','contenido',jsonb_build_object('nombre','CANDIDATO FICTICIO','curp','FICTICIO','nacimiento','2000-01-01','nacionalidad','Mexicana','domicilio','Prueba','telefono','0000000000','correo','prueba@example.invalid','escolaridad','Prueba','renap','No','derechos','Sí')));ficha:=(x->>'id')::uuid;
 perform public.ce_expediente_digital('firmar',c,jsonb_build_object('id',ficha,'trazo',trazo,'consentimiento',true)); begin perform public.ce_expediente_digital('validar_portafolio',c,'{}'); raise exception 'Candidato pudo validar portafolio'; exception when insufficient_privilege then null; end;
 x:=public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo','diagnostico','contenido',v));diag:=(x->>'id')::uuid;if x->'resultado'->>'aciertos'<>'30' then raise exception 'Diagnóstico incorrecto';end if;
 perform public.ce_expediente_digital('firmar',c,jsonb_build_object('id',diag,'trazo',trazo,'consentimiento',true));
 select jsonb_object_agg(i::text,'Prueba'::text) into v from generate_series(1,7) i;
 perform public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo','ercep1','contenido',v));
 select jsonb_object_agg(i::text,'Prueba'::text) into v from generate_series(1,6) i;
 begin perform public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo','ercep2','contenido',v));raise exception 'ERCEP2 prematura';exception when others then if sqlerrm not like 'Completa primero%' then raise;end if;end;
 select jsonb_object_agg(i::text,'Prueba'::text) into v from generate_series(1,7) i;
 begin perform public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo','ercep4','contenido',v));raise exception 'ERCEP4 prematura';exception when others then if sqlerrm not like 'La encuesta se habilita%' then raise;end if;end;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',ev::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',ev,'role','authenticated')::text,true);execute 'set local role authenticated';
 begin perform public.ce_expediente_digital('listar',c2,'{}');raise exception 'Evaluador cruzado';exception when insufficient_privilege then null;end;
 if exists(select 1 from jsonb_array_elements(public.ce_expediente_digital('listar',c,'{}')) d where d->>'tipo'='ficha') then raise exception 'Ficha privada expuesta al evaluador';end if;
 perform public.ce_expediente_digital('firmar',c,jsonb_build_object('id',diag,'trazo',trazo,'consentimiento',true));
 x:=public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo','plan','contenido',jsonb_build_object('fecha','2026-12-16','hora','09:00','sede','Prueba','evaluador','Evaluador ficticio','diagnostico','30/30','capacitacion','No','alineacion','Aceptó','recursos','Prueba','actividades','Prueba','criterios','98.76','resultados','Prueba')));plan:=(x->>'id')::uuid;
 perform public.ce_expediente_digital('firmar',c,jsonb_build_object('id',plan,'trazo',trazo,'consentimiento',true));
 execute 'reset role';perform set_config('request.jwt.claim.sub',ca::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',ca,'role','authenticated')::text,true);execute 'set local role authenticated';
 perform public.ce_expediente_digital('firmar',c,jsonb_build_object('id',plan,'trazo',trazo,'consentimiento',true));
 select jsonb_object_agg(i::text,'Prueba'::text) into v from generate_series(1,6) i;
 perform public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo','ercep2','contenido',v));
 execute 'reset role';perform set_config('request.jwt.claim.sub',ev::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',ev,'role','authenticated')::text,true);execute 'set local role authenticated';
 select jsonb_object_agg(i::text,jsonb_build_object('valor','SI','nota','Simulación'))||'{"via100":"Campo"}'::jsonb into v from generate_series(1,122) i;
 x:=public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo','iec','contenido',v));iec:=(x->>'id')::uuid;
 if (x->'resultado'->>'puntos')::numeric<>100.18 or x->'resultado'->>'juicio'<>'COMPETENTE' then raise exception 'Puntaje IEC erróneo';end if;
 begin perform public.ce_expediente_digital('firmar',c,jsonb_build_object('id',iec,'trazo',trazo,'consentimiento',true));raise exception 'Firma sin evidencia permitida';exception when others then if sqlerrm not like 'Falta registrar evidencia%' then raise;end if;end;
 execute 'reset role';
 insert into ficha_priv.ce_evento(id,a,autor,tipo,nota,visible) values(gen_random_uuid(),c,ev,'Evidencia','SIMULACIÓN - SIN ARCHIVO REAL',true);
 perform set_config('request.jwt.claim.sub',ev::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',ev,'role','authenticated')::text,true);execute 'set local role authenticated';
 perform public.ce_expediente_digital('firmar',c,jsonb_build_object('id',iec,'trazo',trazo,'consentimiento',true));
 x:=public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo','cedula','contenido',jsonb_build_object('fecha','2026-12-16','mejores','Prueba','oportunidades','Prueba','nocubiertos','Ninguno','recomendaciones','Prueba','observaciones','Prueba')));cedula:=(x->>'id')::uuid;
 if x->'resultado'->>'iec_id'<>iec::text then raise exception 'Cédula no vinculada';end if;
 perform public.ce_expediente_digital('firmar',c,jsonb_build_object('id',cedula,'trazo',trazo,'consentimiento',true));
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',ca::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',ca,'role','authenticated')::text,true);execute 'set local role authenticated';
 foreach ficha in array array[iec,cedula] loop perform public.ce_expediente_digital('firmar',c,jsonb_build_object('id',ficha,'trazo',trazo,'consentimiento',true));end loop;
 for typ,n in select * from (values('ercep3',8),('satisfaccion',8)) x(t,n) loop
 select jsonb_object_agg(i::text,'Prueba'::text) into v from generate_series(1,n) i;
 perform public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo',typ,'contenido',v));
 end loop;
 if jsonb_array_length(public.ce_expediente_digital('listar',c,'{}'))<>9 then raise exception 'Documentos incompletos';end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',dg::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',dg,'role','authenticated')::text,true);execute 'set local role authenticated';
 if jsonb_array_length(public.ce_expediente_digital('listar',c,'{}'))<>9 then raise exception 'DG no ve expediente';end if;
 begin perform public.ce_expediente_digital('validar_portafolio',c,jsonb_build_object('documentos','{}'::jsonb,'anexos','[]'::jsonb));raise exception 'Manifest incompleto permitido';exception when others then if sqlerrm not like 'Las versiones cambiaron%' then raise;end if;end;
 select jsonb_object_agg(d->>'tipo',d->>'id') into v from jsonb_array_elements(public.ce_expediente_digital('listar',c,'{}')) d;
 begin perform public.ce_expediente_digital('validar_portafolio',c,jsonb_build_object('documentos',v,'anexos','[]'::jsonb));raise exception 'Portafolio sin identificación permitido';exception when others then if sqlerrm not like 'Falta identificación%' then raise;end if;end;
 if not ficha_priv.ce_archivo_huerfano(c::text||'/'||gen_random_uuid()::text) then raise exception 'Limpieza de huérfano denegada';end if;
 
 begin perform public.centro_ec('archivo',c,jsonb_build_object('id',k,'tipo','Documento firmado','nota','Prueba sin archivo'));raise exception 'Registro sin archivo permitido';exception when others then if sqlerrm not like 'No se encontró el archivo%' then raise;end if;end;
 begin perform public.centro_ec('tramite',c,jsonb_build_object('id',gen_random_uuid(),'nota','Entregado','ref','FOLIO-FICTICIO'));raise exception 'Entrega sin certificado permitida';exception when others then if sqlerrm not like 'Falta certificado%' then raise;end if;end;
 execute 'reset role';
 insert into ficha_priv.ce_evento(id,a,autor,tipo,nota,visible) values(gen_random_uuid(),c,dg,'Certificado','SIMULACIÓN - NO ES CERTIFICADO REAL',true);
 perform set_config('request.jwt.claim.sub',dg::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',dg,'role','authenticated')::text,true);execute 'set local role authenticated';
 perform public.centro_ec('tramite',c,jsonb_build_object('id',gen_random_uuid(),'nota','Entregado','ref','FOLIO-FICTICIO'));
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',ca::text,true);perform set_config('request.jwt.claims',jsonb_build_object('sub',ca,'role','authenticated')::text,true);execute 'set local role authenticated';
 select jsonb_object_agg(i::text,'Prueba'::text) into v from generate_series(1,7) i;
 perform public.ce_expediente_digital('guardar',c,jsonb_build_object('tipo','ercep4','contenido',v));
 if jsonb_array_length(public.ce_expediente_digital('listar',c,'{}'))<>10 then raise exception 'ERCEP4 no registrada';end if;
 execute 'reset role';
 if (select count(*) from ficha_priv.ce_digital_firma f join ficha_priv.ce_digital_version d on d.id=f.documento where d.caso=c)<>9 then raise exception 'Firmas esperadas 9';end if;
end $test$;
select 'OK: tres perfiles autenticados simulados, 10 documentos, 9 firmas, 30/30, 100.18, permisos cruzados, ERCEP4 y entrega, archivo ausente rechazado' as prueba; rollback;