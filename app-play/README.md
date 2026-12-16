# DRAKON / Play Console — ficha de tienda y control de release
Fecha: 2026-12-16. Preparación técnica, NO publicación ni declaración presentada a Google.

## Ficha de tienda es-MX (borrador editorial)
- Nombre: DRAKON
- Descripción breve: Aula virtual y seguimiento de tu formación en barbería profesional.
- Categoría propuesta: Educación / aplicación.
- Descripción completa:

DRAKON es la plataforma de apoyo al curso presencial de Barbería Profesional de Grupo DRAKON SHOP BARBER S.A.S.

Consulta información institucional, revisa tus clases programadas y accede a los materiales del aula virtual conforme a tu perfil, sede, grupo y horario. Los alumnos autorizados pueden consultar su cuenta y seguimiento académico. Instructores y personal autorizado disponen de accesos según su función.

La aplicación se vincula a drakon.com.mx. Para utilizar las funciones escolares privadas se requiere una cuenta autorizada por Dirección General. El curso presencial tiene condiciones y cuotas escolares; descargar la aplicación no equivale a inscribirse al curso. No se ofrecen compras de contenido digital dentro de la aplicación.

Contacto: direccion@drakon.com.mx
Sitio: https://drakon.com.mx

- Website: https://drakon.com.mx/
- Privacidad: https://drakon.com.mx/aviso-privacidad.html (verificar en vivo después del release autorizado).
- Eliminación de cuenta/datos: https://drakon.com.mx/aviso-privacidad.html#eliminar-cuenta (verificar enlace público e interno; no prometer borrado instantáneo; la DG debe poder atender solicitudes reales).
- App gratuita para descargar. Sin anuncios planificados ni SDK publicitario; corroborar el APK final. No afirmar que existe push nativa, chat social o capacidades no verificadas.

## Recursos gráficos
- Icono Play: app-assets/icon-512.png, 512x512 RGBA, basado en el logotipo institucional original de la web (sin sustituirlo).
- Iconos TWA: app-assets/icon-192.png, icon-512.png, icon-maskable-512.png.
- Gráfico destacado: app-play/feature-1024x500.png (RGB, sin alfa, 1024x500).
- Capturas: mínimo 2 de teléfono, reales del APK final; sugeridas 4: inicio, agenda del día, aula y cuenta ficticia. No mostrar datos reales, CURP, folios QR activos, correos o expedientes de alumnos. Capturar con cuentas de demostración autorizadas y datos sintéticos. No reutilizar capturas del navegador como si fueran del APK final.

## Seguridad de datos — inventario preliminar, no formulario definitivo
A partir del aviso r7, ficha de inscripción, páginas de acceso y funcionalidades existentes. La TWA carga el sitio propio, por lo que no se omite el tratamiento web. Verificar también SDK y logs del bundle real. Respuestas propuestas deben ser cotejadas con backend y proveedor antes de enviarlas.

| Categoría Play | Datos observados / previstos | Finalidad / carácter |
|---|---|---|
| Información personal | nombre, correo, teléfono, dirección, fecha de nacimiento, CURP, nacionalidad, escolaridad, ocupación, matrícula/ID, tutor y contacto de emergencia | administración escolar y cuenta; datos del prerregistro obligatorios; ocupación y comprobante opcionales; tutor cuando proceda |
| Fotos/vídeos | foto de identificación; evidencias académicas y posibles fotos/vídeos cargados | expediente, enseñanza y evaluación; uso promocional solo opcional bajo autorización separada |
| Archivos/documentos | constancia CURP, identificación, acta, autorización de tutor, comprobante opcional, documentos y PDF de expediente | inscripción, seguridad, registro y evaluación |
| Información financiera | cuotas y confirmaciones/recibos de pago, historial escolar de pagos; NO afirmar captura de tarjetas por el sitio | administración y control escolar; comprobar los flujos reales de pago |
| Correo/mensajes | correo transaccional, avisos y DRAKON Mail donde corresponda | solicitudes, invitación, administración, comunicaciones; comprobar tipos de mensajes/adjuntos y acceso por rol |
| Actividad de app | asistencia, evidencias/respuestas, aprobación, calificación, actividad de acceso | funcionalidad, control escolar, seguridad |
| Identificadores y diagnósticos | UID de cuenta y potencial información técnica de IP/dispositivo/logs de Firebase, Supabase y SDK TWA | pendiente de verificar recopilación, retención y fines de logs de proveedores y del AAB |
| Ubicación precisa / contactos del dispositivo, salud, biometría, publicidad | no se observan permisos correspondientes en el material revisado; domicilio escrito no es GPS, contacto capturado manualmente no es libreta del dispositivo | no marcar ausente definitivamente sin inspección del AAB, SDK, proveedores y web |

TLS: verificar transporte de cada solicitud (HTTPS). Privacidad/retención: aplicar r7 y verificar flujo de eliminación, no declarar todos los datos eliminables si existen obligaciones de conservación. Firebase Hosting/Supabase/Zoho/Resend son proveedores indicados en r7; no declarar automáticamente "no se comparten datos": revisar contrato y excepción de proveedor de servicios en definición Play, acceso de asociados, verificaciones QR públicas y posibles transferencias a certificadores. No añadir anuncios, Analytics, geolocalización ni permisos innecesarios. Confirmar público objetivo real (la escuela admite menores, por tanto no declarar solo 18+ sin política verificada) y clasificación IARC según fotos, vídeos, contenidos, comunicaciones y acceso.

## Política de pagos
La oferta publicada es curso presencial complementado con aula. No integrar compras digitales ni links al pago prohibidos en primera versión; comprobar TODAS las rutas y flujos/revisar si el servicio es principalmente presencial. Los recibos y registros administrativos no equivalen a pasarela de pago. Si se comercializan aparte servicios digitales, revisar requisitos de facturación antes de habilitarlos en Android. No declarar cumplimiento hasta verificar bundle y navegación. Referencia: https://support.google.com/googleplay/android-developer/answer/9858738

## Compilación y asociación, para Lu
1. Confirmar id Android propuesto mx.com.drakon.escuela, nunca cambiarlo tras la primera alta. El manifiesto web usa id/start/scope "/" y nombre visible DRAKON. No incorporar secretos ni duplicar backend.
2. Comprobar la rama app-play-preparacion-20261216 y la diferencia vs firebase-produccion-20261216; verificar que las modificaciones intra-portal son solo manifiesto/iconos y acceso de eliminación. Compilar desde checkout limpio con el script oficial. Publicar solo tras coordinación DT y confirmación de revisión/estado r7 previo; no cambiar dominio ni datos escolares. Verificar /manifest.webmanifest y cada icono HTTP 200, tipo correcto, /aviso-privacidad.html#eliminar-cuenta. No publicar assetlinks con valores de prueba.
3. En entorno de Lu con Java/Android SDK compatible, fijar versión CLI/Gradle; generar TWA Bubblewrap a partir de https://drakon.com.mx/manifest.webmanifest, host exacto drakon.com.mx, app DRAKON. Confirmar targetSdkVersion 36 y target_api exigida al subir, versionCode 1 solo si nunca se subió, appVersion 1.0.0 propuesta. Usar icono normal y maskable; sin permisos de cámara, archivos generales, GPS, contactos o micrófono si el navegador/selector puede realizar función. Evitar caché persistente de datos privados, WebView con JS bridge, credenciales/keys embebidas. No configurar push en V1 sin autorización.
4. Generar APK de prueba y AAB de lanzamiento firmado con clave de subida custodiada por Dirección General. No enviar keystore/contraseña/secretos por bitácora o correo. Entregar ruta, SHA-256 de APK/AAB, API, versionCode, package, huella SHA-256 pública de certificado de prueba.
5. El archivo .well-known/assetlinks.json se crea al contar con huellas reales verificadas (certificado del APK y posteriormente Play App Signing, no confundir clave de subida con firma distribuida). El builder admite solo ese archivo oculto exacto, valida forma y paquete; NO hay assetlinks publicado ni huella inventada. Asociar solo dominio raíz, no ampliar a terceros. Verificar JSON 200 sin redirección y TWA sin barra de navegador en APK real. Si Play App Signing genera otra huella, actualizar vínculo y repetir prueba en versión instalada desde Play. No instalar keys privadas en repositorio.
6. Validación del Android real: interfaz, regreso, enlaces externos, contraseña/correo (invitation deep link), acceso por rol y sede, carga PDF/imagen con selector, descarga de ficha/recibo PDF, aula, error sin conexión, actualización de web reflejada sin nueva APK. QR originales sin cambiar. Usar medios ficticios y cuentas de prueba separadas; nunca emitir constancia real o modificar expedientes de alumnos en pruebas. Confirmar que no se exponen datos de otros roles ni fichas privadas.
7. Revisor Play: instrucciones en inglés y cuentas de demo reutilizables, sin OTP ni datos reales y sin privilegios sobre usuarios de producción. Preparar superficie de demo aislada de datos reales; NO entregar credencial DG real. Crear únicamente una vez autorizada, compartir secretos solo por vía privada segura. Verificar que el demo permite evaluar las funciones protegidas sin alterar la escuela real.
8. Play Console pendiente de reactivación Google Payments. Solo pago único USD 25 autorizado; ninguna compra extra. Cuenta personal y posteriormente conversión a organización/DUNS. Instalar Play Console si se requiere verificar dispositivo Android real. Tras alta, subir AAB y configurar la ficha, App Content, Data safety, público y clasificación. Crear pista cerrada con 12 testers inscritos continuadamente 14 días; preferible 15–18 voluntarios adultos para margen, tres sedes y roles. No contar días hasta inscripción real en la pista, registrar incidencias/feedback y cambios, solicitar acceso a producción después de cumplir plazo y aprobación de Google.

## Fuentes oficiales
- TWA: https://developer.chrome.com/docs/android/trusted-web-activity/quick-start/
- Activos de tienda: https://support.google.com/googleplay/android-developer/answer/9866151
- Datos: https://support.google.com/googleplay/android-developer/answer/10787469
- Eliminación: https://support.google.com/googleplay/android-developer/answer/13327111
- Acceso revisión: https://support.google.com/googleplay/android-developer/answer/15748846
- Prueba cerrada: https://support.google.com/googleplay/android-developer/answer/14151465
- Público objetivo: https://support.google.com/googleplay/android-developer/answer/9867159
