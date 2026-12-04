-- DT: aplicado en entorno temporal; pendiente regresion integral.
grant execute on all functions in schema partners to service_role;
do $$ declare f record; begin for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='partners' and has_function_privilege('authenticated',p.oid,'EXECUTE') loop execute format('grant execute on function %s to authenticated',f.sig); end loop; end $$;
revoke execute on all functions in schema partners from public, anon;
