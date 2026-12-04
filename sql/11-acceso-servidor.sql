grant usage on schema partners to service_role;
grant select (id,folio,concepto,mensualidad,importe,fecha,estado,inscripcion_id) on partners.recibos to service_role;
grant select (id,token_hash,cifrado,key_id,recibo_id) on partners.credenciales_recibo to service_role;
