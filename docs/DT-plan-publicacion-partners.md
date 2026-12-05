# Plan de publicación y contingencia — Programa de Asociados
Estado: candidato, no autorizado para producción.

## Puertas de salida
PNAV-02 aprobada; PNAV-03 ya acreditada; pruebas funcionales y de concurrencia de DT17–18 aprobadas; derechos históricos probados con registros sintéticos propios y ajenos; respaldo restaurable acreditado; DG designa cuenta autorizada; secretos y URL de producción configurados separadamente; autorización explícita de DG.

## Secuencia
1. Inventariar producción en lectura; verificar ausencia o compatibilidad del esquema partners y respaldar base, funciones y sitio. Registrar commit main y CNAME. Preservar la presentación comercial acreditada en 8d9d384cd7f8b699f1d76a8207dd7c31b081bb27 (PARTNERS-13, 7/7 según dictamen Lu).
2. Revisar diferencias del candidato con main; preservar cambios escolares y comerciales. No copiar configuración temporal. Publicar exclusivamente archivos frontend necesarios; no fusionar íntegramente la rama de integración en main.
3. Aplicar migraciones 01, 02, 02b, 03, 04, 05, 06 y 07–18 en orden, verificando cada una. Excluir stubs 00/00b y rollback 99. Confirmar RLS, privilegios y DG separada.
4. Configurar secretos independientes de producción; desplegar las cinco funciones con autenticación correspondiente. No activar cron hasta validación.
5. Publicar frontend solo tras comprobar backend; preservar dominio y CNAME. Validar navegación, recibos, autorización y ausencia de referencias temporales.

## Contingencia
Ante fallo, detener despliegue, retirar acceso al portal nuevo y revertir exclusivamente cambios frontend del candidato conservando cambios concurrentes. Desactivar nuevas operaciones y cron. No ejecutar DROP SCHEMA ni rollback 99 si existen datos. Conservar evidencias y datos financieros; restauración o migración compensatoria solo tras verificar respaldo y obtener autorización. Revalidar escuela existente.

## Pendientes
PARTNERS-14 en ejecución por Lu; incorporar únicamente correcciones verificadas y revisar diferencias finales. Plan aún no ensayado en producción. No sustituye respaldo restaurable ni dictamen final. No implica gasto ni autorización de despliegue.
