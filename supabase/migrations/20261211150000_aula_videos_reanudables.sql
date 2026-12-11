-- Requiere que el límite global de Storage sea de al menos 512 MiB.
BEGIN;
ALTER TABLE public.aula_materiales
 DROP CONSTRAINT aula_materiales_check1,
 ADD CONSTRAINT aula_materiales_check1 CHECK ((((formato = 'archivo'::text) AND ((bytes >= 1) AND (bytes <= CASE WHEN mime IN ('video/mp4','video/webm') THEN 536870912 ELSE 26214400 END)) AND (ruta IS NOT NULL) AND (mime = ANY (ARRAY['application/pdf'::text, 'image/jpeg'::text, 'image/png'::text, 'image/webp'::text, 'video/mp4'::text, 'video/webm'::text, 'audio/mpeg'::text, 'audio/mp4'::text])) AND (enlace IS NULL)) OR ((formato = 'enlace'::text) AND (bytes IS NULL) AND (ruta IS NULL) AND (mime IS NULL) AND (enlace ~ '^https://[^[:space:]@]+$'::text) AND (length(enlace) <= 2000))));

CREATE OR REPLACE FUNCTION aula_priv.reservar_material(p_id uuid, p_modulo smallint, p_sesion smallint, p_titulo text, p_descripcion text, p_formato text, p_mime text, p_bytes bigint, p_enlace text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare previo public.aula_materiales; nuevo public.aula_materiales;ext text;
begin
 if not aula_priv.es_personal() then raise exception 'Solo instructor autorizado o DG agrega material' using errcode='42501';end if;
 if p_id is null or p_modulo is null or p_modulo not between 1 and 8 or (p_sesion is not null and (p_sesion not between 1 and 64 or ((p_sesion-1)/8)+1<>p_modulo)) or length(btrim(coalesce(p_titulo,''))) not between 3 and 150 or length(coalesce(p_descripcion,''))>1500 or p_formato is null or p_formato not in ('archivo','enlace') then raise exception 'Datos del material no válidos' using errcode='22023';end if;
 if p_formato='archivo' then
  if p_bytes is null or p_bytes not between 1 and (case when p_mime in ('video/mp4','video/webm') then 536870912 else 26214400 end) or p_mime is null or p_mime not in ('application/pdf','image/jpeg','image/png','image/webp','video/mp4','video/webm','audio/mpeg','audio/mp4') or p_enlace is not null then raise exception 'Archivo no permitido o superior al límite del formato' using errcode='22023';end if;
 else if p_bytes is not null or p_mime is not null or p_enlace is null or p_enlace !~ '^https://[^[:space:]@]+$' or length(p_enlace)>2000 then raise exception 'Revisa el enlace HTTPS' using errcode='22023';end if;end if;
 -- Cuota reservada por curso: 9 GiB; los archivados siguen contando porque se conservan.
 perform pg_advisory_xact_lock(hashtextextended('aula_materiales_cuota',0));
 select * into previo from public.aula_materiales where id=p_id;
 if found then
  if previo.creado_por=auth.uid() and previo.modulo=p_modulo and previo.sesion is not distinct from p_sesion and previo.titulo=btrim(p_titulo) and previo.descripcion=coalesce(p_descripcion,'') and previo.formato=p_formato and previo.mime is not distinct from p_mime and previo.bytes is not distinct from p_bytes and previo.enlace is not distinct from p_enlace then return to_jsonb(previo);end if;
  raise exception 'El identificador conserva otro material' using errcode='23505';
 end if;
 if (select count(*) from public.aula_materiales where creado_por=auth.uid() and creado_en>clock_timestamp()-interval '1 minute')>=10 then raise exception 'Espera un momento antes de agregar otro material' using errcode='54000';end if;
 if coalesce((select sum(bytes) from public.aula_materiales),0)+coalesce(p_bytes,0)>9663676416 then raise exception 'Se alcanzó la capacidad reservada del curso' using errcode='54000';end if;
 ext:=case p_mime when 'application/pdf' then 'pdf' when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' when 'video/mp4' then 'mp4' when 'video/webm' then 'webm' when 'audio/mpeg' then 'mp3' when 'audio/mp4' then 'm4a' end;
 insert into public.aula_materiales(id,modulo,sesion,titulo,descripcion,formato,mime,bytes,ruta,enlace,estado,creado_por) values(p_id,p_modulo,p_sesion,btrim(p_titulo),coalesce(p_descripcion,''),p_formato,p_mime,p_bytes,case when p_formato='archivo' then auth.uid()::text||'/'||p_id::text||'/recurso.'||ext end,p_enlace,case when p_formato='archivo' then 'subiendo' else 'borrador' end,auth.uid()) returning * into nuevo;
 return to_jsonb(nuevo);
end $function$;

UPDATE storage.buckets
SET file_size_limit = 536870912
WHERE id = 'aula-recursos';
COMMIT;
