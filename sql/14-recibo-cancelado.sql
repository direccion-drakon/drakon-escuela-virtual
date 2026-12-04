create or replace function partners.verificar_recibo_publico(p_token text) returns jsonb language sql security definer set search_path = pg_catalog, pg_temp as $$
select coalesce((select jsonb_build_object('valido',r.estado='emitido','estado',case when r.estado='cancelado' then 'cancelado' else 'valido' end,'folio',r.folio,'emisor','Grupo DRAKON') from partners.credenciales_recibo c join partners.recibos r on r.id=c.recibo_id where nullif(p_token,'') is not null and c.token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')),jsonb_build_object('valido',false,'estado','inexistente','folio',null,'emisor','Grupo DRAKON'));
$$;
revoke execute on function partners.verificar_recibo_publico(text) from public,anon,authenticated;
grant execute on function partners.verificar_recibo_publico(text) to service_role;
