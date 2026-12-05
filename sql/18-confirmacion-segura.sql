do $$ declare d text; begin
select pg_get_functiondef('partners.confirmar_liquidacion(uuid,text,text)'::regprocedure) into d;
if strpos(d,'where id = p_liquidacion_id;')=0 or strpos(d,'where fecha >= v_mes_sig and es_habil is true')=0 then raise exception 'unexpected definition'; end if;
d:=replace(d,'select * into v_liq from partners.liquidaciones where id = p_liquidacion_id;','select * into v_liq from partners.liquidaciones where id = p_liquidacion_id for update;');
d:=replace(d,'if v_sembrado then','if (select count(*) from partners.calendario_dias_habiles where fecha >= v_mes_sig and fecha < v_mes_sig + interval ''1 month'') <> extract(day from (v_mes_sig + interval ''1 month - 1 day'')) then raise exception ''calendario_incompleto''; end if; if v_sembrado then');
d:=replace(d,'where fecha >= v_mes_sig and es_habil is true','where fecha >= v_mes_sig and fecha < v_mes_sig + interval ''1 month'' and es_habil is true');
d:=replace(d,'if v_limite is not null and v_hoy > v_limite then','if v_limite is null then raise exception ''calendario_sin_cinco_dias_habiles''; end if; if v_hoy < v_mes_sig or v_hoy > v_limite then');
execute d; end $$;