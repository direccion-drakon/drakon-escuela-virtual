# Módulo de demostración de la app DRAKON

Ruta de producción propuesta: `https://drakon.com.mx/prueba-app.html` (también `/prueba-app`). Acceso desde menú principal «Prueba de la app» una vez desplegado. Es una herramienta para pruebas voluntarias y retroalimentación; no comprueba inscripción en Google Play ni reemplaza el uso de la app real.

- Agenda simulada por sede, turno y rol; las clases son ficticias.
- Lección demostrativa con ejercicio interactivo.
- Ficha ficticia con guardado y restauración locales.
- PDF de ejemplo sin folio, QR, identidad ni validez oficial; apertura, descarga y selector local.
- Resultados declarados por el tester, sin afirmar éxito automáticamente. El reporte se descarga o se prepara en el cliente de correo para que el usuario decida si lo envía. No se transmiten datos al sistema, no se solicita registro ni se conecta Supabase, no se generan pagos y no se modifican expedientes.

Privacidad: el avance y comentarios quedan en localStorage bajo una clave independiente, borrable desde el módulo. No se suben documentos ni se lee el contenido del archivo seleccionado. No se recopilan nombres, correos ni identificadores; los comentarios voluntarios no deben contener datos personales. El módulo queda aislado mediante Content-Security-Policy (connect-src 'none'; form-action 'none'; sin servicios externos).

## Validación y publicación (Lu / Dirección Técnica)

1. Revisar compatibilidad con la rama de preparación de la app y los cambios de producción aprobados; no sobrescribir cambios concurrentes.
2. Ejecutar `python3 app-play/test_app_assets.py`, `python3 app-play/test_tester_module.py`, `node app-play/test_tester_logic.cjs` y, en un entorno con Chromium funcional, `python3 app-play/test_tester_module.py --browser`.
3. Compilar checkout limpio con `python3 scripts/firebase-production-build.py`; validar salida con HTML, CSS, JS y PDF, y que no entren archivos de documentación/test internos.
4. Desplegar exclusivamente en Firebase Hosting Spark mediante la configuración de producción aprobada. Verificar HTTPS, ambas rutas y que el menú principal tenga el enlace. Probar desde móvil real: agenda con sede/rol, ejercicio, formulario, descarga y selector PDF, guardar/recargar, reporte y borrado. No enviar datos reales ni modificar correo, DNS, Auth, Supabase, expedientes, usuarios o QR.
5. Durante la pista cerrada, incluir 12+ testers que se mantengan inscritos continuamente 14 días; invitar un margen suficiente. Cada tester instalará la app desde Google Play y la usará genuinamente; probar también las funciones reales que tenga autorizadas, en lugar de limitarse a este demo. Analizar incidentes y corregirlos. Google evalúa acceso a producción posteriormente.

El módulo no requiere crear cuentas ficticias, cambios de backend, costos, ni tarjetas.


## Recorrido aislado v2 para revisión

La sección «Explorar los cuatro perfiles» de `prueba-app.html#revisor` incorpora un expediente sintético compartido en el dispositivo. No es autenticación real: el selector cambia vistas de demostración, no roles ni permisos del sistema.
- Asociado: prerregistro, confirmación ficticia de pago, consulta de comisiones y liquidación.
- Administración: autorizar/rechazar prerregistro, avance escolar, recurso de ejemplo, pago/recibo de muestra, comisión y liquidación simuladas.
- Alumno: ficha ficticia, ocho módulos con sus nombres del aula, lección de ejemplo, evaluación teórica, evidencia sintética, progreso y descarga del PDF.
- Instructor: material de ejemplo, asistencia, evidencia, guía y lista de cotejo; solo permite aprobar la práctica después de la teoría, evidencia y asistencia. La aprobación habilita el módulo 2.
- Almacenamiento exclusivo de la clave local `drakon-review-sandbox-v2`, restauración independiente, sin identificadores personales, conexión, cuentas, correo automático ni escrituras de producción.
- El PDF original de muestra se conserva. No se crean comprobantes, credenciales o constancias oficiales.

Pruebas: `node app-play/test_review_logic.cjs`, `node app-play/test_tester_logic.cjs`, `python3 app-play/test_tester_module.py`. En un entorno con Chromium funcional, ejecutar también `python3 app-play/test_review_sandbox.py` y `python3 app-play/test_tester_module.py --browser`. El DOM doble verifica transiciones y persistencia; no sustituye pruebas visuales en Android o el cotejo con el backend real.

**Revisión Play Console:** esta experiencia permite probar operaciones representativas pero no proporciona acceso a todos los contenidos y funciones reales de las áreas restringidas. Describirla como demo local, no afirmar acceso completo a la aplicación si no se ha proporcionado acceso reutilizable a un entorno funcional equivalente. No introducir credenciales reales, no habilitar privilegios sobre registros reales.

**Despliegue controlado (Firebase Spark):** comparar la rama con el SHA de producción verificado en /version-drakon.json. Si el SHA ha cambiado, no publicar: reconciliar antes los cambios concurrentes. Validar compilación del portal base y candidato en checkouts limpios usando el script autorizado; comparar salidas, permitiendo diferencias solamente en prueba-app.html, src/pruebas-app/prueba.css, src/pruebas-app/revisor.js y version-drakon.json. Mantener enlaces, assetlinks, configuraciones, CSP, identidad, archivos restantes y backend intactos. Desplegar únicamente Hosting bajo el plan Spark existente y conservar la versión de rollback. No habilitar facturación, no tocar reglas, DNS, Auth, Supabase ni correo. Verificar el SHA publicado y el recorrido desde aplicación instalada antes de declarar el estado.
