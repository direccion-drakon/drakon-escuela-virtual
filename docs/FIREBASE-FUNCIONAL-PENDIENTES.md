# OT-DT-HOSPEDAJE-03 — validación y requisitos funcionales
Fecha: 16 de diciembre de 2026.

## Vista visual validada
- Canal portal-visual en Firebase Hosting Spark: https://drakon-prueba-movil--portal-visual-h37gcykj.web.app/
- Fecha de expiración informada por Lu: 19 de diciembre de 2026, 11:39 CST.
- Verificación independiente: portada, tres logotipos cargados, navegación, acceso de alumno, gestión y asociados; no aparece Powered by Netlify.
- CSP con connect-src 'none' y form-action 'none'. No se autorizaron cuentas ni se cargaron datos reales.
- Se corrigió el texto de duración del curso en partners.html a 8 meses, y se reforzó el bloqueo visual de campos. Ambos cambios están en esta rama, pendientes de una futura publicación agrupada; no se modificó main.
- El aviso de Firebase Auth no bloquea esta vista: la plataforma emplea Supabase Auth, no Firebase Authentication.

## Requisitos antes de una prueba funcional con otra URL
El diagnóstico y la vista visual no validan el inicio de sesión, envío de invitaciones, carga de expedientes ni acceso al aula. Se inspeccionaron en modo lectura las funciones de Supabase. Entre las que dependen del origen permitido se encuentran ingreso-alumno, ingreso-ficha-pdf, invitar-instructor y descargar-contenido; revisar además drakon-mail, crear-alumno y descargar-trabajo. Las invitaciones de alumnos e instructores conservan el retorno a https://drakon.com.mx/cuenta.html. No agregar dominios temporales ni ampliar permisos en producción sin aprobación específica.

La opción preferida para una prueba en Firebase es un entorno aislado con datos ficticios, sin reutilizar un respaldo que contenga datos reales ni habilitar facturación. Si no hay entorno gratuito y aislado disponible, completar primero la inscripción real de prueba en la URL vigente. El dominio y los QR se mantienen sin cambios. Toda autorización futura de orígenes debe ser por hostname exacto, no por comodines. La migración del dominio no está autorizada.

## Criterios de aceptación pendientes
1. Alumno: prerregistro público, recepción panel/correo DG, autorización, correo de invitación, elección manual de contraseña, ficha y documentos ficticios, PDF y acceso.
2. Asociado: prerregistro vinculado automáticamente, visualización solo de sus referidos, sin información privada ajena.
3. Instructor y alumno: verificar agenda filtrada por las asignaciones autorizadas de grupo, sede y horario.
4. Dirección General: verificar las tres sedes y gestión de clases, asignar grupos e instructores con los datos que DG confirme, nunca inventar.
5. QR, credenciales, PDFs, correo y materiales: comprobar rutas originales y descargas autorizadas sin alterar configuración institucional.
6. Publicar el portal funcional solo después de confirmar la prueba y obtener aprobación expresa para cualquier cambio de acceso, DNS o backend. Mantener Spark, sin tarjeta ni costos adicionales.
