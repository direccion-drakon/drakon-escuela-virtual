-- Reversión manual, solo con aprobación. No elimina videos.
BEGIN;
LOCK TABLE public.aula_materiales IN ACCESS EXCLUSIVE MODE;
DO $$
DECLARE d text; c text;
BEGIN
 IF EXISTS (SELECT 1 FROM public.aula_materiales WHERE bytes>26214400) THEN
  RAISE EXCEPTION 'Existen materiales grandes; revertir solo frontend y conservar límites de lectura/registro hasta resolverlos';
 END IF;
 SELECT pg_get_functiondef('aula_priv.reservar_material(uuid,smallint,smallint,text,text,text,text,bigint,text)'::regprocedure) INTO d;
 IF position('524288000' in d)=0 THEN RAISE EXCEPTION 'Función inesperada'; END IF;
 EXECUTE replace(replace(d,'p_bytes not between 1 and (case when p_mime in (''video/mp4'',''video/webm'') then 524288000 else 26214400 end)','p_bytes not between 1 and 26214400'),'Archivo no permitido o superior al límite por formato','Archivo no permitido o mayor de 25 MB');
 IF EXISTS (SELECT 1 FROM pg_proc WHERE oid='aula_priv.reservar_material(uuid,smallint,smallint,text,text,text,text,bigint,text)'::regprocedure AND pg_get_functiondef(oid) LIKE '%524288000%') THEN RAISE EXCEPTION 'Reversión de función incompleta'; END IF;
 ALTER TABLE public.aula_materiales DROP CONSTRAINT aula_materiales_check1;
 ALTER TABLE public.aula_materiales ADD CONSTRAINT aula_materiales_check1 CHECK ((formato='archivo' AND bytes BETWEEN 1 AND 26214400 AND ruta IS NOT NULL AND mime IN ('application/pdf','image/jpeg','image/png','image/webp','video/mp4','video/webm','audio/mpeg','audio/mp4') AND enlace IS NULL) OR (formato='enlace' AND bytes IS NULL AND ruta IS NULL AND mime IS NULL AND enlace ~ '^https://[^[:space:]@]+$' AND length(enlace)<=2000));
END $$;
UPDATE storage.buckets SET file_size_limit=26214400 WHERE id='aula-recursos' AND NOT public AND file_size_limit=524288000;
COMMIT;
