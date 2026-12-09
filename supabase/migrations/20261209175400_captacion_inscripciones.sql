create or replace function public.dg_captacion_inscripciones(p_ids uuid[])
returns table(inscripcion_id uuid, asociado text) language plpgsql stable security definer set search_path=pg_catalog as $$
begin
 if not partners.es_dg() then raise exception 'Solo Dirección General' using errcode='42501';end if;
 return query select i.id,a.nombre from public.inscripciones i
 left join lateral(select p.asociado_id from partners.preinscripciones p
 where p.id=i.preinscripcion_partners_id or p.inscripcion_id=i.id order by p.created_at desc limit 1) pr on true
 left join partners.asociados a on a.id=pr.asociado_id
 where i.id=any(p_ids);
end $$;
revoke all on function public.dg_captacion_inscripciones(uuid[]) from public,anon;
grant execute on function public.dg_captacion_inscripciones(uuid[]) to authenticated;