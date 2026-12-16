# OT-DT-HOSPEDAJE-03: vista previa visual de DRAKON
DG confirmó la prueba móvil en https://drakon-prueba-movil.web.app/ el 16/12/2026.

Preservar esa dirección y su despliegue del diagnóstico. No modificar el dominio,
Cloudflare, Netlify, Supabase ni correo. No agregar tarjeta ni habilitar Blaze.
Esta vista reproduce los archivos reales del portal de la revisión base de main,
pero **no está conectada a datos reales**. El proyecto Firebase Spark solo aloja
archivos estáticos. Los formularios y logins quedan inactivos por diseño: no usar
datos personales ni contraseñas. No es una prueba de autorización ni del aula real.

## Publicación
Desde un checkout limpio de esta misma rama y con Firebase CLI oficial autenticado
como contacap.cse@gmail.com:

```bash
git checkout pruebas-hospedaje-20261216
git pull --ff-only
python3 scripts/firebase-preview-build.py
firebase hosting:channel:deploy portal-visual --project drakon-prueba-movil --config firebase-portal-preview.json --expires 3d
```

No ejecutar firebase deploy ni firebase init. El archivo firebase.json original
conserva el diagnóstico. El canal temporal debe devolver una URL de vista previa
distinta; compartir la URL exacta de la CLI, no anticiparla.

## Verificaciones antes de entregar
- Plan Spark y facturación sin activar.
- Diagnóstico raíz aún accesible.
- En enlace temporal: portada, logos, menú izquierdo, oferta, accesos,
  prerregistro y ficha visibles; prueba con datos móviles.
- Revisar que no aparezca "layout: null" ni etiquetas Jekyll en HTML.
- CSP en respuesta: connect-src 'none' y form-action 'none'.
- El área de acceso debe informar que el servicio está deshabilitado;
  no ingresar credenciales ni probar envío, correo, documentos o pagos.
- Excluir SQL, scripts, repositorio, migraciones y documentos internos.
- Conservar QR y DNS de producción sin cambios.

La prueba completa de funciones reales requiere posteriormente un entorno de
pruebas autorizado y revisar redirecciones Auth y orígenes CORS. No autorizar un
origen Firebase en las funciones de Supabase ni conectar bases reales en esta fase.

## Regresión de inscripción
Ejecutar `node tests/ingreso-ficha-regression.cjs` sin credenciales. Verifica la
lógica de contraseña, rechazo de invitación, ficha, tutor y PDF con servicios y
DOM simulados; no sustituye la prueba real del alumno.
