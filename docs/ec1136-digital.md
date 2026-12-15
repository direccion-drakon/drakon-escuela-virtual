# Ampliación del Centro de Evaluación EC1136 — borrador técnico
Complementa certificacion.html, no modifica aula, Netlify, correo, QR ni contabilidad. Sin dependencias ni licencias nuevas. La pantalla se incorpora a los expedientes existentes y conserva controles de acceso actuales.

## Implementado en rama
- Ficha, diagnóstico 30 preguntas, plan, 122 reactivos IEC (código, grupo, peso, página, Sí/No y observaciones), ERCEP 1 a 4, borrador de cédula, satisfacción.
- Cálculo provisional por 122 reactivos, 100.18 máximo, 5 AHV negativos; reactivo 100 una sola vía. El IEC N-FO-03 v2.0 exige 98.76, mientras el plan histórico registra 94.96. Bloquear firma definitiva de IEC/cédula; no emitir juicio ni certificado automáticamente.
- Versiones inmutables mediante RPC y firma manuscrita asociada al hash del registro, cuenta autenticada y fecha. No equivale a e.firma. No se registra ninguna firma sin consentimiento explícito.
- Impresión de borrador e índice con orden del portafolio; los anexos existentes se conservan separados. No se anuncia generación del PDF oficial con anexos todavía.
- No incluir claves de diagnóstico, claves IEC, documentos de candidatos ni fotografías reales en este repositorio público.

## Antes de producción
1. Verificar definición de centro_ec, roles por expediente y claves foráneas en el proyecto actual; validar migración con una copia local o entorno ya existente sin costo. Consultas SQL del conector devolvieron error en la revisión del 15-dic-2026; NO aplicada.
2. Cargar mediante canal autorizado privado la clave de 30 reactivos de RESPUESTAS EC1136- CECAEML, como array JSON en ficha_priv.ce_digital_clave clave diagnostico_cecaeml_v1. Validar opción 18 y congruencia del diagnóstico, no alterar el ejemplar histórico. No enviar respuestas al cliente.
3. Transcribir y revisar los textos íntegros de IEC y cuestionarios con imágenes en un catálogo de acceso restringido; la UI de borrador actual usa códigos y páginas del instrumento autorizado, no su reproducción íntegra.
4. Confirmar instrumento/umbral con CECAEML, validez de firma capturada y preparación de formatos oficiales. Cotejar preguntas ERCEP con PDF y no sustituir documentos originales. Confirmar firma del evaluador/candidato, autorización RENAP y privacidad.
5. Probar roles (candidato A no ve B ni IEC; evaluador solo asignados, coordinador limitado, DG), edición concurrente, diagnóstico sin clave, versionado, firma, archivo privado, suspensión, cierre, dictamen y entrega. Probar con registros ficticios.
6. Generar y revisar PDF único con portada, índice, página separadora de sección 1, ficha y anexos, diagnóstico, tríptico, ERCEP1; separador 2, plan, ERCEP2, IEC cuando aplica, anexos/evidencias complementarias e históricas condicionadas, ERCEP3; separador 3, cédula, satisfacción, contraportada. ERCEP4 posterior a entrega. La paginación de 96 páginas del ejemplar no es fija. 
7. Validar carga y exportación, pruebas en celular y escritorio, no modificar datos existentes. Mantener rama separada hasta aceptación. El despliegue de producción no se ha realizado.

## Pruebas
node tests/ec1136-digital.test.mjs (122, 30, máximo 100.18, penalización AHV, reactivo 100 y grupos, incompleto).
