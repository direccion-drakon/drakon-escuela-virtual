-- Candidato manual. NO ejecutar antes de aprobación y verificación del límite global.
BEGIN;
DO $$
DECLARE d text; c text;
BEGIN
 SELECT pg_get_functiondef('aula_priv.reservar_material(uuid,smallint,smallint,text,text,text,text,bigint,text)'::regprocedure) INTO d;
 IF position('p_bytes not between 1 and 26214400' in d)=0 THEN RAISE EXCEPTION 'Definición inesperada'; END IF;
 SELECT pg_get_constraintdef(oid) INTO c FROM pg_constraint WHERE conrelid='public.aula_materiales'::regclass AND conname='aula_materiales_check1';
 IF c IS NULL OR position('bytes <= 26214400' in c)=0 THEN RAISE EXCEPTION 'Restricción inesperada'; END IF;
 EXECUTE replace(replace(d,'p_bytes not between 1 and 26214400','p_bytes not between 1 and (case when p_mime in (''video/mp4'',''video/webm'') then 524288000 else 26214400 end)'), 'Archivo no permitido o mayor de 25 MB','Archivo no permitido o superior al límite por formato');
 EXECUTE 'ALTER TABLE public.aula_materiales DROP CONSTRAINT aula_materiales_check1';
 EXECUTE 'ALTER TABLE public.aula_materiales ADD CONSTRAINT aula_materiales_check1 ' || replace(c,'bytes <= 26214400','bytes <= (case when mime in (''video/mp4'',''video/webm'') then 524288000 else 26214400 end)');
END $$;
UPDATE storage.buckets SET file_size_limit=524288000 WHERE id='aula-recursos' AND public=false AND file_size_limit=26214400;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='aula-recursos' AND NOT public AND file_size_limit=524288000) THEN RAISE EXCEPTION 'Bucket inesperado'; END IF;
END $$;
COMMIT;
