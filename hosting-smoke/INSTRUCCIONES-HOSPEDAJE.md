# Prueba aislada de conectividad DRAKON

Rama: pruebas-hospedaje-20261216. No fusionar con main.

- Render: Static Site; plan Hobby, sin tarjeta; rama pruebas-hospedaje-20261216; build command true; publish directory hosting-smoke; sin dominios personalizados. Desactivar deploy automático tras la primera publicación.
- Firebase: crear proyecto de Hosting clásico en Spark, no vincular Cloud Billing. Publicar únicamente el directorio hosting-smoke con firebase.json. No habilitar App Hosting, Functions ni Firestore. No conectar el dominio drakon.com.mx.
- Verificar ambas URLs HTTPS desde la operadora móvil de Dirección General. No usar datos reales, formularios, sesiones ni Supabase en esta prueba.
- La página completa se prueba posteriormente solo en los proveedores que superen conectividad. Conservar DNS, correo y producción intactos.
