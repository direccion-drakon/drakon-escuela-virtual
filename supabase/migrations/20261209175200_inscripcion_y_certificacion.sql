begin;
alter table partners.preinscripciones add column if not exists curp_por_confirmar boolean not null default false;
CREATE OR REPLACE FUNCTION partners.preinscribir(p_curp text, p_nombre text, p_telefono text, p_correo text, p_sede text, p_curso text DEFAULT 'barberia'::text, p_horario text DEFAULT NULL::text, p_canal text DEFAULT 'manual'::text, p_municipio text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'partners', 'public'
AS $function$
declare
  v_asociado_id uuid;
  v_curp_norm text;
  v_hash text;
  v_folio text;
begin
  select id into v_asociado_id from partners.asociados where user_id = auth.uid() and estado = 'activo';
  if v_asociado_id is null then
    raise exception 'asociado_no_activo: solo un asociado activo puede preinscribir';
  end if;
  v_curp_norm := upper(btrim(coalesce(p_curp, '')));
  if v_curp_norm <> '' and v_curp_norm !~ '^[A-Z0-9]{18}$' then
    raise exception 'curp_invalida: se exigen 18 caracteres alfanumericos';
  end if;
  if p_telefono is null or p_telefono !~ '^[0-9]{10}$' then
    raise exception 'telefono_invalido: se exigen 10 digitos';
  end if;
  if p_correo is null or p_correo !~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' then
    raise exception 'correo_invalido';
  end if;
  if p_sede not in ('Apatzingan', 'Buenavista', 'Tepalcatepec') then
    raise exception 'sede_invalida: %', p_sede;
  end if;
  if p_canal not in ('manual', 'enlace', 'qr', 'referido', 'otro') then
    raise exception 'canal_invalido: %', p_canal;
  end if;
  if p_nombre is null or btrim(p_nombre) = '' then
    raise exception 'nombre_obligatorio';
  end if;
  perform pg_advisory_xact_lock(hashtext(lower(btrim(p_correo))));
  if exists(select 1 from public.inscripciones i where lower(btrim(i.correo))=lower(btrim(p_correo)) and i.estado in ('pre-registro','inscrito','validado')) or exists(select 1 from partners.preinscripciones pr where lower(btrim(pr.correo))=lower(btrim(p_correo)) and pr.estado in ('pendiente','aceptada') and pr.vence>now()) then
    raise exception 'correo_ya_registrado';
  end if;
  v_hash := encode(sha256(convert_to(case when v_curp_norm='' then 'correo:'||lower(btrim(p_correo)) else v_curp_norm end, 'UTF8')), 'hex');
  if exists (select 1 from partners.preinscripciones where curp_hash = v_hash and estado in ('pendiente', 'aceptada')) then
    raise exception 'curp_duplicada: ya existe un pre-registro vivo para esa CURP';
  end if;
  v_folio := concat('PRE-', upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)));
  insert into partners.preinscripciones (folio, asociado_id, curp_hash, nombre, telefono, correo, sede, curso, horario, canal, municipio, etapa_contacto, estado, vence, curp_por_confirmar)
  values (v_folio, v_asociado_id, v_hash, p_nombre, p_telefono, p_correo, p_sede, coalesce(p_curso, 'barberia'), p_horario, p_canal, p_municipio, 'pre_registro', 'pendiente', now() + interval '90 days', v_curp_norm='');
  perform partners.auditar('preinscripciones', (select id from partners.preinscripciones where folio = v_folio), 'preinscribir', auth.uid(), 'asociado', 'pre-registro por asociado activo',
    jsonb_build_object('folio', v_folio, 'sede', p_sede, 'canal', p_canal));
  return v_folio;
end;
$function$
;
alter table public.inscripciones add column if not exists preinscripcion_partners_id uuid references partners.preinscripciones(id);
create unique index if not exists inscripciones_un_origen_partners on public.inscripciones(preinscripcion_partners_id) where preinscripcion_partners_id is not null;
create or replace function public.dg_prerregistrar_aspirante(p_nombre text,p_correo text,p_telefono text)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare i uuid;
begin
 if not partners.es_dg() then raise exception 'Solo Dirección General' using errcode='42501';end if;
 if length(btrim(coalesce(p_nombre,''))) not between 3 and 120 or length(btrim(coalesce(p_correo,'')))>254
 or btrim(coalesce(p_correo,'')) !~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
  raise exception 'Nombre o correo inválido' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtext(lower(btrim(p_correo))));
 if exists(select 1 from partners.preinscripciones where lower(btrim(correo))=lower(btrim(p_correo)) and estado in ('pendiente','aceptada') and vence>now()) then
   raise exception 'Ese correo ya corresponde a un referido vigente' using errcode='23514';
 end if;
 insert into public.inscripciones(nombre_completo,correo,telefono,estado)
 values(btrim(p_nombre),lower(btrim(p_correo)),nullif(btrim(p_telefono),''),'pre-registro') returning id into i;
 return i;
end $$;
create or replace function public.completar_inscripcion_formal(p_curp text)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare usuario uuid:=auth.uid(); correo_usuario text; curp_usuario text:=upper(btrim(coalesce(p_curp,'')));
 referido partners.preinscripciones; previo public.inscripciones; persona uuid; inscripcion uuid; nombre text; telefono_usuario text;
begin
 select lower(u.email) into correo_usuario from auth.users u where u.id=usuario and u.email_confirmed_at is not null;
 if correo_usuario is null then raise exception 'Confirma tu correo e inicia sesión' using errcode='42501';end if;
 if not public.validar_curp(curp_usuario) then raise exception 'Revisa el formato de la CURP' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtext(correo_usuario));
 perform pg_advisory_xact_lock(hashtext('drakon-inscribirse:'||curp_usuario));
 select i.id into inscripcion from public.inscripciones i join public.personas p on p.id=i.persona_id
 where i.perfil_id=usuario and p.curp=curp_usuario and i.estado in ('inscrito','validado') limit 1;
 if found then return inscripcion;end if;
 if exists(select 1 from public.inscripciones where perfil_id=usuario and estado in ('inscrito','validado')) then
  raise exception 'Tu cuenta ya tiene una inscripción formal' using errcode='23514';
 end if;
 select p.* into referido from partners.preinscripciones p
 where lower(btrim(p.correo))=correo_usuario and p.estado='pendiente' and p.vence>now()
 and (p.curp_por_confirmar or p.curp_hash=encode(sha256(convert_to(curp_usuario,'UTF8')),'hex'))
 order by p.created_at limit 1 for update;
 if referido.id is null then
  if exists(select 1 from partners.preinscripciones p where lower(btrim(p.correo))=correo_usuario and p.estado='pendiente' and p.vence>now()) then raise exception 'La CURP no coincide con la preinscripción del asociado' using errcode='23514';end if;
  select i.* into previo from public.inscripciones i
  where lower(btrim(i.correo))=correo_usuario and i.estado='pre-registro' and i.perfil_id is null and i.persona_id is null
  order by i.creado_en limit 1 for update;
  if previo.id is null then raise exception 'Dirección General o un asociado debe registrar primero tu solicitud' using errcode='23514';end if;
  nombre:=previo.nombre_completo;
  telefono_usuario:=previo.telefono;
 else
  if referido.curp_por_confirmar then
   update partners.preinscripciones set curp_hash=encode(sha256(convert_to(curp_usuario,'UTF8')),'hex'),curp_por_confirmar=false where id=referido.id;
  end if;
  nombre:=referido.nombre;
  telefono_usuario:=referido.telefono;
 end if;
 select id into persona from public.personas where curp=curp_usuario;
 if found then
  if exists(select 1 from public.inscripciones where persona_id=persona and perfil_id is distinct from usuario) then
   raise exception 'La CURP ya corresponde a otro expediente. Contacta a Dirección General' using errcode='23514';
  end if;
 else
  insert into public.personas(curp,nombre_completo,correo,telefono) values(curp_usuario,nombre,correo_usuario,telefono_usuario) returning id into persona;
 end if;
 insert into public.perfiles(id,nombre_completo,correo,telefono,rol,autorizado,estado)
 values(usuario,nombre,correo_usuario,telefono_usuario,'alumno',false,'pendiente') on conflict(id) do nothing;
 if not exists(select 1 from public.perfiles where id=usuario and rol='alumno' and estado in ('pendiente','autorizado')) then
  raise exception 'Tu cuenta requiere revisión de Dirección General' using errcode='42501';
 end if;
 insert into public.inscripciones(perfil_id,persona_id,nombre_completo,correo,telefono,estado,preinscripcion_partners_id)
 values(usuario,persona,nombre,correo_usuario,telefono_usuario,'inscrito',referido.id) returning id into inscripcion;
 return inscripcion;
end $$;
revoke all on function public.dg_prerregistrar_aspirante(text,text,text),public.completar_inscripcion_formal(text) from public,anon;
grant execute on function public.dg_prerregistrar_aspirante(text,text,text),public.completar_inscripcion_formal(text) to authenticated;

create table if not exists public.certificacion_accesos (
 id uuid primary key default gen_random_uuid(),
 correo text not null unique,
 nombre text not null,
 etapa text not null check(etapa in ('alineacion','capacitacion','evaluacion','concluido')),
 activo boolean not null default true,
 autorizado_por uuid not null,
 actualizado_en timestamptz not null default now()
);
alter table public.certificacion_accesos enable row level security;
revoke all on public.certificacion_accesos from public,anon,authenticated;
create or replace function public.certificacion_mi_acceso()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select (select jsonb_build_object('nombre',c.nombre,'etapa',c.etapa) from public.certificacion_accesos c join auth.users u on lower(u.email)=c.correo where u.id=auth.uid() and u.email_confirmed_at is not null and c.activo)
$$;
create or replace function public.certificacion_dg_panel()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not partners.es_dg() then raise exception 'Solo Dirección General' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(to_jsonb(c)-'autorizado_por' order by c.nombre),'[]'::jsonb) from public.certificacion_accesos c);
end $$;
create or replace function public.certificacion_dg_guardar(p_correo text,p_nombre text,p_etapa text,p_activo boolean)
returns void language plpgsql security definer set search_path=pg_catalog as $$
begin
 if not partners.es_dg() then raise exception 'Solo Dirección General' using errcode='42501';end if;
 if length(btrim(coalesce(p_nombre,''))) not between 3 and 120 or length(btrim(coalesce(p_correo,'')))>254
 or btrim(coalesce(p_correo,'')) !~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
  raise exception 'Nombre o correo inválido' using errcode='22023';end if;
 insert into public.certificacion_accesos(correo,nombre,etapa,activo,autorizado_por)
 values(lower(btrim(p_correo)),btrim(p_nombre),p_etapa,p_activo,auth.uid())
 on conflict(correo) do update set nombre=excluded.nombre,etapa=excluded.etapa,activo=excluded.activo,autorizado_por=excluded.autorizado_por,actualizado_en=now();
end $$;
revoke all on function public.certificacion_mi_acceso(),public.certificacion_dg_panel(),public.certificacion_dg_guardar(text,text,text,boolean) from public,anon;
grant execute on function public.certificacion_mi_acceso(),public.certificacion_dg_panel(),public.certificacion_dg_guardar(text,text,text,boolean) to authenticated;
commit;