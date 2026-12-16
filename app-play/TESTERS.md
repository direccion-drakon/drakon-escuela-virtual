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
