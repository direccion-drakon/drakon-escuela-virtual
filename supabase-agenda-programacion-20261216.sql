-- Fuente institucional única de horarios semanales, verificada 16-12-2026.
-- Los turnos operativos existentes conservan sus grupos, docentes, asistencia y pagos.
create table if not exists ficha_priv.op_agenda_regla (
  id text primary key check (id ~ '^[A-Z0-9-]{3,40}$'),
  sede text not null check (sede in ('Apatzingán','Buenavista','Tepalcatepec')),
  dia_iso smallint not null check (dia_iso between 1 and 7),
  hora_inicio time not null,
  hora_fin time not null check (hora_fin > hora_inicio),
  vigente_desde date not null,
  vigente_hasta date check (vigente_hasta is null or vigente_hasta >= vigente_desde),
  fuente text not null,
  unique(sede,dia_iso,hora_inicio,hora_fin,vigente_desde)
);
alter table ficha_priv.op_agenda_regla enable row level security;
revoke all on ficha_priv.op_agenda_regla from public,anon,authenticated;
create table if not exists ficha_priv.op_agenda_excepcion (
  regla text not null references ficha_priv.op_agenda_regla(id),
  fecha date not null,
  estado text not null check(estado='Cancelada'),
  motivo text not null check(length(motivo) between 1 and 500),
  autor uuid not null,
  actualizado_en timestamptz not null default now(),
  primary key(regla,fecha)
);
alter table ficha_priv.op_agenda_excepcion enable row level security;
revoke all on ficha_priv.op_agenda_excepcion from public,anon,authenticated;

create or replace function ficha_priv.agenda_sede(s text)
returns text language sql immutable strict set search_path=''
as $$ select translate(lower(btrim(s)), 'áéíóúü', 'aeiouu') $$;
revoke all on function ficha_priv.agenda_sede(text) from public,anon,authenticated;

create or replace function ficha_priv.agenda_base(d date, h date)
returns table(regla text, fecha date, sede text, inicio timestamptz, fin timestamptz, cancelada boolean)
language sql stable set search_path=''
as $$
  select r.id,x.fecha,r.sede,
         (x.fecha+r.hora_inicio) at time zone 'America/Mexico_City',
         (x.fecha+r.hora_fin) at time zone 'America/Mexico_City',
         coalesce(e.estado='Cancelada',false)
  from pg_catalog.generate_series(0,least(h-d,366)) n(i)
  cross join lateral (select d+n.i as fecha) x
  join ficha_priv.op_agenda_regla r on r.dia_iso=extract(isodow from x.fecha)
    and x.fecha>=r.vigente_desde and (r.vigente_hasta is null or x.fecha<=r.vigente_hasta)
  left join ficha_priv.op_agenda_excepcion e on e.regla=r.id and e.fecha=x.fecha
$$;
revoke all on function ficha_priv.agenda_base(date,date) from public,anon,authenticated;

-- La base se muestra exclusivamente cuando no existe un turno operativo de ese mismo horario.
-- El turno operativo, incluso cancelado, prevalece sobre la recurrencia.
create or replace function ficha_priv.agenda_sin_asignar(d date,h date)
returns table(regla text,fecha date,sede text,inicio timestamptz,fin timestamptz,cancelada boolean)
language sql stable set search_path=''
as $$
 select b.* from ficha_priv.agenda_base(d,h) b
 where not exists(select 1 from ficha_priv.op_turno t
   where t.inicio=b.inicio and t.fin=b.fin and ficha_priv.agenda_sede(t.sede)=ficha_priv.agenda_sede(b.sede))
$$;
revoke all on function ficha_priv.agenda_sin_asignar(date,date) from public,anon,authenticated;

create or replace function ficha_priv.agenda_diaria()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
  u uuid := auth.uid();
  hoy date := (now() at time zone 'America/Mexico_City')::date;
  desde timestamptz := hoy::timestamp at time zone 'America/Mexico_City';
  hasta timestamptz := (hoy + 1)::timestamp at time zone 'America/Mexico_City';
  perfil text; sede_asociado text; clases jsonb;
begin
  if u is null then raise insufficient_privilege; end if;
  if coalesce(partners.es_dg(), false) then perfil := 'direccion_general';
  else
    select a.sede_referencia into sede_asociado from partners.asociados a where a.user_id=u and a.estado='activo';
    if found then perfil := 'asociado';
    else select p.rol into perfil from public.perfiles p where p.id=u and p.autorizado and p.estado='autorizado'; end if;
  end if;
  if perfil is null or perfil not in ('direccion_general','administrador','alumno','instructor','asociado') then raise insufficient_privilege; end if;
  with registros as (
    select h.sede,g.nombre as grupo,h.inicio,h.fin,h.estado='Cancelada' as cancelada,
      case when perfil <> 'asociado' then d.nombre_completo end as instructor,
      false as pendiente_asignacion
    from ficha_priv.op_turno h
    join public.aula_grupos g on g.id=h.grupo
    join public.perfiles d on d.id=h.docente
    where h.inicio>=desde and h.inicio<hasta and (
      perfil in ('direccion_general','administrador') or
      (perfil='instructor' and h.docente=u) or
      (perfil='alumno' and exists(select 1 from public.aula_grupo_miembros m where m.grupo_id=h.grupo and m.alumno_id=u and m.activo)) or
      (perfil='asociado' and ficha_priv.agenda_sede(h.sede)=ficha_priv.agenda_sede(sede_asociado))
    )
    union all
    select b.sede,null,b.inicio,b.fin,b.cancelada,null,true
    from ficha_priv.agenda_sin_asignar(hoy,hoy) b
    where perfil in ('direccion_general','administrador') or
      (perfil='asociado' and ficha_priv.agenda_sede(b.sede)=ficha_priv.agenda_sede(sede_asociado))
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'sede',r.sede,'grupo',r.grupo,'inicio',r.inicio,'fin',r.fin,'instructor',r.instructor,
    'pendiente_asignacion',r.pendiente_asignacion,
    'estado',case when r.cancelada then 'Cancelada' when r.fin<=now() then 'Horario concluido'
             when r.inicio<=now() then 'En horario' else 'Programada' end
  )) order by r.inicio,r.sede,r.grupo),'[]'::jsonb) into clases from registros r;
  return jsonb_build_object('fecha',hoy,'perfil',perfil,'sede',sede_asociado,'clases',clases);
end $$;
revoke all on function ficha_priv.agenda_diaria() from public,anon,authenticated;
grant execute on function ficha_priv.agenda_diaria() to authenticated;

insert into ficha_priv.op_agenda_regla(id,sede,dia_iso,hora_inicio,hora_fin,vigente_desde,vigente_hasta,fuente) values
('APZ-MAR','Apatzingán',2,'15:00','17:30',date '2026-12-16',null,'OT-DT-AGENDA-01 · JSON 1AaDJ0NdkYvuLY0P8mNcIroUIjAOWkkVK · instrucciones DG 2026-11-15'),
('APZ-JUE','Apatzingán',4,'15:00','17:30',date '2026-12-16',null,'OT-DT-AGENDA-01 · JSON 1AaDJ0NdkYvuLY0P8mNcIroUIjAOWkkVK · instrucciones DG 2026-11-15'),
('APZ-SAB','Apatzingán',6,'10:00','13:00',date '2026-12-16',null,'OT-DT-AGENDA-01 · JSON 1AaDJ0NdkYvuLY0P8mNcIroUIjAOWkkVK · instrucciones DG 2026-11-15'),
('APZ-DOM','Apatzingán',7,'10:00','13:00',date '2026-12-16',null,'OT-DT-AGENDA-01 · JSON 1AaDJ0NdkYvuLY0P8mNcIroUIjAOWkkVK · instrucciones DG 2026-11-15'),
('BUE-MIE','Buenavista',3,'10:00','13:00',date '2026-12-16',null,'OT-DT-AGENDA-01 · JSON 1AaDJ0NdkYvuLY0P8mNcIroUIjAOWkkVK · instrucciones DG 2026-11-15'),
('BUE-VIE','Buenavista',5,'15:00','17:30',date '2026-12-16',null,'OT-DT-AGENDA-01 · JSON 1AaDJ0NdkYvuLY0P8mNcIroUIjAOWkkVK · instrucciones DG 2026-11-15'),
('TEP-LUN','Tepalcatepec',1,'15:00','17:30',date '2026-12-16',null,'OT-DT-AGENDA-01 · JSON 1AaDJ0NdkYvuLY0P8mNcIroUIjAOWkkVK · instrucciones DG 2026-11-15'),
('TEP-MIE','Tepalcatepec',3,'15:00','17:30',date '2026-12-16',null,'OT-DT-AGENDA-01 · JSON 1AaDJ0NdkYvuLY0P8mNcIroUIjAOWkkVK · instrucciones DG 2026-11-15')
on conflict(id) do nothing;

CREATE OR REPLACE FUNCTION ficha_priv.op_gestion(op text, d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();dg boolean:=coalesce(partners.es_dg(),false); hoy date:=(now() at time zone 'America/Mexico_City')::date;
 m date:=coalesce((d->>'mes')::date,date_trunc('month',hoy)::date); k uuid:=(d->>'id')::uuid; p uuid:=(d->>'persona')::uuid; g uuid:=(d->>'grupo')::uuid; r text:=d->>'rol'; v date; nom text; token text; b jsonb; z ficha_priv.op_turno; t ficha_priv.op_tarjeta; ini timestamptz; fincl timestamptz; imp int:=(d->>'centavos')::int; tipo text:=d->>'tipo'; concepto text:=trim(d->>'concepto'); j record; total bigint:=0;n bigint; coincidencias int:=0;
begin
if u is null or (not dg and op not in ('inicio','tarjeta')) then raise insufficient_privilege;end if;
if extract(day from m)<>1 or m not between date '2000-01-01' and date '2100-12-01' then raise exception 'Mes inválido';end if;
if op='inicio' then
 b:=jsonb_build_object('dg',dg,'mes',m,'hoy',hoy,'docente',exists(select from public.perfiles where id=u and rol='instructor' and autorizado and estado='autorizado'),
 'tarjetas',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'rol',c.rol,'nombre',coalesce(pr.nombre_completo,so.nombre),'emitida',c.emitida,'vence',c.vence,'vigente',ficha_priv.op_vigente(c),'baja',c.baja) order by c.emitida desc) from ficha_priv.op_tarjeta c left join public.perfiles pr on pr.id=c.titular and c.rol<>'asociado' left join partners.asociados so on so.id=c.titular and c.rol='asociado' where dg or ((pr.id=u or so.user_id=u) and ficha_priv.op_vigente(c))),'[]'),
 'turnos',coalesce((select jsonb_agg((to_jsonb(h)-'autor'-'observacion')||jsonb_build_object('nombre',pr.nombre_completo,'grupoNombre',gr.nombre,'observacion',case when dg then h.observacion end) order by h.inicio) from ficha_priv.op_turno h join public.perfiles pr on pr.id=h.docente join public.aula_grupos gr on gr.id=h.grupo where (dg or (h.docente=u and pr.autorizado and pr.estado='autorizado' and pr.rol='instructor')) and (h.inicio at time zone 'America/Mexico_City')::date>=m and (h.inicio at time zone 'America/Mexico_City')::date<m+interval '1 month'),'[]'));
 if not dg then return b;end if;
 return b||jsonb_build_object('fin',ficha_priv.op_fin(m),
 'programacion',coalesce((select jsonb_agg(jsonb_build_object('id',b.regla||'-'||b.fecha,'regla',b.regla,'fecha',b.fecha,'sede',b.sede,'inicio',b.inicio,'fin',b.fin,'inicio_local',to_char(b.inicio at time zone 'America/Mexico_City','YYYY-MM-DD"T"HH24:MI'),'fin_local',to_char(b.fin at time zone 'America/Mexico_City','YYYY-MM-DD"T"HH24:MI'),'cancelada',b.cancelada) order by b.inicio,b.sede) from ficha_priv.agenda_sin_asignar(m,(m+interval '1 month')::date-1) b),'[]'),
 'personas',coalesce((select jsonb_agg(to_jsonb(w) order by w.rol,w.nombre) from (select id,nombre_completo nombre,rol from public.perfiles where rol in ('alumno','instructor') and autorizado and estado='autorizado' union all select id,nombre,'asociado' from partners.asociados where estado='activo' and user_id is not null)w),'[]'),
 'grupos',coalesce((select jsonb_agg(jsonb_build_object('id',gr.id,'nombre',gr.nombre,'alumnos',(select coalesce(jsonb_agg(alumno_id),'[]') from public.aula_grupo_miembros gm where gm.grupo_id=gr.id and gm.activo)) order by gr.nombre) from public.aula_grupos gr),'[]'),
 'actividad',coalesce((select jsonb_agg(jsonb_build_object('id',pr.id,'nombre',pr.nombre_completo,'asignados',(select count(*) from public.aula_asignaciones aa where aa.instructor_id=pr.id and aa.activa),'diarios',(select count(*) from public.aula_diario ad where ad.creado_por=pr.id and ad.fecha>=m and ad.fecha<m+interval '1 month' and not exists(select from public.aula_diario ad2 where ad2.anterior_id=ad.id)),'evaluaciones',(select count(*) from public.aula_dictamenes_modulo am where am.creado_por=pr.id and (am.creado_en at time zone 'America/Mexico_City')::date>=m and (am.creado_en at time zone 'America/Mexico_City')::date<m+interval '1 month'))) from public.perfiles pr where rol='instructor' and autorizado and estado='autorizado'),'[]'),
 'copias',coalesce((select jsonb_agg(to_jsonb(l) order by fecha desc) from (select id,fecha,tablas,filas,archivos,huella,octet_length(cifrado) bytes from ficha_priv.op_copia)l),'[]'),
 'log',coalesce((select jsonb_agg(to_jsonb(l) order by id desc) from (select h.id,h.fecha,h.accion,h.tabla,h.registro,coalesce(pp.nombre_completo,case when h.actor is null then 'Sistema' else 'Cuenta del centro' end) responsable from ficha_priv.op_bitacora h left join public.perfiles pp on pp.id=h.actor order by h.id desc limit 100)l),'[]'),
 'correo',(select jsonb_build_object('activo',activo,'ultimo',ultimo,'estado',estado) from drakon_avisos.motor where id));
elsif op='tarjeta' then
 select * into strict t from ficha_priv.op_tarjeta where id=k;
 if not ficha_priv.op_vigente(t) then raise exception 'Credencial sin vigencia';end if;
 if t.rol='asociado' then select nombre into nom from partners.asociados where id=t.titular and (dg or user_id=u);
 else select nombre_completo into nom from public.perfiles where id=t.titular and (dg or id=u);end if;
 if nom is null then raise insufficient_privilege;end if;
 return jsonb_build_object('nombre',nom,'rol',t.rol,'id',t.id,'vence',t.vence,'codigo',extensions.pgp_sym_decrypt(t.cifrado,ficha_priv.op_llave()));
elsif op='respaldo' then
 if exists(select from ficha_priv.op_copia where fecha>now()-interval '1 hour') then raise exception 'Ya existe una copia de la última hora';end if;
 return to_jsonb(ficha_priv.op_backup());
elsif op in ('revisar','exportar') then
 b:=ficha_priv.op_leer(k);
 if op='exportar' then
 insert into ficha_priv.op_bitacora(actor,tabla,accion,registro) values(u,'op_copia','EXPORTAR',k);
 return b;end if;
 for j in select key,value from jsonb_each(b->'tablas') loop
 execute format('select count(*) from jsonb_populate_recordset(null::%I.%I,$1)',split_part(j.key,'.',1),split_part(j.key,'.',2)) into n using j.value;
 if n<>jsonb_array_length(j.value) then raise exception 'Inconsistencia en la copia';end if;total:=total+n;
 end loop;
 select count(*) into coincidencias from jsonb_array_elements(b->'archivos') a join storage.objects o on o.bucket_id=a->>'bucket' and o.name=a->>'ruta' and o.metadata->>'size' is not distinct from a->>'bytes' and o.metadata->>'eTag' is not distinct from a->>'etag';
 insert into ficha_priv.op_bitacora(actor,tabla,accion,registro) values(u,'op_copia','VERIFICAR',k);
 return jsonb_build_object('filas',total,'coinciden',coincidencias,'archivos',jsonb_array_length(b->'archivos'));
end if;
if k is null then raise exception 'Falta referencia';end if;
perform pg_advisory_xact_lock(28491479);
if op='emitir' then
 v:=(d->>'vence')::date;
 if v is null or v<hoy or v>hoy+3660 then raise exception 'Revisa la vigencia';end if;
 if r='asociado' then
 if not exists(select from partners.asociados where id=p and estado='activo' and user_id is not null) then raise exception 'Asociado sin cuenta activa';end if;
 token:=partners.emitir_credencial_asociado(p);
 elsif r in ('alumno','instructor') and exists(select from public.perfiles where id=p and rol=r and autorizado and estado='autorizado') then token:=encode(extensions.gen_random_bytes(32),'hex');
 else raise exception 'Perfil no habilitado';end if;
 update ficha_priv.op_tarjeta set baja=now() where titular=p and rol=r and baja is null;
 insert into ficha_priv.op_tarjeta(id,titular,rol,vence,autor,huella,cifrado) values(k,p,r,v,u,encode(sha256(convert_to(token,'UTF8')),'hex'),extensions.pgp_sym_encrypt(token,ficha_priv.op_llave(),'cipher-algo=aes256'));
elsif op='revocar' then
 update ficha_priv.op_tarjeta set baja=now() where id=k and baja is null returning * into strict t;
 if t.rol='asociado' then update partners.credenciales_asociado set revocada=true,revocada_en=now() where token_hash=t.huella and not revocada;end if;
elsif op='plan' then
 if coalesce(length(concepto),0) not between 3 and 120 then raise exception 'Revisa el concepto';end if;
 insert into ficha_priv.op_plan values(k,m,tipo,concepto,imp,(d->>'dia')::int,(d->>'mensual')::boolean,null,u);
elsif op='detener' then
 update ficha_priv.op_plan set fin=(m-interval '1 month')::date where id=k and mes<=m and (fin is null or fin>=m);
elsif op='corte' then
 if m>date_trunc('month',hoy)::date then raise exception 'Mes futuro';end if;
 b:=ficha_priv.op_fin(m);
 insert into ficha_priv.op_corte(mes,autor,resumen) values(m,u,b-'corte') on conflict(mes) do nothing;
 if not found then raise exception 'El mes ya tiene un corte';end if;

elsif op='turno' then
 if not exists(select from public.perfiles where id=p and rol='instructor' and estado='autorizado' and autorizado) then raise exception 'Instructor no disponible';end if;
 ini:=(d->>'inicio')::timestamp at time zone 'America/Mexico_City';fincl:=(d->>'fin')::timestamp at time zone 'America/Mexico_City';
 if fincl<=ini or coalesce(length(trim(d->>'sede')),0) not between 2 and 100 or (ini at time zone 'America/Mexico_City')::date not between m and (m+interval '1 month')::date-1 then raise exception 'Revisa la sede, el mes y las horas';end if;
 if exists(select 1 from ficha_priv.agenda_base((ini at time zone 'America/Mexico_City')::date,(ini at time zone 'America/Mexico_City')::date) b where b.inicio=ini and b.fin=fincl and ficha_priv.agenda_sede(b.sede)=ficha_priv.agenda_sede(d->>'sede') and (b.cancelada or exists(select 1 from ficha_priv.op_turno duplicado where duplicado.inicio=b.inicio and duplicado.fin=b.fin and ficha_priv.agenda_sede(duplicado.sede)=ficha_priv.agenda_sede(b.sede)))) then raise exception 'Ese horario base ya está asignado o cancelado. Gestiona el registro existente';end if;
 if exists(select from ficha_priv.op_turno h where (h.docente=p or h.grupo=g) and h.estado<>'Cancelada' and h.inicio<fincl and h.fin>ini) then raise exception 'El grupo o instructor ya tiene una clase en ese horario';end if;
 insert into ficha_priv.op_turno(id,docente,grupo,sede,inicio,fin,importe,autor) values(k,p,g,trim(d->>'sede'),ini,fincl,imp,u);
elsif op in ('agenda_cancelar','agenda_reactivar') then
 v:=(d->>'fecha')::date;
 if v not between m and (m+interval '1 month')::date-1 or not exists(select 1 from ficha_priv.agenda_sin_asignar(v,v) b where b.regla=d->>'regla') then raise exception 'Horario no disponible; gestiona el turno existente';end if;
 if op='agenda_cancelar' then
   if coalesce(length(concepto),0) not between 1 and 500 then raise exception 'Indica el motivo de cancelación';end if;
   insert into ficha_priv.op_agenda_excepcion(regla,fecha,estado,motivo,autor) values(d->>'regla',v,'Cancelada',concepto,u)
   on conflict(regla,fecha) do update set estado='Cancelada',motivo=excluded.motivo,autor=u,actualizado_en=now();
 else delete from ficha_priv.op_agenda_excepcion where regla=d->>'regla' and fecha=v;
 end if;
 insert into ficha_priv.op_bitacora(actor,tabla,accion,registro) values(u,'op_agenda_excepcion',op,(d->>'regla')||'-'||v);
elsif op='asistencia' then
 update ficha_priv.op_turno set estado=tipo,observacion=left(concepto,500),registrado=now() where id=k and pago is null and (tipo in ('Programada','Cancelada') or inicio<=now());
 if not found then raise exception 'No se puede cambiar una clase futura o ya pagada';end if;
elsif op='pagar' then
 select * into strict z from ficha_priv.op_turno where id=k for update;
 if z.pago is not null or coalesce(z.importe,0)<=0 or z.estado not in ('Presente','Retardo') or z.fin>now() or coalesce(length(concepto),0)<3 then raise exception 'Comprueba la asistencia, fin de clase, importe y referencia';end if;
 if exists(select from partners.movimientos_escuela where lower(referencia)=lower('Docente · '||trim(d->>'concepto'))) then raise exception 'Referencia ya registrada';end if;
 insert into partners.movimientos_escuela(id,fecha,tipo,concepto,importe,referencia,registrado_por) values(k,hoy,'egreso','Pago a instructor · '||left(z.sede,80),z.importe,'Docente · '||concepto,u);
 update ficha_priv.op_turno set pago=k where id=k;
elsif op='importe' then
 update ficha_priv.op_turno set importe=imp where id=k and pago is null;
 if not found then raise exception 'El pago ya está cerrado';end if;
else raise exception 'Operación desconocida';end if;
return 'true'::jsonb;
end $function$
;
notify pgrst, 'reload schema';
