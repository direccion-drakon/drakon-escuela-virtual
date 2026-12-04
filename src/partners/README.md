# Modelo local DRAKON PARTNERS (referencia, no producción)

Los archivos `.mjs` de esta carpeta son el modelo local de la rama
`desarrollo/as-01-partners` (HEAD 1953351067, 34 commits verificados),
con las correcciones de duración 6 a 8 meses y vencimientos explícitos.

## Regla principal

**El servidor es la única autoridad.** El portal (`src/portal/partners.html`)
y el panel de DG (`src/portal/panel-dg-fragmento.html`) solo llaman a las
RPC del esquema `partners` y a las Edge Functions. **Nunca** importan
estos módulos `.mjs` ni llaman a `registrarPago` o a funciones de estado
en memoria. Estos archivos existen para conservar la lógica de referencia
y sus pruebas, no para ejecutarse en el navegador.

## Qué cambió respecto a la rama

- `comisiones.mjs`: `calcularComision` acepta `duracionMeses` (6, 7 u 8);
  con duración aportada, la mensualidad debe estar entre 1 y esa duración.
- `integracion.mjs`: `aceptarPreinscripcion` exige `duracionMeses` (6, 7 u 8)
  y `vencimientos` (inscripción más una fecha por mensualidad). Cada
  obligación guarda su `vence` y su `duracionMeses`.
- `flujo.test.mjs` y `comisiones.test.mjs`: los 3 casos que codificaban
  el defecto H4 (siempre 8 meses, 9 obligaciones, 1160000 centavos)
  ahora cubren 6, 7 y 8 meses (880000, 1020000 y 1160000 centavos;
  comisiones 80000, 90000 y 100000 centavos). Se añadieron 8 casos nuevos.
- Los otros 46 casos no cambian: no dependen de la duración.

## Pruebas

```sh
node --test *.test.mjs
```

Resultado en el entorno aislado: 57 casos, 57 en verde, 0 fallos.

## Defectos del modelo local que el servidor ya corrige

Estos defectos siguen presentes en el modelo local y NO deben copiarse
al portal; el servidor los corrige con SQL, RLS y RPC:

- H1, INC-01: la rama parte de la base vieja bdf8cc10, anterior a main
  57315d1d (rama integracion/partners-04). El candidato se integra sobre main, sin fusionar.
- H2, INC-02: sin capa de servidor en la rama; el servidor es la
  migración SQL de este candidato.
- H3, INC-03: obligaciones sin vence en la rama; el servidor exige vence.
- H5, INC-05: credencial de asociado guardada en claro en la rama;
  el servidor guarda solo el hash SHA-256.
- H7, INC-07: sin ajustes ni devoluciones en la rama; el servidor
  tiene ajustes_comision con autorización.
- H8, INC-08: folio por máximo más uno en la rama; el servidor usa
  secuencia por año con bloqueo de fila.
- H9, INC-09: el prototipo finanzas-prototipo.html tiene el botón
  "Simular confirmación"; el portal no lo tiene.
- H10, INC-10: CURP en claro en la rama; el servidor guarda solo
  curp_hash SHA-256.
- INC-13: la rama crea alumnos paralelos en memoria; el servidor
  vincula obligaciones a una inscripción UUID existente.
- INC-14, INC-15: sin rol asociado ni reportes separados en la rama;
  el servidor tiene RPC propias y reportes DG y propios separados.
- INC-16: la rama no verifica el estado del asociado al confirmar
  pagos; el servidor exige asociado activo para generar derechos nuevos.
- INC-20: el prototipo fija un actor DG en el navegador; el portal usa
  sesión real de Supabase Auth y RPC de DG.
- INC-22: INTEGRACION.md bloquea migraciones y fusión; el rebase y la
  fusión siguen pendientes de decisión de DG o DT (D-04).
- INC-24: verificador por token en claro en la rama; el servidor
  verifica por hash y devuelve solo válido, folio y emisor.
