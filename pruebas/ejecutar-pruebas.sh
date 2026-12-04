#!/bin/bash
# ============================================================================
# OT-DT-PARTNERS-03, Frente B — ejecutar-pruebas.sh
# Ejecuta las pruebas PF (funcionales), PFIN (financieras) y PSEG
# (seguridad) del diseno-capa-servidor.txt seccion 8 contra la base
# aislada partners_aislado (PostgreSQL 17.12 local 127.0.0.1:5433).
# Uso: ./ejecutar-pruebas.sh [--rebuild]
#   --rebuild: recrea la base desde cero (migraciones 00-05 + fixtures).
#   Sin --rebuild: usa la base tal como esta (las pruebas asumen base
#   limpia; si ya se ejecuto antes, usar --rebuild).
# Cada caso registra una linea en resultados-pruebas.log con formato:
#   ID [categoria] RESULTADO - evidencia
# Sin caracteres de tuberia en los archivos de salida.
# Las pruebas usan datos ficticios. No tocan produccion ni Supabase real.
# ============================================================================
set -u
cd "$(dirname "$0")/.." || exit 1
BIN="$HOME/workspace/ev-react-07/item-2/pg17/pgsql/bin"
DB="partners_aislado"
LOG="pruebas/resultados-pruebas.log"
: > "$LOG"
PASS=0
FAIL=0
BLOQ=0

# UUID fijos de los fixtures (ver pruebas/setup-fixtures.sql).
DG='10000000-0000-4000-8000-000000000001'
UA='10000000-0000-4000-8000-0000000000a1'
UB='10000000-0000-4000-8000-0000000000a2'
UP='10000000-0000-4000-8000-0000000000c1'
US='10000000-0000-4000-8000-0000000000c2'
UJ='10000000-0000-4000-8000-0000000000c3'
AL1='10000000-0000-4000-8000-0000000000b1'
AL2='10000000-0000-4000-8000-0000000000b2'
AL3='10000000-0000-4000-8000-0000000000b3'
AL4='10000000-0000-4000-8000-0000000000b4'
AL5='10000000-0000-4000-8000-0000000000b5'
AL6='10000000-0000-4000-8000-0000000000b6'
AL7='10000000-0000-4000-8000-0000000000b7'
AL8='10000000-0000-4000-8000-0000000000b8'
AL9='10000000-0000-4000-8000-0000000000b9'
AL10='10000000-0000-4000-8000-0000000000d1'
AL11='10000000-0000-4000-8000-0000000000d2'
AL12='10000000-0000-4000-8000-0000000000d3'

S_DG="SET ROLE authenticated; SET app.uid='$DG'; SET TIME ZONE 'America/Mexico_City';"
S_A="SET ROLE authenticated; SET app.uid='$UA'; SET TIME ZONE 'America/Mexico_City';"
S_B="SET ROLE authenticated; SET app.uid='$UB'; SET TIME ZONE 'America/Mexico_City';"
S_P="SET ROLE authenticated; SET app.uid='$UP'; SET TIME ZONE 'America/Mexico_City';"
S_S="SET ROLE authenticated; SET app.uid='$US'; SET TIME ZONE 'America/Mexico_City';"
S_J="SET ROLE authenticated; SET app.uid='$UJ'; SET TIME ZONE 'America/Mexico_City';"
S_AL1="SET ROLE authenticated; SET app.uid='$AL1'; SET TIME ZONE 'America/Mexico_City';"
S_AL2="SET ROLE authenticated; SET app.uid='$AL2'; SET TIME ZONE 'America/Mexico_City';"
S_NOIN="SET ROLE authenticated; SET TIME ZONE 'America/Mexico_City';"
S_ANON="SET ROLE anon; SET TIME ZONE 'America/Mexico_City';"
S_SUPER="SET TIME ZONE 'America/Mexico_City';"

# sql_as <setup> <sql> : ejecuta SQL en una sesion nueva; imprime salida.
sql_as() {
  local setup="$1"; shift
  "$BIN/psql" -h 127.0.0.1 -p 5433 -U postgres -d "$DB" -X -q -t -A -v ON_ERROR_STOP=1 -c "$setup $*" 2>&1
}

# sql_super <sql> : como superusuario (solo siembra y verificacion de estado).
sql_super() {
  "$BIN/psql" -h 127.0.0.1 -p 5433 -U postgres -d "$DB" -X -q -t -A -v ON_ERROR_STOP=1 -c "$S_SUPER $*" 2>&1
}

reg() { # reg <id> <categoria> <resultado> <evidencia>
  echo "$1 [$2] $3 - $4" >> "$LOG"
  case "$3" in
    PASA) PASS=$((PASS+1));;
    FALLO) FAIL=$((FAIL+1));;
    *) BLOQ=$((BLOQ+1));;
  esac
  echo "$1 [$2] $3 - $4"
}

expect_eq() { # expect_eq <id> <categoria> <descripcion> <esperado> <actual>
  if [ "$4" = "$5" ]; then reg "$1" "$2" "PASA" "$3. Esperado: $4. Obtenido: $5"; else reg "$1" "$2" "FALLO" "$3. Esperado: $4. Obtenido: $5"; fi
}

expect_contains() { # expect_contains <id> <categoria> <descripcion> <aguja> <texto>
  if printf '%s' "$5" | grep -qF "$4"; then reg "$1" "$2" "PASA" "$3. Contiene: $4"; else reg "$1" "$2" "FALLO" "$3. Se esperaba que contuviera: $4. Obtenido: $5"; fi
}

expect_error() { # expect_error <id> <categoria> <descripcion> <aguja> <salida>
  if printf '%s' "$5" | grep -qiE "ERROR|error" && printf '%s' "$5" | grep -qF "$4"; then
    reg "$1" "$2" "PASA" "$3. Error esperado con: $4"
  else
    reg "$1" "$2" "FALLO" "$3. Se esperaba error con: $4. Obtenido: $5"
  fi
}

# ---- Reconstruccion ---------------------------------------------------------
if [ "${1:-}" = "--rebuild" ]; then
  echo "Reconstruyendo base $DB desde cero..."
  "$BIN/psql" -h 127.0.0.1 -p 5433 -U postgres -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $DB;" -c "CREATE DATABASE $DB;" > /dev/null 2>&1
  mkdir -p logs
  "$BIN/psql" -h 127.0.0.1 -p 5433 -U postgres -d "$DB" -v ON_ERROR_STOP=1 -q -f "$HOME/workspace/ev-react-07/item-2/00-base-supabase-stubs.sql" > /dev/null 2>&1
  for f in sql/00b-esquema-real-adaptacion.sql sql/01-esquema.sql sql/02-funciones-rls.sql sql/02b-proteger-estado.sql sql/03-rpc.sql sql/04-calendario.sql sql/05-limite-frecuencia.sql pruebas/setup-fixtures.sql; do
    echo "Aplicando $f..."
    "$BIN/psql" -h 127.0.0.1 -p 5433 -U postgres -d "$DB" -v ON_ERROR_STOP=1 -q -f "$f" > "logs/aplicar-$(basename "$f" .sql).log" 2>&1 || { echo "FALLO al aplicar $f, ver logs/"; exit 1; }
  done
  echo "Base reconstruida."
fi

# ---- Preparacion: asociados A y B activos con contrato, PEND, SUSP, BAJA ----
echo "== Preparacion de asociados =="
IDA=$(sql_as "$S_DG" "select partners.registrar_asociado('persona','Asociado A',null,'4531111111','asociado-a@ejemplo.invalid','Calle A 1','Apatzingan','{}'::jsonb);")
IDB=$(sql_as "$S_DG" "select partners.registrar_asociado('negocio','Asociado B SA','Representante B','4532222222','asociado-b@ejemplo.invalid','Calle B 2','Buenavista','{}'::jsonb);")
IDP=$(sql_as "$S_DG" "select partners.registrar_asociado('persona','Asociado Pendiente',null,'4533333333','pendiente@ejemplo.invalid','Calle P 3','Tepalcatepec','{}'::jsonb);")
IDS=$(sql_as "$S_DG" "select partners.registrar_asociado('persona','Asociado Suspendido',null,'4534444444','suspendido@ejemplo.invalid','Calle S 4','Apatzingan','{}'::jsonb);")
IDJ=$(sql_as "$S_DG" "select partners.registrar_asociado('persona','Asociado Baja',null,'4535555555','baja@ejemplo.invalid','Calle J 5','Buenavista','{}'::jsonb);")
echo "Asociados creados: A=$IDA B=$IDB P=$IDP S=$IDS J=$IDJ"
# Vincular user_id (la vinculacion la hace el alta de acceso en produccion;
# en aislado se siembra como superusuario para poder probar las RPC).
sql_super "update partners.asociados set user_id='$UA' where id='$IDA'; update partners.asociados set user_id='$UB' where id='$IDB'; update partners.asociados set user_id='$UP' where id='$IDP'; update partners.asociados set user_id='$US' where id='$IDS'; update partners.asociados set user_id='$UJ' where id='$IDJ';"
# Contratos y activacion de A, B, SUSP y BAJA (estos dos ultimos se suspenden o dan de baja despues).
for X in "$IDA" "$IDB" "$IDS" "$IDJ"; do
  sql_as "$S_DG" "select partners.crear_contrato_asociado('$X', current_date, (current_date + interval '1 year')::date, null);" > /dev/null
  sql_as "$S_DG" "select partners.cambiar_estado_asociado('$X','contrato_pendiente','contrato firmado');" > /dev/null
  sql_as "$S_DG" "select partners.cambiar_estado_asociado('$X','activo','activacion por DG');" > /dev/null
done
sql_as "$S_DG" "select partners.cambiar_estado_asociado('$IDS','suspendido','suspension de prueba');" > /dev/null
sql_as "$S_DG" "select partners.cambiar_estado_asociado('$IDJ','baja_voluntaria','baja voluntaria de prueba');" > /dev/null
# Telefono de publicidad validado para A y B; campanas.
sql_as "$S_DG" "select partners.validar_telefono_publicidad('$IDA','4531111111');" > /dev/null
sql_as "$S_DG" "select partners.validar_telefono_publicidad('$IDB','4532222222');" > /dev/null
CAM_CURSO=$(sql_as "$S_DG" "select partners.crear_campana('curso','Curso de Barberia','Formacion practica con certificacion SEP-CONOCER.',40000,array['cuadrado','historia','vertical'],current_date,(current_date + interval '90 days')::date,false);")
sql_as "$S_DG" "select partners.autorizar_campana('$CAM_CURSO');" > /dev/null
CAM_CERT=$(sql_as "$S_DG" "select partners.crear_campana('certificacion','Certificacion EC1136','Certifica tus competencias.',null,array['cuadrado','vertical'],current_date,(current_date + interval '90 days')::date,true);")
echo "Campanas: curso=$CAM_CURSO cert-borrador=$CAM_CERT"
echo "Estados: $(sql_super "select estado, count(*) from partners.asociados group by 1 order by 1;" | tr '\n' ' ')"

# ---- Helpers de aceptacion ---------------------------------------------------
# aceptar <folio> <alumno_uid> <duracion> : acepta por DG con vencimientos
# inscripcion hoy+7 y mensualidad k hoy+k meses. Devuelve el conteo.
aceptar() {
  local folio="$1" alum="$2" dur="$3" insc venc_arr i
  insc=$(sql_super "select id from public.inscripciones where perfil_id='$alum';")
  venc_arr="array["
  for i in $(seq 1 "$dur"); do
    [ "$i" -gt 1 ] && venc_arr="$venc_arr,"
    venc_arr="$venc_arr((current_date + interval '$i month'))::date"
  done
  venc_arr="$venc_arr]"
  sql_as "$S_DG" "select partners.aceptar_preinscripcion('$folio','$insc',$dur,(current_date + 7)::date,$venc_arr);"
}
insc_de() { sql_super "select id from public.inscripciones where perfil_id='$1' and estado='pre-registro' limit 1;"; }

echo "== PF funcionales =="
# PF-01 Registro por DG: pendiente, codigo generado, sin contrato no activa.
COD_A=$(sql_super "select codigo_publico from partners.asociados where id='$IDA';")
EST_P=$(sql_super "select estado from partners.asociados where id='$IDP';")
OUT=$(sql_as "$S_DG" "select partners.cambiar_estado_asociado('$IDP','activo','intento sin contrato');")
expect_eq "PF-01" "funcional" "Asociado P sigue pendiente y codigo A con prefijo DRK" "pendiente|DRK-" "$EST_P|$(printf '%s' "$COD_A" | cut -c1-4)"
expect_error "PF-01b" "funcional" "Activacion sin contrato rechazada" "activacion_sin_contrato" "$OUT"
# PF-02 Ciclo de vida con contrato: 3 cambios auditados.
IDC=$(sql_as "$S_DG" "select partners.registrar_asociado('persona','Asociado Ciclo',null,'4536666666','ciclo@ejemplo.invalid','Calle C 6','Apatzingan','{}'::jsonb);")
sql_as "$S_DG" "select partners.cambiar_estado_asociado('$IDC','en_revision','revision de expediente');" > /dev/null
sql_as "$S_DG" "select partners.crear_contrato_asociado('$IDC', current_date, (current_date + interval '1 year')::date, null);" > /dev/null
sql_as "$S_DG" "select partners.cambiar_estado_asociado('$IDC','contrato_pendiente','contrato firmado');" > /dev/null
sql_as "$S_DG" "select partners.cambiar_estado_asociado('$IDC','activo','activacion por DG');" > /dev/null
AUD_C=$(sql_super "select count(*) from partners.auditoria where registro_id='$IDC' and accion='cambiar_estado_asociado';")
EST_C=$(sql_super "select estado from partners.asociados where id='$IDC';")
expect_eq "PF-02" "funcional" "Ciclo pendiente-en_revision-contrato_pendiente-activo con 3 auditorias" "activo|3" "$EST_C|$AUD_C"
# PF-03 Activacion sin contrato rechazada (asociado D nuevo, sin contrato).
IDD=$(sql_as "$S_DG" "select partners.registrar_asociado('persona','Asociado SinContrato',null,'4537777777','sincontrato@ejemplo.invalid','Calle D 7','Buenavista','{}'::jsonb);")
OUT=$(sql_as "$S_DG" "select partners.cambiar_estado_asociado('$IDD','activo','intento sin contrato');")
EST_D=$(sql_super "select estado from partners.asociados where id='$IDD';")
expect_error "PF-03" "funcional" "Activacion sin contrato rechazada" "activacion_sin_contrato" "$OUT"
expect_eq "PF-03b" "funcional" "Estado D sigue pendiente tras el rechazo" "pendiente" "$EST_D"
# PF-04 Bajas sin salida.
OUT1=$(sql_as "$S_DG" "select partners.cambiar_estado_asociado('$IDJ','activo','intento de reactivar baja');")
OUT2=$(sql_as "$S_DG" "select partners.cambiar_estado_asociado('$IDD','baja_administrativa','baja administrativa de prueba');")
OUT3=$(sql_as "$S_DG" "select partners.cambiar_estado_asociado('$IDD','activo','intento de reactivar baja administrativa');")
expect_error "PF-04" "funcional" "Baja voluntaria sin salida" "transicion_no_permitida" "$OUT1"
expect_error "PF-04b" "funcional" "Baja administrativa sin salida" "transicion_no_permitida" "$OUT3"
# PF-05 Preinscripcion por asociado activo.
CURP1='AAAA000101HDFXXX01'
FOL1=$(sql_as "$S_A" "select partners.preinscribir('$CURP1','Prospecto Uno','4531000101','prospecto1@ejemplo.invalid','Apatzingan','barberia',null,'enlace','Apatzingan');")
ROW5=$(sql_super "select etapa_contacto||'/'||estado||'/'||(curp_hash = encode(sha256(convert_to('$CURP1','UTF8')),'hex'))::text||'/'||((vence::date - fecha::date) = 90)::text from partners.preinscripciones where folio='$FOL1';")
NOCURP=$(sql_super "select count(*) from information_schema.columns where table_schema='partners' and table_name='preinscripciones' and column_name='curp';")
expect_eq "PF-05" "funcional" "Folio de servidor, etapa pre_registro, pendiente, hash SHA-256, vence fecha mas 90 dias" "pre_registro/pendiente/true/true" "$ROW5"
expect_eq "PF-05b" "funcional" "Sin columna curp en claro en preinscripciones" "0" "$NOCURP"
# PF-06 Duplicado por CURP rechazado.
OUT=$(sql_as "$S_A" "select partners.preinscribir('$CURP1','Prospecto Duplicado','4531000102','dup@ejemplo.invalid','Apatzingan','barberia',null,'enlace','Apatzingan');")
expect_error "PF-06" "funcional" "Segunda preinscripcion con misma CURP rechazada" "curp_duplicada" "$OUT"
# PF-07 Preinscripcion por asociado pendiente rechazada.
OUT=$(sql_as "$S_P" "select partners.preinscribir('BBBB000101HDFXXX02','Prospecto Pend','4531000103','pend@ejemplo.invalid','Apatzingan','barberia',null,'manual','Apatzingan');")
CNT_P=$(sql_super "select count(*) from partners.preinscripciones where asociado_id='$IDP';")
expect_error "PF-07" "funcional" "Asociado pendiente no puede preinscribir" "asociado_no_activo" "$OUT"
expect_eq "PF-07b" "funcional" "Cero preinscripciones del asociado pendiente" "0" "$CNT_P"
# PF-08 Preinscripcion vencida no bloquea un nuevo registro con la misma CURP.
CURP2='BBBB000101HDFXXX02'
FOL2=$(sql_as "$S_A" "select partners.preinscribir('$CURP2','Prospecto Dos','4531000104','prospecto2@ejemplo.invalid','Apatzingan','barberia',null,'qr','Apatzingan');")
sql_super "update partners.preinscripciones set vence = now() - interval '1 day', estado='vencida', etapa_contacto='vencida' where folio='$FOL2';"
FOL2B=$(sql_as "$S_A" "select partners.preinscribir('$CURP2','Prospecto Dos Bis','4531000104','prospecto2@ejemplo.invalid','Apatzingan','barberia',null,'qr','Apatzingan');")
expect_contains "PF-08" "funcional" "Nuevo pre-registro aceptado tras vencer el anterior" "PRE-" "$FOL2B"
# PF-09 Aceptacion duracion 6: 7 obligaciones, total 880000.
N9=$(aceptar "$FOL1" "$AL1" 6)
TOT9=$(sql_super "select count(*)||'/'||sum(exigible)||'/'||count(*) filter (where vence is not null)||'/'||count(distinct duracion_meses) from partners.obligaciones where inscripcion_id='$(insc_de "$AL1")';")
expect_eq "PF-09" "funcional" "Duracion 6 crea 7 obligaciones por 880000 centavos, todas con vence y duracion 6" "7|7/880000/7/1" "$N9|$TOT9"
# PF-10 Aceptacion duracion 7: 8 obligaciones, total 1020000.
CURP3='CCCC000101HDFXXX03'
FOL3=$(sql_as "$S_A" "select partners.preinscribir('$CURP3','Prospecto Tres','4531000105','prospecto3@ejemplo.invalid','Buenavista','barberia',null,'referido','Buenavista');")
N10=$(aceptar "$FOL3" "$AL2" 7)
TOT10=$(sql_super "select count(*)||'/'||sum(exigible) from partners.obligaciones where inscripcion_id='$(insc_de "$AL2")';")
expect_eq "PF-10" "funcional" "Duracion 7 crea 8 obligaciones por 1020000 centavos" "8|8/1020000" "$N10|$TOT10"
# PF-11 Aceptacion duracion 8: 9 obligaciones, total 1160000.
CURP4='DDDD000101HDFXXX04'
FOL4=$(sql_as "$S_A" "select partners.preinscribir('$CURP4','Prospecto Cuatro','4531000106','prospecto4@ejemplo.invalid','Tepalcatepec','barberia',null,'manual','Tepalcatepec');")
N11=$(aceptar "$FOL4" "$AL3" 8)
TOT11=$(sql_super "select count(*)||'/'||sum(exigible) from partners.obligaciones where inscripcion_id='$(insc_de "$AL3")';")
expect_eq "PF-11" "funcional" "Duracion 8 crea 9 obligaciones por 1160000 centavos" "9|9/1160000" "$N11|$TOT11"
# PF-12 Aceptacion por asociado rechazada.
CURP5='EEEE000101HDFXXX05'
FOL5=$(sql_as "$S_A" "select partners.preinscribir('$CURP5','Prospecto Cinco','4531000107','prospecto5@ejemplo.invalid','Apatzingan','barberia',null,'enlace','Apatzingan');")
INSC4=$(insc_de "$AL4")
OUT=$(sql_as "$S_A" "select partners.aceptar_preinscripcion('$FOL5','$INSC4',6,(current_date + 7)::date,array[((current_date + interval '1 month'))::date,((current_date + interval '2 month'))::date,((current_date + interval '3 month'))::date,((current_date + interval '4 month'))::date,((current_date + interval '5 month'))::date,((current_date + interval '6 month'))::date]);")
CNT12=$(sql_super "select count(*) from partners.obligaciones where inscripcion_id='$INSC4';")
expect_error "PF-12" "funcional" "Aceptacion por asociado rechazada" "solo_direccion_general" "$OUT"
expect_eq "PF-12b" "funcional" "Cero obligaciones tras intento de asociado" "0" "$CNT12"
# PF-13 Duracion 5 o 9 rechazada.
OUT1=$(sql_as "$S_DG" "select partners.aceptar_preinscripcion('$FOL5','$INSC4',5,(current_date + 7)::date,array[((current_date + interval '1 month'))::date,((current_date + interval '2 month'))::date,((current_date + interval '3 month'))::date,((current_date + interval '4 month'))::date,((current_date + interval '5 month'))::date]);")
OUT2=$(sql_as "$S_DG" "select partners.aceptar_preinscripcion('$FOL5','$INSC4',9,(current_date + 7)::date,array[((current_date + interval '1 month'))::date,((current_date + interval '2 month'))::date,((current_date + interval '3 month'))::date,((current_date + interval '4 month'))::date,((current_date + interval '5 month'))::date,((current_date + interval '6 month'))::date,((current_date + interval '7 month'))::date,((current_date + interval '8 month'))::date,((current_date + interval '9 month'))::date]);")
expect_error "PF-13" "funcional" "Duracion 5 rechazada" "duracion_invalida" "$OUT1"
expect_error "PF-13b" "funcional" "Duracion 9 rechazada" "duracion_invalida" "$OUT2"
# PF-14 Aceptacion sin vence de mensualidades rechazada.
OUT=$(sql_as "$S_DG" "select partners.aceptar_preinscripcion('$FOL5','$INSC4',6,(current_date + 7)::date,array[((current_date + interval '1 month'))::date,((current_date + interval '2 month'))::date,((current_date + interval '3 month'))::date,((current_date + interval '4 month'))::date,((current_date + interval '5 month'))::date]);")
CNT14=$(sql_super "select count(*) from partners.obligaciones where inscripcion_id='$INSC4';")
expect_error "PF-14" "funcional" "Aceptacion con 5 vence para duracion 6 rechazada" "vence_mensualidades_incompleto" "$OUT"
expect_eq "PF-14b" "funcional" "Cero obligaciones tras PF-14" "0" "$CNT14"
# PF-15 Aceptacion duplicada de la misma preinscripcion rechazada.
INSC1=$(insc_de "$AL1")
OUT=$(sql_as "$S_DG" "select partners.aceptar_preinscripcion('$FOL1','$INSC1',6,(current_date + 7)::date,array[((current_date + interval '1 month'))::date,((current_date + interval '2 month'))::date,((current_date + interval '3 month'))::date,((current_date + interval '4 month'))::date,((current_date + interval '5 month'))::date,((current_date + interval '6 month'))::date]);")
CNT15=$(sql_super "select count(*) from partners.obligaciones where inscripcion_id='$INSC1';")
expect_error "PF-15" "funcional" "Segunda aceptacion del mismo folio rechazada" "preinscripcion_no_pendiente" "$OUT"
expect_eq "PF-15b" "funcional" "Siguen 7 obligaciones, no 14" "7" "$CNT15"
# PF-16 Inscripcion ya activa: segunda inscripcion inscrita del mismo perfil.
CURP6='FFFF000101HDFXXX06'
FOL6=$(sql_as "$S_A" "select partners.preinscribir('$CURP6','Prospecto Seis','4531000108','prospecto6@ejemplo.invalid','Apatzingan','barberia',null,'enlace','Apatzingan');")
INSC1B=$(sql_super "insert into public.personas (nombre_completo) values ('Alumno Uno Bis') returning id;")
INSC1B_ID=$(sql_super "insert into public.inscripciones (perfil_id, nombre_completo, correo, estado, persona_id) values ('$AL1','Alumno Uno','alumno01@ejemplo.invalid','inscrito','$INSC1B') returning id;")
OUT=$(sql_as "$S_DG" "select partners.aceptar_preinscripcion('$FOL6','$INSC1B_ID',6,(current_date + 7)::date,array[((current_date + interval '1 month'))::date,((current_date + interval '2 month'))::date,((current_date + interval '3 month'))::date,((current_date + interval '4 month'))::date,((current_date + interval '5 month'))::date,((current_date + interval '6 month'))::date]);")
CNT16=$(sql_super "select count(*) from partners.obligaciones where inscripcion_id='$INSC1B_ID';")
expect_error "PF-16" "funcional" "Aceptacion con inscripcion duplicada rechazada con revision administrativa" "inscripcion_duplicada" "$OUT"
expect_eq "PF-16b" "funcional" "Cero obligaciones nuevas en la inscripcion duplicada" "0" "$CNT16"
# PF-17 Avisos: acepto ALUM4 duracion 6 y ajusto vence para simular el paso del tiempo.
N17=$(aceptar "$FOL5" "$AL4" 6)
INSC4_ID="$INSC4"
sql_super "update partners.obligaciones set vence = (timezone('America/Mexico_City', now()))::date + 5 where inscripcion_id='$INSC4_ID' and mensualidad=1;"
sql_super "update partners.obligaciones set vence = (timezone('America/Mexico_City', now()))::date + 1 where inscripcion_id='$INSC4_ID' and mensualidad=2;"
sql_super "update partners.obligaciones set vence = (timezone('America/Mexico_City', now()))::date where inscripcion_id='$INSC4_ID' and mensualidad=3;"
sql_super "update partners.obligaciones set vence = (timezone('America/Mexico_City', now()))::date - 3 where inscripcion_id='$INSC4_ID' and mensualidad=4;"
sql_super "update partners.obligaciones set vence = (timezone('America/Mexico_City', now()))::date - 7 where inscripcion_id='$INSC4_ID' and mensualidad=5;"
CRE17=$(sql_as "$S_DG" "select partners.sincronizar_avisos((timezone('America/Mexico_City', now()))::date);")
AV17=$(sql_super "select string_agg(etapa||':'||canal||':'||cnt, ',' order by etapa) from (select etapa, canal, count(*) as cnt from partners.avisos_cobranza where inscripcion_id='$INSC4_ID' group by etapa, canal) s;")
expect_eq "PF-17" "funcional" "Sincronizacion crea 5 avisos" "5" "$CRE17"
expect_contains "PF-17b" "funcional" "Aviso preventivo en vence mas 5 dias" "preventivo:interno:1" "$AV17"
expect_contains "PF-17c" "funcional" "Aviso proximo en vence mas 1 dia" "proximo:interno:1" "$AV17"
expect_contains "PF-17d" "funcional" "Aviso vence el dia del vencimiento" "vence:interno:1" "$AV17"
expect_contains "PF-17e" "funcional" "Aviso vencido a los 3 dias" "vencido:interno:1" "$AV17"
expect_contains "PF-17f" "funcional" "Aviso alerta con canal administracion a los 7 dias" "alerta:administracion:1" "$AV17"
# PF-18 Aviso sin vence imposible por DDL.
OBL_M6=$(sql_super "select id from partners.obligaciones where inscripcion_id='$INSC4_ID' and mensualidad=6;")
OUT=$(sql_super "insert into partners.avisos_cobranza (obligacion_id, inscripcion_id, etapa, canal, vence, saldo_centavos) values ('$OBL_M6','$INSC4_ID','preventivo','interno',NULL,140000);")
expect_error "PF-18" "funcional" "Insercion de aviso sin vence falla por NOT NULL" "null value" "$OUT"
# PF-19 Pago completo cancela avisos pendientes de la obligacion.
OBL_M1=$(sql_super "select id from partners.obligaciones where inscripcion_id='$INSC4_ID' and mensualidad=1;")
PAG19=$(sql_as "$S_DG" "select partners.confirmar_pago('PF19-001','$OBL_M1',140000,'institucional','REF-PF19');")
AV19=$(sql_super "select count(*) from partners.avisos_cobranza where obligacion_id='$OBL_M1' and estado='pendiente';")
expect_eq "PF-19" "funcional" "Tras pagar la mensualidad 1 quedan 0 avisos pendientes" "0" "$AV19"
# PF-20 Publicidad sin campana autorizada rechazada.
OUT=$(sql_as "$S_A" "select partners.preparar_publicidad('$CAM_CERT','cuadrado');")
expect_error "PF-20" "funcional" "Publicidad con campana en borrador rechazada" "campana_no_autorizada" "$OUT"
# PF-21 Publicidad con campana autorizada y telefono validado.
PUB21=$(sql_as "$S_A" "select partners.preparar_publicidad('$CAM_CURSO','vertical');")
expect_contains "PF-21" "funcional" "Publicidad devuelve telefono validado" "4531111111" "$PUB21"
expect_contains "PF-21b" "funcional" "Publicidad devuelve logos ICSD DRAKON CONOCER" "ICSD" "$PUB21"
expect_contains "PF-21c" "funcional" "Publicidad devuelve registro CE0059-OC181-25" "CE0059-OC181-25" "$PUB21"
expect_contains "PF-21d" "funcional" "Publicidad devuelve referencia codigo publico de A" "$COD_A" "$PUB21"
# PF-22 Credencial de asociado: segunda emision revoca la primera.
TOKEN_A1=$(sql_as "$S_DG" "select partners.emitir_credencial_asociado('$IDA');")
TOKEN_A2=$(sql_as "$S_DG" "select partners.emitir_credencial_asociado('$IDA');")
CRE22=$(sql_super "select count(*) filter (where revocada = true)||'/'||count(*) filter (where revocada = false) from partners.credenciales_asociado where asociado_id='$IDA';")
VER22=$(sql_as "$S_DG" "select partners.verificar_credencial_asociado('$TOKEN_A2');")
expect_eq "PF-22" "funcional" "Primera credencial revocada y segunda vigente" "1/1" "$CRE22"
expect_contains "PF-22b" "funcional" "Verificacion por hash responde vigente true" "vigente\": true" "$VER22"
# PF-23 Recibos consecutivos sin huecos.
OBL_M2=$(sql_super "select id from partners.obligaciones where inscripcion_id='$INSC4_ID' and mensualidad=2;")
sql_as "$S_DG" "select partners.confirmar_pago('PF23-001','$OBL_M2',140000,'institucional','REF-PF23');" > /dev/null
REC23=$(sql_super "select string_agg(folio, ',' order by consecutivo) from partners.recibos;")
expect_eq "PF-23" "funcional" "Dos primeros recibos DRK-2026-000001 y DRK-2026-000002" "DRK-2026-000001,DRK-2026-000002" "$REC23"
# PF-24 Verificacion publica de recibo.
REC1=$(sql_super "select id from partners.recibos order by consecutivo limit 1;")
HASH24=$(sql_super "select encode(sha256(convert_to('TOKEN-TEST-PF24','UTF8')),'hex');")
sql_as "$S_DG" "select partners.registrar_credencial_recibo('$REC1','$HASH24','{\"iv\":\"AAECAwQFBgcICQoLDA0ODw==\",\"data\":\"AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=\",\"nota\":\"cifrado simulado de prueba\"}'::jsonb,'test-k1');" > /dev/null
VER24=$(sql_as "$S_NOIN" "select partners.verificar_recibo_publico('TOKEN-TEST-PF24');")
VER24B=$(sql_as "$S_NOIN" "select partners.verificar_recibo_publico('TOKEN-INVENTADO-XYZ');")
expect_contains "PF-24" "funcional" "Token valido devuelve valido true con folio" "valido\": true" "$VER24"
expect_contains "PF-24b" "funcional" "Token inventado devuelve valido false" "valido\": false" "$VER24B"

# ---- Helpers financieros -----------------------------------------------------
preinscribir_y_aceptar() { # <alumno_uid> <curp> <duracion> <nombre> <telefono>
  local fol
  fol=$(sql_as "$S_A" "select partners.preinscribir('$2','$4','$5','p$5@ejemplo.invalid','Apatzingan','barberia',null,'enlace','Apatzingan');")
  aceptar "$fol" "$1" "$3"
}
pagar() { # pagar <key> <alumno_uid> <mensualidad> <importe>
  local obl
  obl=$(sql_super "select id from partners.obligaciones where inscripcion_id='$(insc_de "$2")' and mensualidad=$3;")
  sql_as "$S_DG" "select partners.confirmar_pago('$1','$obl',$4,'institucional',null);"
}
comision_de() { # comision_de <alumno_uid> <mensualidad> : devuelve monto/estado/periodo
  sql_super "select coalesce(c.monto::text,'SIN')||'/'||coalesce(c.estado,'SIN')||'/'||coalesce(c.periodo,'SIN') from partners.obligaciones o left join partners.comisiones c on c.obligacion_id=o.id where o.inscripcion_id='$(insc_de "$1")' and o.mensualidad=$2;"
}

echo "== PFIN financieras =="
# PFIN-01 Inscripcion liquidada: comision 20000, generada, periodo 2026-12.
pagar 'PFIN01-001' "$AL1" 0 40000 > /dev/null
expect_eq "PFIN-01" "financiera" "Inscripcion liquidada genera comision 20000 generada periodo 2026-12" "20000/generada/2026-12" "$(comision_de "$AL1" 0)"
# PFIN-02 Primera mensualidad liquidada: comision 10000.
pagar 'PFIN02-001' "$AL1" 1 140000 > /dev/null
expect_eq "PFIN-02" "financiera" "Mensualidad 1 liquidada genera comision 10000" "10000/generada/2026-12" "$(comision_de "$AL1" 1)"
# PFIN-03 Mensualidades 2 a 8 liquidadas (ALUM3, 8 meses): 7 comisiones de 10000.
for m in 2 3 4 5 6 7 8; do pagar "PFIN03-00$m" "$AL3" "$m" 140000 > /dev/null; done
TOT03=$(sql_super "select count(*)||'/'||sum(c.monto) from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL3")' and o.tipo='mensualidad';")
expect_eq "PFIN-03" "financiera" "7 mensualidades liquidadas dan 7 comisiones de 10000, total 70000" "7/70000" "$TOT03"
# PFIN-04 Curso completo 8 meses (ALUM3): comisiones 100000, ingresos 1160000.
pagar 'PFIN04-001' "$AL3" 0 40000 > /dev/null
pagar 'PFIN04-002' "$AL3" 1 140000 > /dev/null
TOT04=$(sql_super "select sum(c.monto)||'/'||sum(p.importe) from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id join partners.pagos p on p.obligacion_id=o.id where o.inscripcion_id='$(insc_de "$AL3")';")
expect_eq "PFIN-04" "financiera" "Curso 8 meses: comisiones 100000 centavos e ingresos 1160000 centavos" "100000/1160000" "$TOT04"
# PFIN-05 Curso completo 6 meses (ALUM1): comisiones 80000, ingresos 880000.
for m in 2 3 4 5 6; do pagar "PFIN05-00$m" "$AL1" "$m" 140000 > /dev/null; done
TOT05=$(sql_super "select (select sum(monto) from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL1")')||'/'||(select sum(importe) from partners.pagos p join partners.obligaciones o on o.id=p.obligacion_id where o.inscripcion_id='$(insc_de "$AL1")');")
expect_eq "PFIN-05" "financiera" "Curso 6 meses: comisiones 80000 centavos e ingresos 880000 centavos" "80000/880000" "$TOT05"
# PFIN-06 Curso completo 7 meses (ALUM2): comisiones 90000, ingresos 1020000.
pagar 'PFIN06-000' "$AL2" 0 40000 > /dev/null
for m in 1 2 3 4 5 6 7; do pagar "PFIN06-00$m" "$AL2" "$m" 140000 > /dev/null; done
TOT06=$(sql_super "select (select sum(monto) from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL2")')||'/'||(select sum(importe) from partners.pagos p join partners.obligaciones o on o.id=p.obligacion_id where o.inscripcion_id='$(insc_de "$AL2")');")
expect_eq "PFIN-06" "financiera" "Curso 7 meses: comisiones 90000 centavos e ingresos 1020000 centavos" "90000/1020000" "$TOT06"
# PFIN-07 Pago parcial de inscripcion: comision 0, parcial, saldo 30000.
preinscribir_y_aceptar "$AL5" 'GGGG000101HDFXXX07' 6 'Prospecto Siete' '4531000109' > /dev/null
pagar 'PFIN07-001' "$AL5" 0 10000 > /dev/null
EST07=$(sql_super "select o.estado||'/'||partners.saldo_obligacion(o.id)||'/'||(select count(*) from partners.comisiones where obligacion_id=o.id) from partners.obligaciones o where o.inscripcion_id='$(insc_de "$AL5")' and o.mensualidad=0;")
expect_eq "PFIN-07" "financiera" "Abono 10000 de 40000: parcial, saldo 30000, comision 0" "parcial/30000/0" "$EST07"
# PFIN-08 Abono que liquida: comision 20000, liquidada.
pagar 'PFIN08-001' "$AL5" 0 30000 > /dev/null
EST08=$(sql_super "select o.estado||'/'||coalesce(c.monto::text,'SIN') from partners.obligaciones o left join partners.comisiones c on c.obligacion_id=o.id where o.inscripcion_id='$(insc_de "$AL5")' and o.mensualidad=0;")
expect_eq "PFIN-08" "financiera" "Segundo abono 30000 liquida y genera comision 20000" "liquidada/20000" "$EST08"
# PFIN-09 Exceso de pago rechazado.
preinscribir_y_aceptar "$AL6" 'HHHH000101HDFXXX08' 6 'Prospecto Ocho' '4531000110' > /dev/null
OUT=$(pagar 'PFIN09-001' "$AL6" 0 40001)
CNT09=$(sql_super "select count(*) from partners.pagos p join partners.obligaciones o on o.id=p.obligacion_id where o.inscripcion_id='$(insc_de "$AL6")';")
expect_error "PFIN-09" "financiera" "Pago 40001 sobre exigible 40000 rechazado" "exceso_pago" "$OUT"
expect_eq "PFIN-09b" "financiera" "Cero pagos tras el exceso" "0" "$CNT09"
# PFIN-10 Beca total en inscripcion (obligacion con exigible 0 sembrada como acto administrativo; sin RPC de beca en el diseno).
preinscribir_y_aceptar "$AL7" 'IIII000101HDFXXX09' 6 'Prospecto Nueve' '4531000111' > /dev/null
sql_super "update partners.obligaciones set exigible=0, estado='liquidada' where inscripcion_id='$(insc_de "$AL7")' and mensualidad=0;"
pagar 'PFIN10-001' "$AL7" 1 140000 > /dev/null
EST10=$(sql_super "select (select count(*) from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL7")' and o.mensualidad=0)||'/'||(select coalesce(c.monto::text,'SIN') from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL7")' and o.mensualidad=1);")
OBL_BECA=$(sql_super "select id from partners.obligaciones where inscripcion_id='$(insc_de "$AL7")' and mensualidad=0;")
OUT10=$(sql_as "$S_DG" "select partners.confirmar_pago('PFIN10-002','$OBL_BECA',10000,'institucional',null);")
expect_eq "PFIN-10" "financiera" "Beca en inscripcion genera comision 0 y mensualidad 1 conserva 10000" "0/10000" "$EST10"
expect_error "PFIN-10b" "financiera" "Pagar una obligacion beca (exigible 0) se rechaza" "obligacion_beca_sin_pago" "$OUT10"
# PFIN-11 Descuento liquidado: exigible reducido a 100000, comision ordinaria 10000.
preinscribir_y_aceptar "$AL8" 'JJJJ000101HDFXXX10' 6 'Prospecto Diez' '4531000112' > /dev/null
sql_super "update partners.obligaciones set exigible=100000 where inscripcion_id='$(insc_de "$AL8")' and mensualidad=1;"
pagar 'PFIN11-001' "$AL8" 1 100000 > /dev/null
expect_eq "PFIN-11" "financiera" "Mensualidad con descuento liquidada genera comision ordinaria 10000" "10000/generada/2026-12" "$(comision_de "$AL8" 1)"
# PFIN-12 Anticipos: tres mensualidades anticipadas, 3 comisiones, total 30000.
preinscribir_y_aceptar "$AL9" 'KKKK000101HDFXXX11' 6 'Prospecto Once' '4531000113' > /dev/null
for m in 1 2 3; do pagar "PFIN12-00$m" "$AL9" "$m" 140000 > /dev/null; done
TOT12=$(sql_super "select count(*)||'/'||sum(c.monto) from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL9")';")
expect_eq "PFIN-12" "financiera" "Tres anticipos generan 3 comisiones por 30000 centavos" "3/30000" "$TOT12"
# PFIN-13 Idempotencia: misma clave dos veces, un solo pago, comision y recibo.
OUT13A=$(pagar 'PFIN13-001' "$AL9" 4 140000)
OUT13B=$(pagar 'PFIN13-001' "$AL9" 4 140000)
CNT13=$(sql_super "select count(*)||'/'||(select count(*) from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL9")' and o.mensualidad=4)||'/'||(select count(*) from partners.recibos r join partners.pagos p on p.id=r.pago_id join partners.obligaciones o on o.id=p.obligacion_id where o.inscripcion_id='$(insc_de "$AL9")' and o.mensualidad=4) from partners.pagos p join partners.obligaciones o on o.id=p.obligacion_id where o.inscripcion_id='$(insc_de "$AL9")' and o.mensualidad=4;")
expect_eq "PFIN-13" "financiera" "Idempotencia: 1 pago, 1 comision, 1 recibo tras dos llamadas" "1/1/1" "$CNT13"
expect_eq "PFIN-13b" "financiera" "La segunda llamada devuelve el mismo pago" "$OUT13A" "$OUT13B"
# PFIN-14 Conflicto de idempotencia: misma clave, importe distinto.
OBL14=$(sql_super "select id from partners.obligaciones where inscripcion_id='$(insc_de "$AL9")' and mensualidad=4;")
OUT=$(sql_as "$S_DG" "select partners.confirmar_pago('PFIN13-001','$OBL14',100000,'institucional',null);")
expect_error "PFIN-14" "financiera" "Misma clave con importe distinto rechazada" "conflicto_idempotencia" "$OUT"
# PFIN-15 Unicidad por obligacion: segundo intento de comision directo falla.
OBL15=$(sql_super "select id from partners.obligaciones where inscripcion_id='$(insc_de "$AL9")' and mensualidad=4;")
OUT=$(sql_super "insert into partners.comisiones (obligacion_id, asociado_id, inscripcion_id, monto, periodo, estado) select '$OBL15', asociado_id, inscripcion_id, 10000, '2026-12', 'generada' from partners.obligaciones where id='$OBL15';")
expect_error "PFIN-15" "financiera" "Segunda comision para la misma obligacion rechazada por unique" "duplicate key" "$OUT"
# PFIN-16 Liquidacion mensual: 2 comisiones por 30000 en revision con 2 partidas.
preinscribir_y_aceptar "$AL10" 'LLLL000101HDFXXX12' 6 'Prospecto Doce' '4531000114' > /dev/null
pagar 'PFIN16-001' "$AL10" 0 40000 > /dev/null
pagar 'PFIN16-002' "$AL10" 1 140000 > /dev/null
COM16=$(sql_super "select string_agg(c.id::text, ',' order by o.mensualidad) from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL10")';")
LIQ16=$(sql_as "$S_DG" "select partners.preparar_liquidacion('$IDA','2026-12',array['$(echo "$COM16" | cut -d, -f1)','$(echo "$COM16" | cut -d, -f2)']::uuid[]);")
EST16=$(sql_super "select estado||'/'||total||'/'||(select count(*) from partners.liquidacion_partidas where liquidacion_id='$LIQ16')||'/'||folio from partners.liquidaciones where id='$LIQ16';")
expect_eq "PFIN-16" "financiera" "Liquidacion en revision, total 30000, 2 partidas, folio LIQ-2026-12-0001" "revision/30000/2/LIQ-2026-12-0001" "$EST16"
# PFIN-17 Anti-doble-compromiso: segunda liquidacion con la misma comision rechazada.
OUT=$(sql_as "$S_DG" "select partners.preparar_liquidacion('$IDA','2026-12',array['$(echo "$COM16" | cut -d, -f1)']::uuid[]);")
expect_error "PFIN-17" "financiera" "Comision ya comprometida por el total no se puede comprometer de nuevo" "comision_sin_saldo" "$OUT"
# PFIN-18 Liquidacion parcial: partida 12000 de 20000, saldo 8000, segunda por 8000.
preinscribir_y_aceptar "$AL11" 'MMMM000101HDFXXX13' 6 'Prospecto Trece' '4531000115' > /dev/null
pagar 'PFIN18-001' "$AL11" 0 40000 > /dev/null
COM18=$(sql_super "select c.id from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL11")' and o.mensualidad=0;")
LIQ18A=$(sql_as "$S_DG" "select partners.preparar_liquidacion('$IDA','2026-12',array['$COM18']::uuid[],array[12000]);")
SAL18=$(sql_super "select partners.saldo_comision_disponible('$COM18');")
LIQ18B=$(sql_as "$S_DG" "select partners.preparar_liquidacion('$IDA','2026-12',array['$COM18']::uuid[],array[8000]);")
TOT18=$(sql_super "select (select total from partners.liquidaciones where id='$LIQ18A')||'/'||(select total from partners.liquidaciones where id='$LIQ18B');")
expect_eq "PFIN-18" "financiera" "Parcial 12000 deja saldo 8000 y segunda liquidacion por 8000 aceptada" "12000/8000" "$TOT18"
# PFIN-19 Autorizacion y pago de liquidacion: sin evidencia rechazado, con evidencia pagada.
OUT1=$(sql_as "$S_DG" "select partners.confirmar_liquidacion('$LIQ16',null);")
expect_error "PFIN-19" "financiera" "Confirmar liquidacion sin evidencia rechazado" "evidencia_obligatoria" "$OUT1"
sql_as "$S_DG" "select partners.autorizar_liquidacion('$LIQ16');" > /dev/null
sql_as "$S_DG" "select partners.confirmar_liquidacion('$LIQ16','storage/evidencias/liq-2026-12-0001.pdf');" > /dev/null
EST19=$(sql_super "select l.estado||'/'||(select string_agg(distinct c.estado, ',') from partners.comisiones c where c.id in (select comision_id from partners.liquidacion_partidas where liquidacion_id='$LIQ16')) from partners.liquidaciones l where l.id='$LIQ16';")
expect_eq "PFIN-19b" "financiera" "Liquidacion pagada y sus comisiones a pagada" "pagada/pagada" "$EST19"
# PFIN-20 Ajuste por devolucion: comision 20000 devuelta queda ajustada con resultante 0.
preinscribir_y_aceptar "$AL12" 'NNNN000101HDFXXX14' 6 'Prospecto Catorce' '4531000116' > /dev/null
pagar 'PFIN20-001' "$AL12" 0 40000 > /dev/null
COM20=$(sql_super "select c.id from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL12")' and o.mensualidad=0;")
AJ20=$(sql_as "$S_DG" "select partners.registrar_ajuste_comision('$COM20','devolucion',-20000,'devolucion total de prueba');")
RES20=$(sql_as "$S_DG" "select partners.autorizar_ajuste_comision('$AJ20','autorizado');")
EST20=$(sql_super "select c.estado||'/'||partners.saldo_comision_disponible(c.id) from partners.comisiones c where c.id='$COM20';")
expect_eq "PFIN-20" "financiera" "Devolucion autorizada: comision ajustada, resultante 0" "ajustada/0" "$EST20"
# PFIN-21 Ajuste mayor que la comision rechazado.
pagar 'PFIN21-001' "$AL12" 1 140000 > /dev/null
COM21=$(sql_super "select c.id from partners.comisiones c join partners.obligaciones o on o.id=c.obligacion_id where o.inscripcion_id='$(insc_de "$AL12")' and o.mensualidad=1;")
OUT=$(sql_as "$S_DG" "select partners.registrar_ajuste_comision('$COM21','devolucion',-30000,'devolucion mayor que la comision');")
expect_error "PFIN-21" "financiera" "Devolucion 30000 sobre comision 10000 rechazada" "ajuste_mayor_que_comision" "$OUT"
# PFIN-22 Concurrencia de folios: 10 pagos en paralelo.
OBLS22=$(sql_super "select string_agg(o.id::text, ' ' order by o.inscripcion_id, o.mensualidad) from (select id, inscripcion_id, mensualidad from partners.obligaciones where estado='pendiente' and tipo='mensualidad' and exigible=140000 order by inscripcion_id, mensualidad limit 10) o;")
NREC_ANTES=$(sql_super "select count(*) from partners.recibos;")
i=0
for OBL in $OBLS22; do
  i=$((i+1))
  sql_as "$S_DG" "select partners.confirmar_pago('PFIN22-$(printf '%02d' $i)','$OBL',140000,'institucional',null);" > "logs/pfin22-$i.log" 2>&1 &
done
wait
NREC_DESPUES=$(sql_super "select count(*) from partners.recibos;")
DUP22=$(sql_super "select count(*) - count(distinct folio) from partners.recibos;")
CONS22=$(sql_super "select (count(*) = max(consecutivo))::text from partners.recibos;")
expect_eq "PFIN-22" "financiera" "10 emisiones en paralelo: 10 recibos nuevos sin duplicados ni huecos" "$((NREC_ANTES + 10))/0/true" "$NREC_DESPUES/$DUP22/$CONS22"
# PFIN-23 Periodo de comision en limite de mes (23:30 ultimo dia y 00:30 primer dia).
PER23=$(sql_super "select partners.periodo_comision('2026-12-01T05:30:00Z')||'/'||partners.periodo_comision('2026-12-01T06:30:00Z');")
expect_eq "PFIN-23" "financiera" "23:30 del 30 nov es periodo 2026-11 y 00:30 del 1 dic es 2026-12" "2026-11/2026-12" "$PER23"
# PFIN-24 Reportes DG y propios sin mezcla.
ING24=$(sql_as "$S_DG" "select (partners.indicadores_direccion() ->> 'ingresos_confirmados');")
ING24B=$(sql_super "select sum(importe) from partners.pagos where estado='confirmado';")
REF_A=$(sql_as "$S_A" "select (partners.indicadores_propios() ->> 'referencias');")
REF_AB=$(sql_super "select count(*) from partners.preinscripciones where asociado_id='$IDA';")
expect_eq "PFIN-24" "financiera" "indicadores_direccion devuelve ingresos iguales a la suma real de pagos confirmados" "$ING24B" "$ING24"
expect_eq "PFIN-24b" "financiera" "indicadores_propios de A devuelve solo sus referencias" "$REF_AB" "$REF_A"

echo "== PSEG seguridad =="
# PSEG-01 Anonimo: sin sesion no ve nada.
OUT=$(sql_as "$S_ANON" "select count(*) from partners.asociados;")
expect_error "PSEG-01" "seguridad" "Anonimo SELECT en partners.asociados denegado" "permission denied" "$OUT"
OUT=$(sql_as "$S_ANON" "select count(*) from partners.comisiones;")
expect_error "PSEG-01b" "seguridad" "Anonimo SELECT en partners.comisiones denegado" "permission denied" "$OUT"
# PSEG-02 Asociado A vs B: referidos.
CNT_B2=$(sql_as "$S_B" "select count(*) from partners.preinscripciones where asociado_id='$IDA';")
CNT_B2B=$(sql_as "$S_B" "select count(*) from partners.mis_referidos() where asociado_id='$IDA';")
expect_eq "PSEG-02" "seguridad" "B no lee referidos de A por SELECT directo ni por mis_referidos" "0|0" "$CNT_B2|$CNT_B2B"
# PSEG-03 Asociado A vs B: comisiones.
CNT_B3=$(sql_as "$S_B" "select count(*) from partners.comisiones where asociado_id='$IDA';")
expect_eq "PSEG-03" "seguridad" "B no lee comisiones de A" "0" "$CNT_B3"
# PSEG-04 Asociado A vs B: liquidaciones.
CNT_B4=$(sql_as "$S_B" "select count(*) from partners.liquidaciones where asociado_id='$IDA';")
expect_eq "PSEG-04" "seguridad" "B no lee liquidaciones de A" "0" "$CNT_B4"
# PSEG-05 Asociado intenta confirmar un pago.
OBL_S5=$(sql_super "select id from partners.obligaciones where inscripcion_id='$(insc_de "$AL6")' and mensualidad=1;")
OUT=$(sql_as "$S_A" "select partners.confirmar_pago('PSEG05-001','$OBL_S5',140000,'institucional',null);")
expect_error "PSEG-05" "seguridad" "Asociado no puede confirmar pagos" "solo_direccion_general" "$OUT"
# PSEG-06 Asociado intenta preparar una liquidacion.
OUT=$(sql_as "$S_A" "select partners.preparar_liquidacion('$IDA','2026-12',array['$COM21']::uuid[]);")
expect_error "PSEG-06" "seguridad" "Asociado no puede preparar liquidaciones" "solo_direccion_general" "$OUT"
# PSEG-07 Asociado pendiente intenta preinscribir.
OUT=$(sql_as "$S_P" "select partners.preinscribir('OOOO000101HDFXXX15','Prospecto Pend2','4531000117','pend2@ejemplo.invalid','Apatzingan','barberia',null,'manual','Apatzingan');")
expect_error "PSEG-07" "seguridad" "Asociado pendiente no preinscribe" "asociado_no_activo" "$OUT"
# PSEG-08 Asociado suspendido: no preinscribe y no lee ni su propia fila.
OUT=$(sql_as "$S_S" "select partners.preinscribir('PPPP000101HDFXXX16','Prospecto Susp','4531000118','susp@ejemplo.invalid','Apatzingan','barberia',null,'manual','Apatzingan');")
CNT_S8=$(sql_as "$S_S" "select count(*) from partners.asociados;")
CNT_S8B=$(sql_as "$S_S" "select count(*) from partners.comisiones;")
expect_error "PSEG-08" "seguridad" "Asociado suspendido no preinscribe" "asociado_no_activo" "$OUT"
expect_eq "PSEG-08b" "seguridad" "Asociado suspendido no lee ni su propia fila ni comisiones" "0|0" "$CNT_S8|$CNT_S8B"
# PSEG-09 Asociado en baja: sin acceso al portal.
CNT_J9=$(sql_as "$S_J" "select count(*) from partners.asociados;")
CNT_J9B=$(sql_as "$S_J" "select count(*) from partners.mis_referidos();")
expect_eq "PSEG-09" "seguridad" "Asociado en baja no lee nada" "0|0" "$CNT_J9|$CNT_J9B"
# PSEG-10 Asociado intenta cambiar su propio estado por UPDATE directo.
OUT=$(sql_as "$S_A" "update partners.asociados set estado='suspendido' where id='$IDA';")
expect_error "PSEG-10" "seguridad" "UPDATE directo de estado propio rechazado por el trigger de proteccion" "cambio_no_permitido_asociado" "$OUT"
EST_A10=$(sql_super "select estado from partners.asociados where id='$IDA';")
expect_eq "PSEG-10b" "seguridad" "El estado de A sigue activo" "activo" "$EST_A10"
# PSEG-11 Alumno lee recibos: los suyos si, los de otro no.
INSC_AL1=$(insc_de "$AL1")
INSC_AL2=$(insc_de "$AL2")
CNT_11A=$(sql_as "$S_AL1" "select count(*) from partners.recibos where inscripcion_id='$INSC_AL1';")
CNT_11B=$(sql_as "$S_AL1" "select count(*) from partners.recibos where inscripcion_id='$INSC_AL2';")
if [ "$CNT_11A" -gt 0 ] && [ "$CNT_11B" = "0" ]; then
  reg "PSEG-11" "seguridad" "PASA" "Alumno lee sus recibos ($CNT_11A) y 0 recibos de otro alumno"
else
  reg "PSEG-11" "seguridad" "FALLO" "Alumno: propios=$CNT_11A (se esperaba mayor que 0), otro=$CNT_11B (se esperaba 0)"
fi
# PSEG-12 Alumno no lee comisiones ni liquidaciones.
CNT_12A=$(sql_as "$S_AL1" "select count(*) from partners.comisiones;")
CNT_12B=$(sql_as "$S_AL1" "select count(*) from partners.liquidaciones;")
expect_eq "PSEG-12" "seguridad" "Alumno ve 0 comisiones y 0 liquidaciones" "0|0" "$CNT_12A|$CNT_12B"
# PSEG-13 Verificacion publica con token inventado: solo valido, folio y emisor.
VER13=$(sql_as "$S_NOIN" "select partners.verificar_recibo_publico('TOKEN-INVENTADO-XYZ');")
if printf '%s' "$VER13" | grep -q "valido\": false" && ! printf '%s' "$VER13" | grep -qi "nombre\|importe\|sede\|telefono"; then
  reg "PSEG-13" "seguridad" "PASA" "Token inventado devuelve valido false sin nombre, sede ni importe. Respuesta: $VER13"
else
  reg "PSEG-13" "seguridad" "FALLO" "Respuesta de verificacion publica: $VER13"
fi
# PSEG-14 El token en claro no aparece en auditoria ni guardado en claro.
CNT_14A=$(sql_super "select count(*) from partners.auditoria where detalle::text like '%$TOKEN_A2%';")
CNT_14B=$(sql_super "select count(*) from partners.credenciales_asociado where token_hash = '$TOKEN_A2';")
expect_eq "PSEG-14" "seguridad" "Token en claro: 0 apariciones en auditoria y 0 guardado como hash" "0|0" "$CNT_14A|$CNT_14B"
# PSEG-15 Intento de SQL por parametro: se trata como texto.
# Se usa la obligacion de inscripcion de ALUM6 (mensualidad 0, intacta:
# PFIN-09 solo intento un sobrepago que se rechazo).
OBL_S15=$(sql_super "select id from partners.obligaciones where inscripcion_id='$(insc_de "$AL6")' and mensualidad=0;")
OUT15=$(sql_as "$S_DG" "select partners.confirmar_pago('x''; DROP TABLE partners.pagos; --','$OBL_S15',40000,'institucional',null);")
TAB15=$(sql_super "select count(*) from partners.pagos where idempotencia_key = 'x''; DROP TABLE partners.pagos; --';")
TAB15B=$(sql_super "select count(*) from information_schema.tables where table_schema='partners' and table_name='pagos';")
expect_eq "PSEG-15" "seguridad" "Clave con comillas y punto y coma se guarda como texto y la tabla pagos sigue existiendo" "1|1" "$TAB15|$TAB15B"
# PSEG-16 Sesion DG inactiva o sin autorizar: confirmar_pago rechazado.
NP_ANTES=$(sql_super "select count(*) from partners.pagos;")
OUT=$(sql_as "$S_NOIN" "select partners.confirmar_pago('PSEG16-001','$OBL_S15',140000,'institucional',null);")
NP_DESPUES=$(sql_super "select count(*) from partners.pagos;")
expect_error "PSEG-16" "seguridad" "Sin sesion no se confirma pago" "solo_direccion_general" "$OUT"
expect_eq "PSEG-16b" "seguridad" "Cero pagos nuevos tras el intento sin sesion" "$NP_ANTES" "$NP_DESPUES"
# PSEG-17 Suplantacion de DG aportando rol: el rol se lee del servidor, nunca del cliente.
OUT=$(sql_as "$S_A" "select partners.registrar_asociado('persona','Falso DG',null,'4531000119','falso@ejemplo.invalid','Calle F 9','Apatzingan','{}'::jsonb);")
expect_error "PSEG-17" "seguridad" "Asociado no puede registrar asociados aunque invoque la RPC de DG" "solo_direccion_general" "$OUT"
# PSEG-18 Evidencia bancaria sin sesion DG: denegado.
CNT_18A=$(sql_as "$S_ANON" "select count(*) from storage.objects;")
CNT_18B=$(sql_as "$S_B" "select count(*) from partners.liquidaciones where asociado_id='$IDA';")
expect_eq "PSEG-18" "seguridad" "Anonimo ve 0 objetos de Storage y B ve 0 liquidaciones de A con su evidencia" "0|0" "$CNT_18A|$CNT_18B"
# PSEG-19 Rotacion AES-GCM y verificacion por hash (harness Node, EF-01 y EF-02).
echo "== PSEG-19 cripto (Node) =="
node pruebas/ef-crypto-test.mjs > logs/pseg19.out 2>&1
cat logs/pseg19.out >> "$LOG"
P19P=$(grep -c "PASA" logs/pseg19.out || true)
P19F=$(grep -c "FALLO" logs/pseg19.out || true)
PASS=$((PASS+P19P)); FAIL=$((FAIL+P19F))
# PSEG-20 Respaldo y restauracion del esquema partners.
echo "== PSEG-20 respaldo y restauracion =="
"$BIN/psql" -h 127.0.0.1 -p 5433 -U postgres -d postgres -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS partners_restaurado;" -c "CREATE DATABASE partners_restaurado;" > /dev/null 2>&1
"$BIN/pg_dump" -h 127.0.0.1 -p 5433 -U postgres -d "$DB" --no-owner -f logs/respaldo-partners.sql 2> logs/pg_dump.log
"$BIN/psql" -h 127.0.0.1 -p 5433 -U postgres -d partners_restaurado -v ON_ERROR_STOP=1 -q -f logs/respaldo-partners.sql > logs/restaurar-partners.log 2>&1
CNT_ORIG=$(sql_super "select (select count(*) from partners.asociados)||'/'||(select count(*) from partners.obligaciones)||'/'||(select count(*) from partners.pagos)||'/'||(select count(*) from partners.comisiones)||'/'||(select count(*) from partners.recibos);")
CNT_REST=$("$BIN/psql" -h 127.0.0.1 -p 5433 -U postgres -d partners_restaurado -X -q -t -A -c "select (select count(*) from partners.asociados)||'/'||(select count(*) from partners.obligaciones)||'/'||(select count(*) from partners.pagos)||'/'||(select count(*) from partners.comisiones)||'/'||(select count(*) from partners.recibos);" 2>&1)
expect_eq "PSEG-20" "seguridad" "Restauracion con conteos identicos (asociados, obligaciones, pagos, comisiones, recibos)" "$CNT_ORIG" "$CNT_REST"
# PAPI-01 Matriz de roles por RPC (sesion valida, ausente e incorrecta).
echo "== PAPI-01 matriz de roles =="
OUT=$(sql_as "$S_NOIN" "select partners.registrar_asociado('persona','Sin Sesion',null,'4531000120','sinsesion@ejemplo.invalid','Calle X 1','Apatzingan','{}'::jsonb);")
expect_error "PAPI-01a" "api" "registrar_asociado sin sesion rechazado" "solo_direccion_general" "$OUT"
OUT=$(sql_as "$S_AL1" "select partners.registrar_asociado('persona','Alumno DG',null,'4531000121','alumnodg@ejemplo.invalid','Calle X 2','Apatzingan','{}'::jsonb);")
expect_error "PAPI-01b" "api" "registrar_asociado con rol alumno rechazado" "solo_direccion_general" "$OUT"
OUT=$(sql_as "$S_NOIN" "select partners.preinscribir('QQQQ000101HDFXXX17','Sin Sesion','4531000122','ss@ejemplo.invalid','Apatzingan','barberia',null,'manual','Apatzingan');")
expect_error "PAPI-01c" "api" "preinscribir sin sesion rechazado" "asociado_no_activo" "$OUT"
CNT_API=$(sql_as "$S_NOIN" "select count(*) from partners.mis_referidos();")
expect_eq "PAPI-01d" "api" "mis_referidos sin sesion devuelve 0 filas" "0" "$CNT_API"
OUT=$(sql_as "$S_DG" "select count(*) from partners.mis_referidos();")
expect_eq "PAPI-01e" "api" "mis_referidos con sesion DG devuelve 0 filas (DG no es asociado)" "0" "$OUT"
# PNAV y PAPI-02: no ejecutables en este entorno (sin navegador ni Edge runtime).
reg "PNAV-01" "navegador" "BLOQUEADO" "Portal de asociado en movil y escritorio no ejecutado: el subagente no opera navegador en vivo; requiere verificacion con navegador real contra el portal desplegado."
reg "PNAV-02" "navegador" "BLOQUEADO" "Panel DG en navegador no ejecutado: mismo motivo que PNAV-01."
reg "PNAV-03" "navegador" "BLOQUEADO" "Verificacion publica de recibo por QR en navegador no ejecutado: mismo motivo que PNAV-01; la verificacion por hash si esta probada en PF-24 y PSEG-13."
reg "PAPI-02" "api" "BLOQUEADO" "Limite de frecuencia del endpoint publico no ejecutado: no hay Edge Functions desplegadas en el entorno aislado; el limite esta especificado en el codigo EF-01 y EF-04 del candidato."

echo "== RESUMEN =="
echo "PASA=$PASS FALLO=$FAIL BLOQUEADO=$BLOQ TOTAL=$((PASS+FAIL+BLOQ))"
echo "RESUMEN PASA=$PASS FALLO=$FAIL BLOQUEADO=$BLOQ TOTAL=$((PASS+FAIL+BLOQ))" >> "$LOG"
