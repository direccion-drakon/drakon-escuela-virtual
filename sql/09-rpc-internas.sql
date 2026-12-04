-- DT: aplicado en entorno temporal; pendiente regresion integral.
revoke execute on function partners.auditar(text,uuid,text,uuid,text,text,jsonb), partners.registrar_credencial_recibo(uuid,text,jsonb,text) from authenticated;
