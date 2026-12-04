# Inventario de compatibilidad — consulta real de solo lectura
Producción: perfiles.id UUID, rol TEXT, estado TEXT, autorizado BOOLEAN. inscripciones.id UUID, perfil_id UUID, persona_id UUID, estado TEXT, validado_por UUID, validado_en timestamptz. roles_contenido vincula perfil_id y rol; no reutilizar permisos editoriales para finanzas.
No aparecieron tablas públicas con nombres que coincidan con pago o asociad en la consulta de columnas. Esto no acredita ausencia de funciones u otros esquemas financieros.
## Decisión provisional
Conservar perfiles e inscripciones existentes. Vincular nuevas obligaciones a inscripción UUID, sujeto a verificar claves, cardinalidad y restricciones. Asociados separados de roles editoriales; identidad Auth verificada por servidor. No alterar estado académico desde pagos. Pre-registro separado de inscripción oficial; aceptación exclusiva DG. No crear perfiles duplicados.
## Pendientes
Inventario de restricciones, políticas y RPC; diseño de esquema aislado, MFA DG, permisos por propietario, transacciones de pagos y admisión, pruebas de concurrencia y acceso negativo. No se ejecutó DDL ni se modificó producción.
