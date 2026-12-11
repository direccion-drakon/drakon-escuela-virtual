const fileLimit = 25 * 1024 * 1024;
const videoLimit = 512 * 1024 * 1024;
const chunkSize = 6 * 1024 * 1024;
const resumableVideos = new Set(['video/mp4', 'video/webm']);

async function uploadVideo(supabase, file, mime, path, onProgress) {
 const {Upload} = await import('https://cdn.jsdelivr.net/npm/tus-js-client@4.3.1/+esm');
 const endpoint = new URL(supabase.supabaseUrl);
 if (/^[a-z0-9-]+\.supabase\.co$/.test(endpoint.hostname)) {
  endpoint.hostname = endpoint.hostname.replace('.supabase.co', '.storage.supabase.co');
 }
 endpoint.pathname = '/storage/v1/upload/resumable';

 return new Promise((resolve, reject) => {
  const upload = new Upload(file, {
   endpoint: endpoint.href,
   chunkSize,
   retryDelays: [0, 3000, 5000, 10000, 20000],
   removeFingerprintOnSuccess: true,
   fingerprint: async () => JSON.stringify([endpoint.href, path, file.name, file.size, file.lastModified]),
   metadata: {bucketName: 'aula-recursos', objectName: path, contentType: mime, cacheControl: '60'},
   async onBeforeRequest(request) {
    const {data, error} = await supabase.auth.getSession();
    if (error || !data?.session?.access_token) throw Error('Inicia sesión para reanudar la carga.');
    request.setHeader('Authorization', 'Bearer ' + data.session.access_token);
    request.setHeader('apikey', supabase.supabaseKey);
   },
   onProgress,
   onError: reject,
   onSuccess: resolve
  });

  upload.findPreviousUploads().then(previous => {
   // Hosted Supabase expires resumable uploads after 24 hours.
   const active = previous.find(item => Date.now() - Date.parse(item.creationTime) < 23 * 60 * 60 * 1000);
   if (active) upload.resumeFromPreviousUpload(active);
   upload.start();
  }).catch(reject);
 });
}
const supportedTypes = new Set([
 'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
 'video/mp4', 'video/webm', 'audio/mpeg', 'audio/mp4'
]);
const videoByExtension = new Map([['mp4', 'video/mp4'], ['webm', 'video/webm']]);

function materialMime(file) {
 const mime = file.type.toLowerCase();
 if (mime && mime !== 'application/octet-stream') return mime;
 return videoByExtension.get(file.name.split('.').pop().toLowerCase()) || mime;
}
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function createMaterialesBackend(supabase){
 async function auth(){const {data,error}=await supabase.auth.getUser();if(error||!data?.user?.id)throw Error('Inicia sesión para consultar material.');return data.user}
 async function rpc(name,args){await auth();const {data,error}=await supabase.rpc(name,args);if(error)throw Error(error.message||'No se pudo guardar el material.');return data}
 return {
 async list(module,{cursor=null,session=undefined,publishedOnly=false}={}){if(!Number.isInteger(module)||module<1||module>8)throw Error('Selecciona un módulo.');await auth();let q=supabase.from('aula_materiales').select('id,modulo,sesion,titulo,descripcion,formato,mime,bytes,ruta,enlace,estado,creado_en').eq('modulo',module).order('creado_en',{ascending:false}).order('id',{ascending:false}).limit(51);if(publishedOnly)q=q.eq('estado','publicado');if(session===null)q=q.is('sesion',null);else if(session!==undefined){if(!Number.isInteger(session)||Math.ceil(session/8)!==module)throw Error('Selecciona una sesión del módulo.');q=q.eq('sesion',session)}if(cursor){if(!uuid(cursor.id)||!Number.isFinite(Date.parse(cursor.time)))throw Error('Página no válida.');const time=new Date(cursor.time).toISOString();q=q.or('creado_en.lt.'+time+',and(creado_en.eq.'+time+',id.lt.'+cursor.id+')')}const {data,error}=await q;if(error)throw Error('No se pudo consultar el material.');const rows=(data||[]).slice(0,50),last=rows.at(-1);return {rows,next:data?.length>50?{time:last.creado_en,id:last.id}:null}},
 async add({id, eventId, module, session = null, title, description = '', file = null, url = null, onProgress}) {
  const validSession = session === null || (
   Number.isInteger(session) && session >= 1 && session <= 64 &&
   Math.floor((session - 1) / 8) + 1 === module
  );
  if (!uuid(id) || !uuid(eventId) || !Number.isInteger(module) || module < 1 ||
      module > 8 || !validSession || typeof title !== 'string' ||
      title.trim().length < 3 || title.trim().length > 150 ||
      typeof description !== 'string' || description.length > 1500 ||
      Boolean(file) === Boolean(url)) {
   throw Error('Revisa el módulo, título y material.');
  }

  const mime = file ? materialMime(file) : null;
  const isVideo = resumableVideos.has(mime);
  const limit = isVideo ? videoLimit : fileLimit;
  if (file && (!Number.isInteger(file.size) || file.size < 1 || file.size > limit)) {
   throw Error('El archivo debe tener contenido y pesar hasta ' + (isVideo ? '512 MiB.' : '25 MiB.'));
  }
  if (file && !supportedTypes.has(mime)) {
   throw Error('Selecciona un PDF, una imagen, un video MP4 o WebM, o un audio MP3 o M4A.');
  }
  if (url) {
   const u = new URL(url);
   if (u.protocol !== 'https:' || u.username || u.password || url.length > 2000) {
    throw Error('Usa un enlace HTTPS sin credenciales.');
   }
  }

  const material = await rpc('aula_reservar_material', {
   p_id: id, p_modulo: module, p_sesion: session, p_titulo: title.trim(),
   p_descripcion: description, p_formato: file ? 'archivo' : 'enlace',
   p_mime: mime, p_bytes: file?.size ?? null, p_enlace: url
  });
  if (!file || material.estado !== 'subiendo') return material;

  await auth();
  const body = file.type === mime ? file : file.slice(0, file.size, mime);
  let uploadError;
  try {
   if (isVideo && file.size > chunkSize) {
    await uploadVideo(supabase, file, mime, material.ruta, onProgress);
   } else {
    const upload = await supabase.storage.from('aula-recursos').upload(material.ruta, body, {
     contentType: mime, upsert: false, cacheControl: '60'
    });
    uploadError = upload.error;
   }
  } catch (error) {
   uploadError = error;
  }

  // A lost response or duplicate can occur after the object was stored.
  // The RPC checks the stored size and MIME before accepting the draft.
  try {
   return await rpc('aula_estado_material', {
    p_evento: eventId, p_material: id, p_estado: 'borrador'
   });
  } catch (error) {
   if (!uploadError) throw error;
   const detail = uploadError.message ? ' (' + uploadError.message + ')' : '';
   throw Error('No se confirmó la carga. Conserva el archivo y vuelve a intentar.' + detail);
  }
 },
 state({eventId,id,state}){if(!uuid(eventId)||!uuid(id)||!['borrador','publicado','archivado'].includes(state))throw Error('Cambio de material no válido.');return rpc('aula_estado_material',{p_evento:eventId,p_material:id,p_estado:state})},
 async videoUrl(path) {
  if (typeof path !== 'string' || !/^[0-9a-f-]+\/[0-9a-f-]+\/recurso\.(mp4|webm)$/i.test(path)) {
   throw Error('Video no válido.');
  }
  await auth();
  const {data,error} = await supabase.storage.from('aula-recursos').createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw Error('El video no está disponible para tu cuenta.');
  return data.signedUrl;
 },
 async openFile(path){if(typeof path!=='string'||!path||path.length>300||!path.split('/').every(x=>/^[A-Za-z0-9_.-]+$/.test(x)&&x!=='.'&&x!=='..'))throw Error('Archivo no válido.');await auth();const {data,error}=await supabase.storage.from('aula-recursos').download(path);if(error||!data)throw Error('El archivo no está disponible para tu cuenta.');return data}
 };
}
