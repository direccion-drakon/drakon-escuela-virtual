#!/bin/bash
# prueba-concurrencia.sh
# OT-DT-PARTNERS-04, Frente L, caso L-SQL-11.
# 15 llamadas en paralelo a consumir_limite sobre la misma clave
# (max 10 por 600 s). Esperado: exactamente 10 permitido=t y 5
# permitido=f. Comprueba que el cerrojo por clave hace el conteo
# exacto bajo rafaga concurrente. Limpia su clave al terminar.
PGBIN="$HOME/workspace/ev-react-07/item-2/pg17/pgsql/bin"
CLAVE="prueba-conc-token"
$PGBIN/psql -h 127.0.0.1 -p 5433 -U postgres -d partners_aislado -q -t -A -c "delete from partners.limite_intentos where clave='$CLAVE';"
SALIDA="$HOME/workspace/ot-dt-partners-04/frente-limite/pruebas/resultados-concurrencia.log"
: > "$SALIDA"
for i in $(seq 1 15); do
  $PGBIN/psql -h 127.0.0.1 -p 5433 -U postgres -d partners_aislado -q -t -A -c "select permitido from partners.consumir_limite('$CLAVE', 600, 10, now());" >> "$SALIDA" &
done
wait
PERMITIDOS=$(grep -c '^t$' "$SALIDA")
DENEGADOS=$(grep -c '^f$' "$SALIDA")
FILAS=$($PGBIN/psql -h 127.0.0.1 -p 5433 -U postgres -d partners_aislado -q -t -A -c "select count(*) from partners.limite_intentos where clave='$CLAVE';")
$PGBIN/psql -h 127.0.0.1 -p 5433 -U postgres -d partners_aislado -q -c "delete from partners.limite_intentos where clave='$CLAVE';"
echo "L-SQL-11 concurrencia: 15 llamadas en paralelo, permitidos=$PERMITIDOS denegados=$DENEGADOS filas=$FILAS (esperado 10, 5, 10)"
if [ "$PERMITIDOS" = "10" ] && [ "$DENEGADOS" = "5" ] && [ "$FILAS" = "10" ]; then
  echo "PASA L-SQL-11 concurrencia: exactamente 10 permitidos de 15 en paralelo"
  exit 0
else
  echo "FALLO L-SQL-11 concurrencia: permitidos=$PERMITIDOS denegados=$DENEGADOS filas=$FILAS"
  exit 1
fi
