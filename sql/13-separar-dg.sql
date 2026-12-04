create table partners.autorizaciones_dg (perfil_id uuid primary key references public.perfiles(id) on delete cascade);
alter table partners.autorizaciones_dg enable row level security;
revoke all on partners.autorizaciones_dg from public, anon, authenticated;
create or replace function partners.es_dg() returns boolean language sql stable security definer set search_path = pg_catalog, pg_temp as $$
select exists(select 1 from public.perfiles p join partners.autorizaciones_dg d on d.perfil_id=p.id where p.id=auth.uid() and p.rol='administrador' and p.autorizado is true and p.estado='autorizado');
$$;
