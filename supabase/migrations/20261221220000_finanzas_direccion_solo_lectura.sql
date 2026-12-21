create function public.drakon_finanzas_dg(p_mes date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare hoy date := (now() at time zone 'America/Mexico_City')::date; resultado jsonb;
begin
 if auth.uid() is null or not coalesce(partners.es_dg(),false) then raise insufficient_privilege using message='Solo Dirección General'; end if;
 if p_mes is null or extract(day from p_mes)<>1 or extract(year from p_mes) not between 2000 and 2100 then raise exception 'Mes inválido'; end if;
 with ficha as (
 select o.id,o.tipo,o.mensualidad,o.vence,o.exigible,o.estado,
 coalesce(nullif(i.nombre_completo,''),nullif(p.nombre_completo,''),pre.nombre,'Sin nombre') alumno,
 coalesce(nullif(trim(fi.sede),''),nullif(trim(pre.sede),''),'Sin sede') sede
 from partners.obligaciones o left join public.inscripciones i on i.id=o.inscripcion_id
 left join public.perfiles p on p.id=o.perfil_id
 left join partners.preinscripciones pre on pre.id=o.preinscripcion_id
 left join lateral (select x.ficha->>'sede' sede from ficha_priv.ingreso x where x.inscripcion_id=o.inscripcion_id order by x.creado_en desc limit 1) fi on true
 ), abonos as (
 select obligacion_id,coalesce(sum(importe) filter(where estado='confirmado'),0) pagado,
 coalesce(sum(importe) filter(where estado='registrado'),0) revision
 from partners.pagos group by obligacion_id
 ), cartera as (
 select f.alumno,f.sede,f.tipo,f.mensualidad,f.vence,coalesce(a.pagado,0) pagado,
 coalesce(a.revision,0) revision,greatest(0,f.exigible-coalesce(a.pagado,0)) saldo,f.vence-hoy dias
 from ficha f left join abonos a on a.obligacion_id=f.id where f.estado<>'cancelada'
 ), cobros as (
 select p.id,f.sede,f.alumno,p.canal from partners.pagos p join ficha f on f.id=p.obligacion_id
 where p.estado='confirmado' and (p.confirmado_en at time zone 'America/Mexico_City')::date>=p_mes and (p.confirmado_en at time zone 'America/Mexico_City')::date<p_mes+interval '1 month'
 ), com as (
 select a.nombre asociado,sum(c.monto+coalesce((select sum(j.monto) from partners.ajustes_comision j where j.comision_id=c.id and j.estado='aplicado'),0)) generado,
 sum(coalesce((select sum(lp.monto) from partners.liquidacion_partidas lp join partners.liquidaciones l on l.id=lp.liquidacion_id where lp.comision_id=c.id and l.estado='pagada'),0)) pagado
 from partners.comisiones c join partners.asociados a on a.id=c.asociado_id
 where c.estado not in ('cancelada','pendiente') group by a.id,a.nombre
 ), anual as (
 select extract(month from fecha)::int mes,coalesce(sum(importe) filter(where tipo='ingreso'),0) ingresos,coalesce(sum(importe) filter(where tipo='egreso'),0) egresos
 from (select fecha,tipo,importe from partners.movimientos_escuela
 union all select (confirmado_en at time zone 'America/Mexico_City')::date,'ingreso',importe from partners.pagos where estado='confirmado'
 union all select (updated_at at time zone 'America/Mexico_City')::date,'egreso',total from partners.liquidaciones where estado='pagada') movimientos
 where extract(year from fecha)=extract(year from p_mes) group by 1
 ), libro as (select ficha_priv.op_fin(p_mes) fin)
 select jsonb_build_object('hoy',hoy,'anual',coalesce((select jsonb_agg(to_jsonb(y) order by mes) from anual y),'[]'),'fin',fin,'cobros',coalesce((select jsonb_object_agg(id,to_jsonb(c)-'id') from cobros c),'{}'),
 'cartera',coalesce((select jsonb_agg(to_jsonb(t) order by vence,alumno) from cartera t where saldo>0 or revision>0),'[]'),
 'comisiones',coalesce((select jsonb_agg(to_jsonb(q) order by asociado) from com q),'[]')) into resultado from libro;
 return resultado;
end $$;
revoke all on function public.drakon_finanzas_dg(date) from public,anon,authenticated;
grant execute on function public.drakon_finanzas_dg(date) to authenticated;