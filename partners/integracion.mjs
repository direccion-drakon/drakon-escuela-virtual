// Integración local de prueba. El actor no representa autenticación real.
export function aceptarPreinscripcion(estado,{folio,alumnoId,actor,fecha}){
 if(actor?.rol!=='direccion_general'||!actor.id)throw Error('No autorizado');
 if(typeof alumnoId!=='string'||!alumnoId.trim()||!Number.isFinite(fecha))throw Error('Datos inválidos');
 const p=estado.preinscripciones.find(x=>x.folio===folio);
 if(!p||p.estado!=='pendiente'||fecha<p.fecha||fecha>p.vence)throw Error('Pre-registro no elegible');
 if(estado.alumnos.some(a=>a.id===alumnoId||a.curp===p.curp))throw Error('Alumno existente: revisión administrativa requerida');
 const obligaciones=[{tipo:'inscripcion',mensualidad:0,exigible:40000},...Array.from({length:8},(_,i)=>({tipo:'mensualidad',mensualidad:i+1,exigible:140000}))].map(o=>({...o,id:alumnoId+':'+o.mensualidad,alumnoId,asociadoId:p.asociadoId}));
 if(obligaciones.some(o=>estado.obligaciones.some(x=>x.id===o.id)))throw Error('Obligación duplicada');
 return {...estado,alumnos:[...estado.alumnos,{id:alumnoId,curp:p.curp,nombre:p.nombre,sede:p.sede,asociadoId:p.asociadoId,estadoEscolar:'aceptado',accesoAcademico:'pendiente'}],preinscripciones:estado.preinscripciones.map(x=>x.folio===folio?{...x,estado:'aceptada',alumnoId}:x),obligaciones:[...estado.obligaciones,...obligaciones],auditoria:[...(estado.auditoria??[]),{accion:'aceptar_preinscripcion',folio,alumnoId,actorId:actor.id,fecha}]};
}
