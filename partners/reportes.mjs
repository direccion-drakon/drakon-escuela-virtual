// Indicadores locales sobre registros previamente validados; importes en centavos.
export function generarIndicadores(estado){
 const sumar=(xs,k)=>xs.reduce((s,x)=>s+x[k],0);
 const exigible=sumar(estado.obligaciones,'exigible'),ingresos=sumar(estado.pagos,'importe');
 const generadas=sumar(estado.comisiones.filter(c=>c.estado==='generada'),'monto');
 const pagadas=sumar(estado.liquidaciones.filter(l=>l.estado==='pagada'),'total');
 const autorizadas=sumar(estado.liquidaciones.filter(l=>l.estado==='autorizada'),'total');
 const asociados=estado.asociados.map(a=>{
 const referencias=estado.preinscripciones.filter(p=>p.asociadoId===a.id);
 const aceptados=referencias.filter(p=>p.estado==='aceptada').length;
 return {id:a.id,nombre:a.nombre,estado:a.estado,referencias:referencias.length,aceptados,conversion:referencias.length?aceptados/referencias.length:null,comisiones:sumar(estado.comisiones.filter(c=>c.asociadoId===a.id&&c.estado==='generada'),'monto'),liquidado:sumar(estado.liquidaciones.filter(l=>l.asociadoId===a.id&&l.estado==='pagada'),'total')};
 });
 const sedes=[...new Set(estado.preinscripciones.map(p=>p.sede))].map(sede=>({sede,referencias:estado.preinscripciones.filter(p=>p.sede===sede).length,aceptados:estado.preinscripciones.filter(p=>p.sede===sede&&p.estado==='aceptada').length}));
 return {exigible,ingresos,saldoPorCubrir:exigible-ingresos,comisionesGeneradas:generadas,liquidacionesPagadas:pagadas,liquidacionesAutorizadas:autorizadas,asociados,sedes};
}
