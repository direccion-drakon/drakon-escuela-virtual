-- Bloqueo determinista de comisiones antes de validar saldo.
do $$ declare d text; begin
select pg_get_functiondef('partners.preparar_liquidacion(uuid,text,uuid[],integer[])'::regprocedure) into d;
if strpos(d,'order by id for update')>0 then return; end if;
if strpos(d,'for v_i in 1..cardinality(p_comision_ids) loop')=0 then raise exception 'unexpected definition'; end if;
d:=regexp_replace(d,'for v_i in 1\.\.cardinality\(p_comision_ids\) loop','perform id from partners.comisiones where id = any(p_comision_ids) order by id for update; for v_i in 1..cardinality(p_comision_ids) loop');
execute d;
end $$;