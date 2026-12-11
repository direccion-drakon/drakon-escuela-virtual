// Cliente TUS candidato: sin dependencias externas; no sobrescribe objetos.
export async function uploadVideo(supabase, path, file, mime, onProgress=()=>{}) {
 const endpoint=new URL('/storage/v1/upload/resumable',supabase.supabaseUrl);
 if(endpoint.hostname.endsWith('.supabase.co')) endpoint.hostname=endpoint.hostname.replace('.supabase.co','.storage.supabase.co');
 const {data:{user},error}=await supabase.auth.getUser();
 if(error||!user||!path.startsWith(user.id+'/')) throw Error('Sesión no autorizada');
 const key='drakon:tus:'+JSON.stringify([endpoint.href,user.id,path,file.name,file.size,file.lastModified,mime]);
 const chunk=6*1024*1024;
 async function request(url,method,headers={},body) {
  const {data:{session}}=await supabase.auth.getSession();
  if(!session||session.user.id!==user.id) throw Error('Recupera tu sesión');
  return fetch(url,{method,headers:{...headers,'Tus-Resumable':'1.0',Authorization:'Bearer '+session.access_token},body,redirect:'error'});
 }
 function safeUrl(value){const u=new URL(value,endpoint);if(u.origin!==endpoint.origin||!u.pathname.startsWith(endpoint.pathname+'/'))throw Error('URL TUS inválida');return u.href}
 let url=localStorage.getItem(key), offset=0;
 async function head(){const r=await request(url,'HEAD');if(r.status===404||r.status===410)return null;if(!r.ok)throw Error('TUS HEAD '+r.status);const o=Number(r.headers.get('Upload-Offset')),n=Number(r.headers.get('Upload-Length'));if(!r.headers.has('Upload-Offset')||!Number.isInteger(o)||o<0||o>file.size||n!==file.size)throw Error('Carga incompatible');return o}
 if(url){url=safeUrl(url);offset=await head();if(offset===null){localStorage.removeItem(key);url=null;offset=0}}
 if(!url){const metadata=Object.entries({bucketName:'aula-recursos',objectName:path,contentType:mime,cacheControl:'60'}).map(([k,v])=>k+' '+btoa(v)).join(',');const r=await request(endpoint.href,'POST',{'Upload-Length':String(file.size),'Upload-Metadata':metadata});if(r.status!==201||!r.headers.get('Location'))throw Error('TUS POST '+r.status);url=safeUrl(r.headers.get('Location'));localStorage.setItem(key,url)}
 onProgress(offset,file.size);
 let failures=0;
 while(offset<file.size){
  const end=Math.min(offset+chunk,file.size);
  try{
   const r=await request(url,'PATCH',{'Upload-Offset':String(offset),'Content-Type':'application/offset+octet-stream'},file.slice(offset,end));
   if(!r.ok)throw Error('TUS PATCH '+r.status);
   const next=Number(r.headers.get('Upload-Offset'));if(next!==end)throw Error('Offset inesperado');
   offset=next;failures=0;onProgress(offset,file.size);
  }catch(e){if(++failures>4)throw e;await new Promise(r=>setTimeout(r,1000*2**failures));const next=await head();if(next===null)throw Error('Carga expirada; vuelve a seleccionar el archivo');offset=next;onProgress(offset,file.size)}
 }
 localStorage.removeItem(key);
}
