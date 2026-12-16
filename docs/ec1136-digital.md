# Expediente digital EC1136

Umbral vigente autorizado por DG: 98.76 sobre 100.18, con al menos un reactivo cumplido por criterio. La base de datos calcula el resultado, nunca el cliente. El plan histórico de 94.96 se sustituye. Las claves, catálogo, cuestionarios gráficos y plantillas se instalaron privadamente y no se guardan en GitHub.

Flujo: ficha, diagnóstico, derechos, ERCEP1, plan, ERCEP2, IEC, anexos, ERCEP3, cédula, satisfacción y contraportada. ERCEP4 después de entrega. Firma manuscrita vinculada a usuario, fecha, hash y versión. No equivale a e.firma; aceptación del organismo por confirmar. PDF generado en navegador con biblioteca vendorizada, sin servicios adicionales, con firmas y anexos; borrador explícito o expediente completo. Se requiere verificar el formato con los originales y ciclo autenticado end-to-end antes de uso en trámites reales.

Pruebas: node tests/ec1136-portafolio.test.mjs; Supabase con transacción de rollback. No introducir datos reales en pruebas.

## Validación técnica 15/12/2026

Conformidad de la cédula: el candidato selecciona Sí o No al firmar; la respuesta se conserva junto con firma y huella y se incorpora al PDF. No condiciona el juicio calculado por el IEC. El portafolio final exige que la respuesta esté presente. La firma capturada no es e.firma ni acredita aceptación del organismo.

Pruebas reproducibles: `node tests/ec1136-digital.test.mjs`, `node tests/ec1136-portafolio.test.mjs`, `node tests/ec1136-portafolio-completo.test.mjs`. El último usa identidades, trazos y anexos exclusivamente ficticios. `tests/ec1136-flujo-rollback.sql` ejecuta el ciclo con roles autenticados simulados dentro de una subtransacción que se revierte; úsese por un administrador de base de datos, nunca con expedientes reales. No prueba subida física a Storage, correo ni el navegador. Se verificó 100.18 competente, 98.26 no competente y 99.48 con criterio omitido no competente. Cierre sin anexos bloqueado y nueve documentos con firmas. Quedaron cero usuarios de prueba. Falta comprobar el ciclo en la interfaz autenticada y validar formato y aceptación con CECAEML antes del uso real.


### Verificación adicional de consistencia y almacenamiento

- El servidor comprueba los valores enumerados de ERCEP 1–4, satisfacción, RENAP y decisiones del plan; no basta una cadena no vacía. La prueba transaccional utiliza respuestas válidas y verifica rechazos explícitos.
- Cada rol autorizado puede consultar y retirar exclusivamente sus propias cargas sin registro en el expediente; las políticas de Storage conservan la condición de propietario y no permiten borrar evidencia vinculada. La interfaz Portafolio ofrece esta revisión y mantiene el identificador de carga para los reintentos sin cambios.
- Prueba transaccional revertida y tres pruebas Node aprobadas; no se contrataron servicios. La prueba de carga binaria y registro final en producción debe emplear exclusivamente archivos ficticios y retirarlos después.

### Plantilla y acuse de recepción

Se retiró la anotación manuscrita preexistente de la plantilla de derechos y obligaciones, conservando la información institucional. El PDF limpio se instaló **privadamente** en `ficha_priv.ce_digital_clave` con SHA-256 `57a00cc8cb6f8e114f29d7d0ebfee1193faed24dacf19a38a21a25520b1c1dc4`. No debe cargarse material de expedientes previos como plantilla general. Referencia oficial: Manual de Dictaminación de Procesos de Evaluación de CONOCER, apartado 05 (tríptico y acuse firmado).

La ficha exige declaración específica de recepción; el diagnóstico y cierre no admiten ausencia de acuse. El PDF incorpora una hoja de acuse con nombre, fecha, firma de la versión de ficha y huella. La aceptación de firma manuscrita electrónica corresponde al organismo.

Prueba en producción: Dirección cargó dos archivos PDF ficticios (1,638 y 1,655 bytes) en el bucket privado y generó/registró un portafolio de 37 páginas (932,298 bytes); la huella del archivo descargado coincidió con la del registro. Se verificó visualmente el tríptico, se detectó la anotación de un expediente anterior y se sustituyó la plantilla. Las tres pruebas Node y prueba SQL revertida se repitieron con acuse obligatorio. No se emitió certificado real ni se enviaron avisos.
