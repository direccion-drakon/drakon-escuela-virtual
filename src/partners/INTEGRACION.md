# AS-01 — Contrato de integración (borrador técnico)
No desplegar. Rama aislada. Reutilizar identificador de alumno y autenticación existentes; no crear cuentas paralelas.
## Flujo
Asociado activo -> prospecto/preinscripción -> revisión administrativa -> inscripción vinculada a alumno existente o alta autorizada -> obligaciones -> pagos confirmados -> comisión -> cierre -> autorización DG -> liquidación con evidencia.
## Invariantes
- Una atribución por alumno; primera referencia válida, 90 días antes de inscripción; reasignación motivada y auditada.
- Asociado no confirma pagos ni autoriza alumnos; no recauda colegiaturas.
- Una obligación por inscripción o mensualidad 1..8; importes enteros en centavos MXN.
- Una comisión por obligación; transacción atómica con confirmación de pago; clave de idempotencia única por operación; bloquear fila de obligación ante concurrencia.
- Becas totales no generan comisión; descuentos liquidados conservan comisión ordinaria; devoluciones mediante ajustes autorizados, no borrar histórico.
- Cierre calendario, liquidación primeros cinco días hábiles previa autorización; calendario por aprobar; no transferencias automáticas.
## Interfaces previstas (no implementadas)
Portal asociado: prospectos, preinscripción, referidos, comisiones propias, comprobantes, credencial, publicidad, avisos, perfil.
Dirección General: control escolar, finanzas, asociados, autorizaciones, reportes, auditoría y permisos.
## Puertas de integración
Inventariar esquema y roles reales antes de migración. RLS por propietario y función, MFA privilegiado, validación servidor, auditoría, pruebas de concurrencia, restauración, API y navegador. BLOQUEO LEVANTADO SOLO PARA LA RAMA integracion/partners-04 por autorización D-04 de DG (2026-12-04, OT-DT-PARTNERS-05): no aplicar migraciones en producción ni fusionar main; la integración vive únicamente en la rama independiente.


Nota de integración 2026-12-04 (OT-DT-PARTNERS-05, Frente B): el bloqueo de la línea 16 quedó levantado SOLO para la rama integracion/partners-04 por D-04. Main no se toca. Ver 00-INTEGRACION-RAMA.txt en la raíz de la rama.