// Cifrado autenticado para credenciales QR. Clave AES-GCM de servidor, nunca del navegador.
export function crearCifradoCredencial(crypto,key){
 const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
 return {
 async cifrar(token,folio){const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(folio)},key,enc.encode(token));return {iv:Array.from(iv),data:Array.from(new Uint8Array(data))};},
 async descifrar(c,folio){return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(c.iv),additionalData:enc.encode(folio)},key,Uint8Array.from(c.data)));}
 };
}
