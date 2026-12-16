# Expediente digital EC1136

Umbral vigente autorizado por DG: 98.76 sobre 100.18, con al menos un reactivo cumplido por criterio. La base de datos calcula el resultado, nunca el cliente. El plan histórico de 94.96 se sustituye. Las claves, catálogo, cuestionarios gráficos y plantillas se instalaron privadamente y no se guardan en GitHub.

Flujo: ficha, diagnóstico, derechos, ERCEP1, plan, ERCEP2, IEC, anexos, ERCEP3, cédula, satisfacción y contraportada. ERCEP4 después de entrega. Firma manuscrita vinculada a usuario, fecha, hash y versión. No equivale a e.firma; aceptación del organismo por confirmar. PDF generado en navegador con biblioteca vendorizada, sin servicios adicionales, con firmas y anexos; borrador explícito o expediente completo. Antes de uso en trámites reales se requiere confirmar el formato con los originales y la aceptación por el organismo; la validación autenticada del candidato y evaluador se describe abajo.

Pruebas: node tests/ec1136-portafolio.test.mjs; Supabase con transacción de rollback. No introducir datos reales en pruebas.

## Validación técnica 15/12/2026

Conformidad de la cédula: el candidato selecciona Sí o No al firmar; la respuesta se conserva junto con firma y huella y se incorpora al PDF. No condiciona el juicio calculado por el IEC. El portafolio final exige que la respuesta esté presente. La firma capturada no es e.firma ni acredita aceptación del organismo.

Pruebas reproducibles: `node tests/ec1136-digital.test.mjs`, `node tests/ec1136-portafolio.test.mjs`, `node tests/ec1136-portafolio-completo.test.mjs`. El último usa identidades, trazos y anexos exclusivamente ficticios. `tests/ec1136-flujo-rollback.sql` ejecuta el ciclo con roles autenticados simulados dentro de una subtransacción que se revierte; úsese por un administrador de base de datos, nunca con expedientes reales. No prueba subida física a Storage, correo ni el navegador. Se verificó 100.18 competente, 98.26 no competente y 99.48 con criterio omitido no competente. Cierre sin anexos bloqueado y nueve documentos con firmas. Quedaron cero usuarios de prueba. El ciclo en interfaz autenticada se verificó posteriormente (véase abajo). Falta validar formato y aceptación con CECAEML antes del uso real.


### Verificación adicional de consistencia y almacenamiento

- El servidor comprueba los valores enumerados de ERCEP 1–4, satisfacción, RENAP y decisiones del plan; no basta una cadena no vacía. La prueba transaccional utiliza respuestas válidas y verifica rechazos explícitos.
- Cada rol autorizado puede consultar y retirar exclusivamente sus propias cargas sin registro en el expediente; las políticas de Storage conservan la condición de propietario y no permiten borrar evidencia vinculada. La interfaz Portafolio ofrece esta revisión y mantiene el identificador de carga para los reintentos sin cambios.
- Prueba transaccional revertida y tres pruebas Node aprobadas; no se contrataron servicios. La prueba de carga binaria y registro final en producción debe emplear exclusivamente archivos ficticios y retirarlos después.

### Plantilla y acuse de recepción

Se retiró la anotación manuscrita preexistente de la plantilla de derechos y obligaciones, conservando la información institucional. El PDF limpio se instaló **privadamente** en `ficha_priv.ce_digital_clave` con SHA-256 `57a00cc8cb6f8e114f29d7d0ebfee1193faed24dacf19a38a21a25520b1c1dc4`. No debe cargarse material de expedientes previos como plantilla general. Referencia oficial: Manual de Dictaminación de Procesos de Evaluación de CONOCER, apartado 05 (tríptico y acuse firmado).

La ficha exige declaración específica de recepción; el diagnóstico y cierre no admiten ausencia de acuse. El PDF incorpora una hoja de acuse con nombre, fecha, firma de la versión de ficha y huella. La aceptación de firma manuscrita electrónica corresponde al organismo.

Prueba en producción: Dirección cargó dos archivos PDF ficticios (1,638 y 1,655 bytes) en el bucket privado y generó/registró un portafolio de 37 páginas (932,298 bytes); la huella del archivo descargado coincidió con la del registro. Se verificó visualmente el tríptico, se detectó la anotación de un expediente anterior y se sustituyó la plantilla. Las tres pruebas Node y prueba SQL revertida se repitieron con acuse obligatorio. No se emitió certificado real ni se enviaron avisos.

### Validación autenticada de candidato y evaluador (15/12/2026)

- En el despliegue publicado de Netlify del sitio DRAKON se inició sesión con dos identidades de prueba; la base de datos confirmó ambos accesos. Se usaron dos expedientes ficticios, uno asignado al evaluador y otro ajeno, que no apareció en los selectores de candidato ni evaluador.
- Candidato: guardó ficha y firma, las 30 respuestas del diagnóstico, ERCEP 1 y 2, firmó el plan sin editarlo, consultó el IEC firmado sin catálogo restringido, firmó recepción y expresó inconformidad en la cédula sin alterar el resultado, completó ERCEP 3 y satisfacción. ERCEP 4 rechazó el guardado antes de registrar entrega.
- Evaluador: consultó el diagnóstico del candidato en modo lectura, firmó el mismo documento, registró y firmó plan, editó los 122 reactivos del IEC, guardó 100.18 de 100.18 con cobertura de criterios, y el servidor bloqueó su firma hasta registrar evidencia. Se cargó y registró un PDF ficticio privado; luego firmó IEC y cédula. No se emitió un certificado ni se realizó un trámite real.
- La verificación en base de datos confirmó nueve documentos versionados y nueve firmas ficticias; el resultado de evaluación se mantuvo intacto. Ambas sesiones de prueba se cerraron. Dirección General autorizó posteriormente la eliminación y el caso ficticio fue retirado íntegramente; no se conservó como expediente real.
- No se contrataron servicios ni se ampliaron planes. Pendiente institucional: conformidad de CECAEML con formato, portafolio y firma manuscrita electrónica antes de utilización oficial.

### Cierre técnico y entrega para validación institucional

Con autorización expresa de Dirección General se retiró el PDF ficticio utilizando la API de Storage desde la función de limpieza del portafolio (no se alteraron directamente los metadatos de Storage). Se cerraron las sesiones de prueba y se eliminaron exclusivamente los dos expedientes, dos cuentas, rol de evaluador de prueba y sus registros dependientes. La consulta posterior confirmó cero cuentas, identidades, sesiones, roles, expedientes, fichas, versiones, firmas, eventos, registros y archivos correspondientes a las pruebas; el total de expedientes del módulo fue cero. Se conservaron las plantillas institucionales privadas, las políticas de acceso y los registros ajenos a la prueba. No hubo ampliación de planes ni contratación de servicios.

**Estado: cierre técnico favorable; aceptación institucional pendiente.** Para revisión de CECAEML, Dirección General presentará el módulo y un portafolio de demostración exclusivamente ficticio generado en presencia del revisor, sin emplear datos reales hasta la aceptación. Puntos a confirmar por el organismo:

1. Correspondencia del orden, contenido, títulos y formatos del portafolio con los documentos institucionales vigentes del EC1136, incluyendo el acuse del tríptico y las etapas ERCEP.
2. Aceptación del mecanismo de firma manuscrita electrónica vinculado a identidad, versión, fecha, hash y consentimiento; si exige firma autógrafa en papel, e.firma u otro mecanismo, indicar el requisito. La firma incorporada no se presenta como e.firma.
3. Concordancia del IEC1136 N-FO-03 v2.0, reactivos, ponderaciones, umbral 98.76 y condición de cobertura de criterios con el instrumento que aplica el organismo.
4. Procedimiento institucional de dictaminación, trámite y entrega del certificado; verificar que el resultado de evaluación no constituye por sí solo una certificación oficial.
5. Resguardo y disponibilidad de anexos, datos personales y evidencia mediante accesos por rol; establecer cualquier requisito documental o de conservación que deba incorporarse.

Registrar por escrito la respuesta de CECAEML y cualquier observación antes de declarar el módulo apto para trámite oficial. Sin solicitud ni envío externo efectuado en este cierre.
