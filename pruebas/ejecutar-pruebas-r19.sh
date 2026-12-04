#!/bin/bash
# ============================================================================
# OT-DT-PARTNERS-04, Frente R - ejecutar-pruebas-r19.sh
# Pruebas diferenciales de la correccion R-INC-19 (corte mensual de periodo
# y transiciones de estado de periodo, ausentes en el candidato PARTNERS-03).
# Se ejecuta DESPUES de la suite completa con --rebuild, sobre la misma base
# partners_frente_r, usando periodos de los fixtures (2026-12, 2027-01).
# Uso: ./ejecutar-pruebas-r19.sh
# Sin caracteres de tuberia en los archivos de salida.
# ============================================================================
set -u
cd "$(dirname "$0")/.." || exit 1
BIN="$HOME/workspace/ev-react-07/item-2/pg17/pgsql/bin"
DB="partners_aislado"
LOG="pruebas/resultados-pruebas-r19.log"
: > "$LOG"
PASS=0
FAIL=0
BLOQ=0

DG='10000000-0000-4000-8000-000000000001'
UA='10000000-0000-4000-8000-0000000000a1'

S_DG="SET ROLE authenticated; SET app.uid='$DG'; SET TIME ZONE 'America/Mexico_City';"
S_A="SET ROLE authenticated; SET app.uid='$UA'; SET TIME ZONE 'America/Mexico_City';"
S_SUPER="SET TIME ZONE 'America/Mexico_City';"

sql_as() {
  local setup="$1"; shift
  "$BIN/psql" -h 127.0.0.1 -p 5433 -U postgres -d "$DB" -X -q -t -A -v ON_ERROR_STOP=1 -c "$setup $*" 2>&1
}

sql_super() {
  "$BIN/psql" -h 127.0.0.1 -p 5433 -U postgres -d "$DB" -X -q -t -A -v ON_ERROR_STOP=1 -c "$S_SUPER $*" 2>&1
}

reg() {
  echo "$1 [$2] $3 - $4" >> "$LOG"
  case "$3" in
    PASA) PASS=$((PASS+1));;
    FALLO) FAIL=$((FAIL+1));;
    *) BLOQ=$((BLOQ+1));;
  esac
  echo "$1 [$2] $3 - $4"
}

expect_eq() {
  if [ "$4" = "$5" ]; then reg "$1" "$2" "PASA" "$3. Esperado: $4. Obtenido: $5"; else reg "$1" "$2" "FALLO" "$3. Esperado: $4. Obtenido: $5"; fi
}

expect_error() {
  if printf '%s' "$5" | grep -qiE "ERROR|error" && printf '%s' "$5" | grep -qF "$4"; then
    reg "$1" "$2" "PASA" "$3. Error esperado con: $4"
  else
    reg "$1" "$2" "FALLO" "$3. Se esperaba error con: $4. Obtenido: $5"
  fi
}

echo "== R19 cierre y transiciones de periodo =="

# R19-01: DG cierra 2026-12; devuelve el periodo siguiente 2027-01.
OUT=$(sql_as "$S_DG" "select partners.cerrar_periodo('2026-12');" 2>&1)
expect_eq "R19-01" "diferencial" "DG cierra 2026-12 y devuelve el periodo siguiente" "2027-01" "$OUT"

# R19-01b: estado, corte y limite del periodo cerrado.
OUT=$(sql_super "select estado || '/' || fecha_corte::text || '/' || coalesce(fecha_limite_liquidacion::text,'nulo') from partners.periodos_liquidacion where periodo='2026-12';")
expect_eq "R19-01b" "diferencial" "2026-12 en conciliacion, corte 2026-12-31, limite 2027-01-07" "en_conciliacion/2026-12-31/2027-01-07" "$OUT"

# R19-01c: el periodo siguiente 2027-01 sigue abierto.
OUT=$(sql_super "select estado from partners.periodos_liquidacion where periodo='2027-01';")
expect_eq "R19-01c" "diferencial" "2027-01 sigue abierto tras el corte" "abierto" "$OUT"

# R19-02: segundo cierre del mismo periodo rechazado.
OUT=$(sql_as "$S_DG" "select partners.cerrar_periodo('2026-12');" 2>&1)
expect_error "R19-02" "diferencial" "Segundo cierre de 2026-12 rechazado" "periodo_no_abierto" "$OUT"

# R19-03: cerrar un periodo inexistente rechazado.
OUT=$(sql_as "$S_DG" "select partners.cerrar_periodo('2030-01');" 2>&1)
expect_error "R19-03" "diferencial" "Cerrar periodo inexistente rechazado" "periodo_no_existe" "$OUT"

# R19-04: un asociado no puede cerrar periodo.
OUT=$(sql_as "$S_A" "select partners.cerrar_periodo('2027-01');" 2>&1)
expect_error "R19-04" "diferencial" "Asociado no cierra periodo" "solo_direccion_general_o_tarea" "$OUT"

# R19-05: cadena completa de transiciones sobre 2026-12.
for DEST in pendiente_de_autorizacion autorizado parcialmente_liquidado liquidado cerrado; do
  OUT=$(sql_as "$S_DG" "select partners.avanzar_estado_periodo('2026-12','$DEST');" 2>&1)
  expect_eq "R19-05-$DEST" "diferencial" "Transicion de 2026-12 a $DEST" "$DEST" "$OUT"
done

# R19-06: transiciones invalidas rechazadas.
OUT=$(sql_as "$S_DG" "select partners.avanzar_estado_periodo('2027-01','cerrado');" 2>&1)
expect_error "R19-06" "diferencial" "Abierto a cerrado directo rechazado" "transicion_periodo_no_permitida" "$OUT"
OUT=$(sql_as "$S_DG" "select partners.avanzar_estado_periodo('2026-12','liquidado');" 2>&1)
expect_error "R19-06b" "diferencial" "Cerrado sin salida rechazado" "transicion_periodo_no_permitida" "$OUT"

# R19-07: un asociado no puede avanzar el estado de un periodo.
OUT=$(sql_as "$S_A" "select partners.avanzar_estado_periodo('2027-01','pendiente_de_autorizacion');" 2>&1)
expect_error "R19-07" "diferencial" "Asociado no avanza estado de periodo" "solo_direccion_general" "$OUT"

# R19-08: tarea programada (superusuario, sin sesion) cierra 2027-01.
OUT=$(sql_super "select partners.cerrar_periodo('2027-01');" 2>&1)
expect_eq "R19-08" "diferencial" "Tarea programada cierra 2027-01 y devuelve 2027-02" "2027-02" "$OUT"
OUT=$(sql_super "select estado || '/' || fecha_corte::text || '/' || coalesce(fecha_limite_liquidacion::text,'nulo') from partners.periodos_liquidacion where periodo='2027-01';")
expect_eq "R19-08b" "diferencial" "2027-01 en conciliacion, corte 2027-01-31, limite nulo sin calendario feb 2027" "en_conciliacion/2027-01-31/nulo" "$OUT"
OUT=$(sql_super "select estado from partners.periodos_liquidacion where periodo='2027-02';")
expect_eq "R19-08c" "diferencial" "Periodo 2027-02 creado abierto por el corte" "abierto" "$OUT"

# R19-09: el corte queda auditado.
OUT=$(sql_super "select count(*) from partners.auditoria where accion='cerrar_periodo';")
expect_eq "R19-09" "diferencial" "Auditoria registra los cierres de periodo" "2" "$OUT"

echo "== RESUMEN =="
echo "PASA=$PASS FALLO=$FAIL BLOQUEADO=$BLOQ TOTAL=$((PASS+FAIL+BLOQ))"
echo "RESUMEN PASA=$PASS FALLO=$FAIL BLOQUEADO=$BLOQ TOTAL=$((PASS+FAIL+BLOQ))" >> "$LOG"
