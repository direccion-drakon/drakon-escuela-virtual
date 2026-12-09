begin;
create sequence if not exists aula_priv.constancia_folio_seq;
create table if not exists aula_priv.constancias_emitidas (
 id uuid primary key default gen_random_uuid(),
 borrador_id uuid not null unique references public.aula_constancias_borrador(id),
 alumno_id uuid not null,
 folio text not null unique,
 nombre text not null,
 periodo text not null,
 instructor text not null,
 emitido_en timestamptz not null default now(),
 prueba boolean not null
);
alter table aula_priv.constancias_emitidas enable row level security;
revoke all on aula_priv.constancias_emitidas from public, anon, authenticated;

create or replace function public.aula_emitir_constancia(p_borrador uuid,p_periodo text,p_instructor text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare b public.aula_constancias_borrador; e aula_priv.constancias_emitidas; s jsonb; prueba boolean; numero text;
begin
 if not aula_priv.es_dg() then raise exception 'Solo Dirección General puede emitir' using errcode='42501'; end if;
 if not aula_priv.habilitado() then raise exception 'Aula deshabilitada' using errcode='55000'; end if;
 if coalesce(length(btrim(p_periodo)),0) not between 3 and 90 or coalesce(length(btrim(p_instructor)),0) not between 3 and 90 then
  raise exception 'Captura el periodo y el nombre del instructor responsable' using errcode='23514';
 end if;
 select * into b from public.aula_constancias_borrador where id=p_borrador;
 if not found then raise exception 'Borrador inexistente' using errcode='23514'; end if;
 perform pg_advisory_xact_lock(hashtextextended(b.alumno_id::text,0));
 s:=aula_priv.estado_base(b.alumno_id);
 if b.base is distinct from s->'modulos' or jsonb_array_length(s->'modulos')<>8
 or exists(select 1 from jsonb_array_elements(s->'modulos') m where m->>'aprobado' is distinct from 'true')
 or not exists(select 1 from public.perfiles where id=b.alumno_id and rol='alumno' and autorizado and estado='autorizado')
 or not exists(select 1 from aula_priv.constancia_autorizaciones_dg where borrador_id=b.id) then
  raise exception 'Hace falta un expediente vigente y autorizado por Dirección General' using errcode='23514';
 end if;
 prueba:=b.alumno_id='7742af76-0968-4cf0-8058-0db7d69dea8d'::uuid;

 select x.* into e from aula_priv.constancias_emitidas x
 join public.aula_constancias_borrador bx on bx.id=x.borrador_id
 where x.alumno_id=b.alumno_id and bx.base=b.base
 order by x.emitido_en desc limit 1;
 if not found then
  if prueba then
   numero:='QA-'||upper(replace(b.id::text,'-',''));
  else
   numero:=nextval('aula_priv.constancia_folio_seq')::text;
   numero:='DRK-BC-'||to_char(now() at time zone 'America/Mexico_City','YYYY')||'-'||lpad(numero,greatest(6,length(numero)),'0');
  end if;
  insert into aula_priv.constancias_emitidas(borrador_id,alumno_id,folio,nombre,periodo,instructor,prueba)
  values (b.id,b.alumno_id,numero,b.nombre,btrim(p_periodo),btrim(p_instructor),prueba) returning * into e;
 end if;
 return to_jsonb(e)-'alumno_id'-'borrador_id';
end $$;

create or replace function public.aula_descargar_constancia(p_borrador uuid)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare b public.aula_constancias_borrador; e aula_priv.constancias_emitidas;
begin
 select * into b from public.aula_constancias_borrador where id=p_borrador;
 if not found or (auth.uid() is distinct from b.alumno_id and not aula_priv.es_dg()) then
  raise exception 'Constancia no disponible' using errcode='42501';
 end if;
 select x.* into e from aula_priv.constancias_emitidas x
 join public.aula_constancias_borrador bx on bx.id=x.borrador_id
 where x.alumno_id=b.alumno_id and bx.base=b.base and bx.base=aula_priv.estado_base(b.alumno_id)->'modulos'
 order by x.emitido_en desc limit 1;
 if not found then return null;end if;
 return to_jsonb(e)-'alumno_id'-'borrador_id';
end $$;

create or replace function public.aula_verificar_constancia(p_codigo uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce((select jsonb_build_object(
 'folio',e.folio,'prueba',e.prueba,
 'vigente',b.base=aula_priv.estado_base(e.alumno_id)->'modulos',
 'fecha',(e.emitido_en at time zone 'America/Mexico_City')::date)
 from aula_priv.constancias_emitidas e join public.aula_constancias_borrador b on b.id=e.borrador_id
 where e.id=p_codigo),'null'::jsonb)
$$;
revoke all on function public.aula_emitir_constancia(uuid,text,text),public.aula_descargar_constancia(uuid),public.aula_verificar_constancia(uuid) from public,anon;
grant execute on function public.aula_emitir_constancia(uuid,text,text),public.aula_descargar_constancia(uuid) to authenticated;
grant execute on function public.aula_verificar_constancia(uuid) to anon,authenticated;
commit;