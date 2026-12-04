-- DT: aplicado en entorno temporal; pendiente regresion integral.
revoke execute on function partners.saldo_obligacion(uuid), partners.saldo_comision_disponible(uuid), partners.sincronizar_avisos(date), partners.cerrar_periodo(text) from authenticated;
