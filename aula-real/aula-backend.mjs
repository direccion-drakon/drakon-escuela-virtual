// Adaptador de lanzamiento: requiere el cliente Supabase existente y RPC instaladas.
// No contiene claves, no acepta demo01 y no recurre al almacenamiento del prototipo.
export function createAulaBackend(supabase){
 if(!supabase?.auth?.getUser||typeof supabase.rpc!=='function')throw new Error('Se requiere el cliente autenticado del aula.');
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 async function call(name,args){const {data:user,error:authError}=await supabase.auth.getUser();if(authError||!user?.user?.id)throw new Error('Inicia sesión para consultar el aula.');const {data,error}=await supabase.rpc(name,args);if(error){const e=new Error(error.message||'No se pudo completar la operación del aula.');e.code=error.code;throw e}return data}
 return {
  state(alumnoId){if(alumnoId!==undefined&&!uuid(alumnoId))throw new Error('Identificador de alumno no válido.');return call('aula_estado_modulos',alumnoId?{p_alumno:alumnoId}:{})},
  recordResult({id,studentId,module,result,evidence}){if(!uuid(id)||!uuid(studentId)||!Number.isInteger(module)||module<1||module>8||!['aprobado','no_aprobado','pendiente'].includes(result)||typeof evidence!=='string'||evidence.trim().length<3||evidence.trim().length>1000)throw new Error('Revisa los datos de la evaluación.');return call('aula_registrar_resultado',{p_id:id,p_alumno:studentId,p_modulo:module,p_resultado:result,p_evidencia:evidence.trim()})},
  recordReview({id,assessmentId,result,evidence}){if(!uuid(id)||!uuid(assessmentId)||!['favorable','no_favorable'].includes(result)||typeof evidence!=='string'||evidence.trim().length<3||evidence.trim().length>1000)throw new Error('Revisa los datos del dictamen.');return call('aula_dictaminar_modulo',{p_id:id,p_evaluacion:assessmentId,p_resultado:result,p_evidencia:evidence.trim()})}
 };
}
