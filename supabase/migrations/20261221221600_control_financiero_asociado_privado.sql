create function partners.mi_control_financiero()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare titular uuid := partners.mi_asociado_id(); informe jsonb;
begin
 if auth.uid() is null or titular is null or not partners.es_asociado_activo(titular) or partners.es_dg() then
   raise insufficient_privilege using message='Se requiere una cuenta activa de asociado';
 end if;
 with cuotas as (
  select o.id,coalesce(p.folio::text,'Sin folio') folio,
    case when o.tipo='inscripcion' then 'Inscripción' else 'Mensualidad '||o.mensualidad end concepto,
    o.estado='liquidada' confirmado
  from partners.obligaciones o left join partners.preinscripciones p on p.id=o.preinscripcion_id and p.asociado_id=titular
  where o.asociado_id=titular and o.estado<>'cancelada'
 ), detalle as (
  select c.periodo,q.folio,q.concepto,q.confirmado,c.estado,c.monto,
    coalesce((select sum(a.monto) from partners.ajustes_comision a where a.comision_id=c.id and a.estado='aplicado'),0) ajustes,
    coalesce((select sum(lp.monto) from partners.liquidacion_partidas lp join partners.liquidaciones l on l.id=lp.liquidacion_id
     where lp.comision_id=c.id and l.asociado_id=titular and l.estado='pagada'),0) pagado
  from partners.comisiones c join cuotas q on q.id=c.obligacion_id
  where c.asociado_id=titular and c.estado not in ('pendiente','cancelada')
 ), liquidaciones as (
  select l.periodo,l.folio,l.estado,l.total from partners.liquidaciones l where l.asociado_id=titular
 )
 select jsonb_build_object('corte',(now() at time zone 'America/Mexico_City')::date,
 'codigo',(select codigo_publico from partners.asociados where id=titular),
 'comisiones',coalesce((select jsonb_agg(to_jsonb(c) order by periodo desc,folio,concepto) from detalle c),'[]'::jsonb),
 'liquidaciones',coalesce((select jsonb_agg(to_jsonb(l) order by periodo desc,folio) from liquidaciones l),'[]'::jsonb))
 into informe;
 return informe;
end $$;
revoke all on function partners.mi_control_financiero() from public,anon,authenticated;
grant execute on function partners.mi_control_financiero() to authenticated;