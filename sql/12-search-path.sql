alter function partners.consumir_limite(text,integer,integer,timestamptz) set search_path = pg_catalog, pg_temp;
alter function partners.consumir_limites(jsonb,timestamptz) set search_path = pg_catalog, pg_temp;
alter function partners.periodo_comision(timestamptz) set search_path = pg_catalog, pg_temp;
alter function partners.proponer_vencimientos(date,integer) set search_path = pg_catalog, pg_temp;
alter function partners.tocar_updated_at() set search_path = pg_catalog, pg_temp;
