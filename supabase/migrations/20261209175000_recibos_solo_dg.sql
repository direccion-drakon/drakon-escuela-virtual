begin;
create or replace function partners.mis_confirmaciones_pago(p_limite integer default 100)
returns table(referido text, concepto text, mensualidad smallint, confirmado boolean)
language sql stable security definer set search_path=pg_catalog as $$
 select p.nombre, o.tipo, o.mensualidad::smallint,o.estado='liquidada'
 from partners.obligaciones o join partners.preinscripciones p on p.id=o.preinscripcion_id
 where o.asociado_id=partners.mi_asociado_id() and partners.es_asociado_activo(o.asociado_id)
 and o.estado<>'cancelada'
 order by o.created_at desc,o.mensualidad
 limit least(greatest(coalesce(p_limite,100),1),200);
$$;
revoke all on function partners.mis_confirmaciones_pago(integer) from public,anon;
grant execute on function partners.mis_confirmaciones_pago(integer) to authenticated;
revoke execute on function partners.mis_recibos(integer,integer) from public,anon,authenticated;
drop policy if exists asoc_rec_select on partners.recibos;
drop policy if exists alum_rec_select on partners.recibos;
drop policy if exists asoc_pagos_select on partners.pagos;
drop policy if exists asoc_obl_select on partners.obligaciones;
revoke execute on function public.pre_registrar(text,text,text) from public,anon,authenticated;
commit;