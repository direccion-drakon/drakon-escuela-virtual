export function createDiarioBackend(supabase){
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 function key(student,session,date){if(!uuid(student)||!Number.isInteger(session)||session<1||session>64||!/^\d{4}-\d{2}-\d{2}$/.test(date)||(!Number.isFinite(Date.parse(date+'T12:00:00Z'))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date))throw Error('Revisa alumno, sesión y fecha.')}
 async function call(name,args){const {data,error}=await supabase.auth.getUser();if(error||!data?.user?.id)throw Error('Inicia sesión para consultar el registro diario.');const r=await supabase.rpc(name,args);if(r.error)throw Error(r.error.message||'No se pudo guardar el registro.');return r.data}
 return {
 sheet(student,session,date){key(student,session,date);return call('aula_diario_ficha',{p_alumno:student,p_sesion:session,p_fecha:date})},
 history(student,{before=null,limit=50}={}){if(!uuid(student)||!Number.isInteger(limit)||limit<1||limit>100||(before!==null&&!/^[1-9][0-9]*$/.test(String(before))))throw Error('Revisa alumno y página.');return call('aula_diario_historial',{p_alumno:student,p_antes:before,p_limite:limit})},
 save({id,student,session,date,previous=null,data}){key(student,session,date);if(!uuid(id)||(previous!==null&&!uuid(previous))||!data||Array.isArray(data)||typeof data!=='object')throw Error('Registro no válido.');return call('aula_guardar_diario',{p_id:id,p_alumno:student,p_sesion:session,p_fecha:date,p_anterior:previous,p_datos:data})}
 };
}
