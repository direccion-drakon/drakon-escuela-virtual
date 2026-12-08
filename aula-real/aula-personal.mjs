export function createPersonalBackend(supabase){
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 async function call(name,args={}){const {data,error}=await supabase.auth.getUser();if(error||!data?.user?.id)throw Error('Inicia sesión para administrar instructores.');const r=await supabase.rpc(name,args);if(r.error)throw Error(r.error.message||'No se pudo guardar el cambio.');return r.data}
 return {list:()=>call('aula_personal'),setState({id,instructorId,state,reason}){if(!uuid(id)||!uuid(instructorId)||!['autorizado','suspendido'].includes(state)||typeof reason!=='string'||reason.trim().length<3||reason.trim().length>400)throw Error('Revisa el instructor y escribe el motivo.');return call('aula_estado_instructor',{p_id:id,p_instructor:instructorId,p_estado:state,p_motivo:reason.trim()})}};
}
