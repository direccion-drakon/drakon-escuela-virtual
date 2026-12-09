// Sincroniza paneles de la misma cuenta; no comparte datos entre clientes.
const listeners=new WeakMap();
export function observeModuleChanges(client,listener){
 let own=listeners.get(client);if(!own){own=new Set();listeners.set(client,own)}own.add(listener);
 return ()=>{own.delete(listener);if(!own.size)listeners.delete(client)};
}
export function notifyModuleChange(client,studentId){
 for(const listener of listeners.get(client)||[])listener(studentId);
}
