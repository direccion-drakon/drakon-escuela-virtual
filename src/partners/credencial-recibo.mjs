// Exclusivamente servidor: crypto debe ser Web Crypto confiable.
export async function crearCredencialRecibo(crypto){
 const bytes=crypto.getRandomValues(new Uint8Array(32));
 const token=base64url(bytes);
 return {token,hash:await hashCredencial(crypto,token)};
}
function base64url(bytes){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
 let out='',v=0,bits=0;for(const b of bytes){v=(v<<8)|b;bits+=8;while(bits>=6){bits-=6;out+=alphabet[(v>>>bits)&63];}}
 if(bits)out+=alphabet[(v<<(6-bits))&63];return out;
}
export async function hashCredencial(crypto,token){
 if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error('Credencial inválida');
 const bytes=Uint8Array.from(token,c=>c.charCodeAt(0));
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export function crearBusquedaVerificacion({crypto,buscarPorHash}){
 return async token=>buscarPorHash(await hashCredencial(crypto,token));
}
