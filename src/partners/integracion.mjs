// Integración local de prueba. El actor no representa autenticación real.
// CORRECCIÓN H4 (INC-04, INC-21) e INC-03: la aceptación exige
// duracionMeses (6, 7 u 8) y vencimientos explícitos: inscripcion (una
// fecha) y mensualidades (una fecha por mensualidad, tantas como la
// duración). Cada obligación guarda su vence y su duracionMeses.
// ADVERTENCIA: este es un MODELO LOCAL de referencia. En producción las
// obligaciones las crea la RPC aceptar_preinscripcion en el servidor,
// vinculada a una inscripcion UUID existente (INC-13: sin alumnos
// paralelos). Este módulo NO se usa en el portal ni en el navegador.
export function aceptarPreinscripcion(estado,{folio,alumnoId,actor,fecha,duracionMeses,vencimientos}){
 if(actor?.rol!=='direccion_general'||!actor.id)throw Error('No autorizado');
 if(typeof alumnoId!=='string'||!alumnoId.trim()||!Number.isFinite(fecha))throw Error('Datos inválidos');
 if(![6,7,8].includes(duracionMeses))throw Error('Duración inválida: solo 6, 7 u 8 meses');
 if(!vencimientos||!Number.isFinite(vencimientos.inscripcion)||!Array.isArray(vencimientos.mensualidades)||vencimientos.mensualidades.length!==duracionMeses)throw Error('Vencimientos incompletos: se exige una fecha por mensualidad');
 if(vencimientos.mensualidades.some(v=>!Number.isFinite(v)))throw Error('Vencimiento inválido');
 const p=estado.preinscripciones.find(x=>x.folio===folio);
 if(!p||p.estado!=='pendiente'||fecha<p.fecha||fecha>p.vence)throw Error('Pre-registro no elegible');
 if(estado.alumnos.some(a=>a.id===alumnoId||a.curp===p.curp))throw Error('Alumno existente: revisión administrativa requerida');
 const obligaciones=[{tipo:'inscripcion',mensualidad:0,exigible:40000,vence:vencimientos.inscripcion},...Array.from({length:duracionMeses},(_,i)=>({tipo:'mensualidad',mensualidad:i+1,exigible:140000,vence:vencimientos.mensualidades[i]}))].map(o=>({...o,duracionMeses,id:alumnoId+':'+o.mensualidad,alumnoId,asociadoId:p.asociadoId}));
 if(obligaciones.some(o=>estado.obligaciones.some(x=>x.id===o.id)))throw Error('Obligación duplicada');
 return {...estado,alumnos:[...estado.alumnos,{id:alumnoId,curp:p.curp,nombre:p.nombre,sede:p.sede,asociadoId:p.asociadoId,estadoEscolar:'aceptado',accesoAcademico:'pendiente'}],preinscripciones:estado.preinscripciones.map(x=>x.folio===folio?{...x,estado:'aceptada',alumnoId}:x),obligaciones:[...estado.obligaciones,...obligaciones],auditoria:[...(estado.auditoria??[]),{accion:'aceptar_preinscripcion',folio,alumnoId,actorId:actor.id,fecha,duracionMeses}]};
}
