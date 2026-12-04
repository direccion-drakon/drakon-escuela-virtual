-- DT: aplicado y verificado en entorno temporal; pendiente prueba HTTP.
revoke execute on function partners.verificar_credencial_asociado(text) from public, anon, authenticated;
grant execute on function partners.verificar_credencial_asociado(text) to service_role;
