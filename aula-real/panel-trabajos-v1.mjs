export function mountTrabajos(host, clienteSupabase, idUsuarioActual) {
  host.innerHTML = "<section id=\"misTrabajos\">\n  <div class=\"card\" style=\"max-width:600px;margin:auto;\">\n    <h2 style=\"text-align:center;\">Mis trabajos</h2>\n    <p class=\"notice\">Entrega tus trabajos en PDF o PNG (máximo 10 MB).\n      Lo que entregas queda guardado como evidencia: no se puede borrar\n      ni sobrescribir desde aquí. Si entregas de nuevo un archivo con\n      el mismo nombre, se guarda como una versión nueva\n      (trabajo-v2.pdf, trabajo-v3.pdf…): la versión original nunca se\n      toca. Para descargar una versión concreta, escribe su nombre\n      exacto abajo.</p>\n\n    <label for=\"archivoTrabajo\">Subir un trabajo nuevo</label>\n    <input type=\"file\" id=\"archivoTrabajo\" accept=\".pdf,.png\"\n      style=\"width:100%;padding:14px;margin:10px 0;\">\n    <button class=\"btn\" type=\"button\" id=\"botonSubirTrabajo\"\n      style=\"width:100%;margin:10px 0;border:0;\">\n      Subir mi trabajo\n    </button>\n\n    <label for=\"nombreDescarga\">Descargar uno de mis trabajos</label>\n    <input type=\"text\" id=\"nombreDescarga\" maxlength=\"100\"\n      placeholder=\"nombre-del-archivo.pdf (o trabajo-v2.pdf)\"\n      style=\"width:100%;padding:14px;margin:10px 0;border-radius:6px;\">\n    <button class=\"btn\" type=\"button\" id=\"botonDescargarTrabajo\"\n      style=\"width:100%;margin:10px 0;border:0;\">\n      Descargar mi trabajo\n    </button>\n\n    <p id=\"mensajeTrabajos\" role=\"status\"></p>\n  </div>\n</section>\n\n";
  const URL_DESCARGAR_TRABAJO = clienteSupabase.supabaseUrl + '/functions/v1/descargar-trabajo';
  const buscar = id => host.querySelector('#' + id);
  // --- Mis trabajos (TAREA 01.8, punto 3) ---
  const mensajeTrabajos = buscar('mensajeTrabajos');
  
  function nombreArchivoValido(nombre) {
    if (!nombre || nombre.length > 100) return false;
    if (nombre.includes('/') || nombre.includes('\\')) return false;
    if (nombre.includes('..')) return false;
    return true;
  }
  
  async function subirTrabajo() {
    const input = buscar('archivoTrabajo');
    const archivo = input.files && input.files[0];
    if (!archivo) {
      mensajeTrabajos.textContent = 'Elige primero un archivo PDF o PNG.';
      return;
    }
    if (archivo.type !== 'application/pdf' && archivo.type !== 'image/png') {
      mensajeTrabajos.textContent = 'Solo se permiten archivos PDF o PNG.';
      return;
    }
    if (archivo.size > 10 * 1024 * 1024) {
      mensajeTrabajos.textContent = 'El archivo supera los 10 MB permitidos.';
      return;
    }
    if (!idUsuarioActual) {
      mensajeTrabajos.textContent = 'Inicia sesión de nuevo para subir tu trabajo.';
      return;
    }
    mensajeTrabajos.textContent = 'Subiendo...';
    // upsert: false — lo entregado nunca se sobrescribe. Si ya existe un
    // trabajo con ese nombre, la subida se reintenta como una versión
    // nueva (trabajo-v2.pdf, trabajo-v3.pdf…): la original queda intacta
    // (TAREA 01.9, punto 3; sujeto a aprobación institucional).
    // El intento fallido no crea ningún objeto: solo el nombre libre se
    // sube. No se usa storage.list() porque la migración 01.7 quitó la
    // política SELECT de tareas-alumnos (por eso la descarga va por la
    // función); el error de duplicado es lo que dice que el nombre está
    // ocupado. Cada reintento sube el archivo de nuevo (máx. 10 MB por
    // intento); en la práctica una reentrega son uno o dos intentos.
    let nombreDestino = archivo.name;
    let version = 1;
    for (;;) {
      const { error } = await clienteSupabase.storage
        .from('tareas-alumnos')
        .upload(idUsuarioActual + '/' + nombreDestino, archivo, {
          upsert: false,
          contentType: archivo.type
        });
      if (!error) break;
      if (esErrorDuplicado(error) && version < 100) {
        version += 1;
        nombreDestino = nombreVersionado(archivo.name, version);
        continue;
      }
      mensajeTrabajos.textContent =
        'No se pudo subir: intenta de nuevo o avisa al administrador.';
      return;
    }
    mensajeTrabajos.textContent = version === 1
      ? 'Trabajo "' + archivo.name + '" entregado correctamente.'
      : 'Ya tenías "' + archivo.name + '": tu corrección se guardó como "' +
        nombreDestino + '". La versión original no se tocó.';
    input.value = '';
  }
  
  // "trabajo.pdf" + 2 -> "trabajo-v2.pdf"; sin extensión -> "trabajo-v2".
  function nombreVersionado(nombre, version) {
    const punto = nombre.lastIndexOf('.');
    if (punto <= 0) return nombre + '-v' + version;
    return nombre.slice(0, punto) + '-v' + version + nombre.slice(punto);
  }
  
  // ¿El error de subida es "ese nombre ya existe"?
  // CORRECCIÓN 01.9-9 (hallazgo real en navegador): el Storage devuelve
  // HTTP 400 con cuerpo {"statusCode":"409","error":"Duplicate",
  // "message":"The resource already exists","code":"KeyAlreadyExists"}.
  // supabase-js pone en error.message SOLO "The resource already exists",
  // que NO contiene la palabra "duplicate": comprobar solo error.message
  // con /duplicate/i nunca detectaba el duplicado (el código original de
  // la 01.8 tenía el mismo defecto latente; su mensaje de "ya existe"
  // nunca llegaba a mostrarse). Se revisan todos los campos del error.
  function esErrorDuplicado(error) {
    if (!error) return false;
    const texto = [error.message, error.error, error.code,
      error.statusCode, error.status].filter(Boolean).join(' ');
    return /duplicate|already exists|KeyAlreadyExists/i.test(texto);
  }
  
  async function descargarTrabajo() {
    const nombre = buscar('nombreDescarga').value.trim();
    if (!nombreArchivoValido(nombre)) {
      mensajeTrabajos.textContent =
        'Escribe solo el nombre del archivo (p. ej. trabajo.pdf), sin carpetas.';
      return;
    }
    if (!idUsuarioActual) {
      mensajeTrabajos.textContent = 'Inicia sesión de nuevo para descargar tu trabajo.';
      return;
    }
    const { data: { session } } = await clienteSupabase.auth.getSession();
    if (!session) {
      mensajeTrabajos.textContent = 'Tu sesión caducó. Inicia sesión de nuevo.';
      return;
    }
    mensajeTrabajos.textContent = 'Descargando...';
    let res;
    try {
      res = await fetch(URL_DESCARGAR_TRABAJO, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + session.access_token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          bucket: 'tareas-alumnos',
          ruta: idUsuarioActual + '/' + nombre
        })
      });
    } catch {
      mensajeTrabajos.textContent = 'Error de conexión al descargar.';
      return;
    }
    if (!res.ok) {
      let detalle = '';
      try {
        const d = await res.json();
        detalle = d && d.error ? ': ' + d.error : '';
      } catch { /* sin detalle */ }
      mensajeTrabajos.textContent =
        'No se pudo descargar el archivo' + detalle + '.';
      return;
    }
    const blob = await res.blob();
    const enlace = document.createElement('a');
    const url = URL.createObjectURL(blob);
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    mensajeTrabajos.textContent = 'Descarga de "' + nombre + '" iniciada.';
  }
  
  buscar('botonSubirTrabajo')
    .addEventListener('click', subirTrabajo);
  buscar('botonDescargarTrabajo')
    .addEventListener('click', descargarTrabajo);
  
  
  return {destroy(){host.replaceChildren();}};
}
