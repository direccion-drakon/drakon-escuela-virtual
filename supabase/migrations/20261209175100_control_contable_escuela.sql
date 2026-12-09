begin;
create table if not exists partners.movimientos_escuela (
 id uuid primary key,
 fecha date not null,
 tipo text not null check(tipo in ('ingreso','egreso')),
 concepto text not null check(length(btrim(concepto)) between 3 and 120),
 importe integer not null check(importe > 0),
 referencia text check(length(referencia)<=300),
 registrado_por uuid not null,
 creado_en timestamptz not null default now()
);
alter table partners.movimientos_escuela enable row level security;
revoke all on partners.movimientos_escuela from public,anon,authenticated;
create or replace function partners.registrar_movimiento_escuela(p_id uuid,p_fecha date,p_tipo text,p_concepto text,p_importe integer,p_referencia text)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare m partners.movimientos_escuela;
begin
 if not partners.es_dg() then raise exception 'Solo Dirección General' using errcode='42501';end if;
 insert into partners.movimientos_escuela(id,fecha,tipo,concepto,importe,referencia,registrado_por)
 values(p_id,p_fecha,p_tipo,btrim(p_concepto),p_importe,nullif(btrim(p_referencia),''),auth.uid())
 on conflict(id) do nothing;
 select * into strict m from partners.movimientos_escuela where id=p_id;
 if (m.fecha,m.tipo,m.concepto,m.importe,m.referencia) is distinct from
 (p_fecha,p_tipo,btrim(p_concepto),p_importe,nullif(btrim(p_referencia),'')) then
  raise exception 'El identificador ya corresponde a otro movimiento' using errcode='23505';
 end if;
 return m.id;
end $$;
create or replace function partners.control_contable_escuela(p_desde date,p_hasta date)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare resultado jsonb;
begin
 if not partners.es_dg() then raise exception 'Solo Dirección General' using errcode='42501';end if;
 if p_desde is null or p_hasta is null or p_hasta<p_desde or p_hasta-p_desde>366 then raise exception 'Selecciona un intervalo válido de hasta un año' using errcode='22023';end if;
 with movimientos as (
 select m.id,(m.fecha) fecha,m.tipo,m.concepto,m.importe,m.referencia,'Manual' origen from partners.movimientos_escuela m
 union all
 select p.id,(p.confirmado_en at time zone 'America/Mexico_City')::date,'ingreso', case when o.tipo='inscripcion' then 'Inscripción' else 'Mensualidad '||o.mensualidad end,p.importe,p.referencia_externa,'Pago de alumno'
 from partners.pagos p join partners.obligaciones o on o.id=p.obligacion_id where p.estado='confirmado'
 union all
 select l.id,(l.updated_at at time zone 'America/Mexico_City')::date,'egreso','Comisiones de asociados',l.total,l.folio,'Liquidación Partners' from partners.liquidaciones l where l.estado='pagada'
 ), periodo as (
 select * from movimientos where fecha between p_desde and p_hasta
 )
 select jsonb_build_object('ingresos',coalesce(sum(importe) filter(where tipo='ingreso'),0),'egresos',coalesce(sum(importe) filter(where tipo='egreso'),0),'total',count(*),
 'movimientos',(select coalesce(jsonb_agg(to_jsonb(f) order by f.fecha desc,f.id),'[]'::jsonb) from (select * from periodo order by fecha desc,id limit 500) f))
 into resultado from periodo;
 return resultado;
end $$;
revoke all on function partners.registrar_movimiento_escuela(uuid,date,text,text,integer,text),partners.control_contable_escuela(date,date) from public,anon;
grant execute on function partners.registrar_movimiento_escuela(uuid,date,text,text,integer,text),partners.control_contable_escuela(date,date) to authenticated;
commit;