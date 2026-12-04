// Orquestación de credencial y QR local; adaptadores exclusivamente de servidor.
import {crearCredencialRecibo} from './credencial-recibo.mjs';
import {enlaceVerificacion} from './verificar-recibo.mjs';
export function crearPreparadorQR({crypto,transact,verificarSesion,cifrar,descifrar,generarQR,base}){
 return async (sesion,folio)=>{
  const a=await verificarSesion(sesion);
  if(!a?.id||a.activo!==true||!['alumno','direccion_general'].includes(a.rol))throw Error('No autorizado');
  const token=await transact(async tx=>{
   const r=await tx.reciboPorFolio(folio);
   if(!r||r.estado!=='emitido'||(a.rol==='alumno'&&(!a.alumnoId||a.alumnoId!==r.alumnoId)))throw Error('No autorizado');
   const previa=await tx.credencialPorFolio(folio);
   if(previa)return descifrar(previa.cifrado,folio);
   const nueva=await crearCredencialRecibo(crypto);
   await tx.insertarCredencial({folio,hash:nueva.hash,cifrado:await cifrar(nueva.token,folio)});
   return nueva.token;
  });
  return generarQR(enlaceVerificacion(base,token));
 };
}
