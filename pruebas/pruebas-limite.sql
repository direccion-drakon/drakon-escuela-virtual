-- pruebas-limite.sql
-- OT-DT-PARTNERS-04, Frente L. Pruebas del limitador en Postgres.
-- Base partners_aislado, esquema partners. Correr con:
-- psql -h 127.0.0.1 -p 5433 -U postgres -d partners_aislado
--   -v ON_ERROR_STOP=1 -f pruebas-limite.sql
-- Cada caso L-SQL-* levanta excepcion si falla (nada se declara
-- PASA sin ejecutarse) y emite NOTICE PASA si cumple lo esperado.
-- Todas las claves empiezan por prueba- para poder limpiarlas sin
-- tocar ningun dato real. Al final se comprueba que los recibos y
-- sus importes siguen intactos (50 recibos, suma 6020000 centavos).

\echo L-SQL-00 precondiciones: snapshot de recibos y limpieza previa
delete from partners.limite_intentos where clave like 'prueba-%';
do $bloque$
declare
  v_recibos int;
  v_suma bigint;
begin
  select count(*), coalesce(sum(importe), 0) into v_recibos, v_suma
    from partners.recibos;
  if v_recibos <> 50 or v_suma <> 6020000 then
    raise exception 'FALLO L-SQL-00: recibos=% suma=% (esperado 50 y 6020000)', v_recibos, v_suma;
  end if;
  raise notice 'PASA L-SQL-00 precondiciones: 50 recibos, suma 6020000 centavos';
end
$bloque$;

\echo L-SQL-01 token: 10 permitidos, 11 denegado, restantes 9 a 0, reintento 1 a 600
do $bloque$
declare
  v_fila record;
  v_i int;
  v_base timestamptz := now();
begin
  for v_i in 1..10 loop
    select * into v_fila from partners.consumir_limite('prueba-token-A', 600, 10, v_base);
    if not v_fila.permitido then
      raise exception 'FALLO L-SQL-01: intento % denegado antes del umbral', v_i;
    end if;
    if v_fila.restantes <> 10 - v_i then
      raise exception 'FALLO L-SQL-01: intento % restantes=% esperado %', v_i, v_fila.restantes, 10 - v_i;
    end if;
  end loop;
  select * into v_fila from partners.consumir_limite('prueba-token-A', 600, 10, v_base);
  if v_fila.permitido then
    raise exception 'FALLO L-SQL-01: intento 11 permitido, debia denegarse';
  end if;
  if v_fila.restantes <> 0 or v_fila.reintentar_en_seg < 1 or v_fila.reintentar_en_seg > 600 then
    raise exception 'FALLO L-SQL-01: denegado con restantes=% reintentar=%', v_fila.restantes, v_fila.reintentar_en_seg;
  end if;
  raise notice 'PASA L-SQL-01 token: 10 permitidos (restantes 9 a 0), 11 denegado, reintentar_en_seg=%', v_fila.reintentar_en_seg;
end
$bloque$;

\echo L-SQL-02 IP: 20 permitidos, 21 denegado
do $bloque$
declare
  v_fila record;
  v_i int;
  v_base timestamptz := now();
begin
  for v_i in 1..20 loop
    select * into v_fila from partners.consumir_limite('prueba-ip-203-0-113-7', 600, 20, v_base);
    if not v_fila.permitido then
      raise exception 'FALLO L-SQL-02: intento % denegado antes del umbral', v_i;
    end if;
  end loop;
  select * into v_fila from partners.consumir_limite('prueba-ip-203-0-113-7', 600, 20, v_base);
  if v_fila.permitido then
    raise exception 'FALLO L-SQL-02: intento 21 permitido, debia denegarse';
  end if;
  raise notice 'PASA L-SQL-02 IP: 20 permitidos, 21 denegado, reintentar_en_seg=%', v_fila.reintentar_en_seg;
end
$bloque$;

\echo L-SQL-03 aislamiento por asociado: A lleno no afecta a B
do $bloque$
declare
  v_fila record;
  v_i int;
  v_base timestamptz := now();
begin
  for v_i in 1..10 loop
    select * into v_fila from partners.consumir_limite('prueba-token-A', 600, 10, v_base);
  end loop;
  -- La clave A ya estaba llena por L-SQL-01: debe seguir denegada.
  if v_fila.permitido then
    raise exception 'FALLO L-SQL-03: clave A permitio un intento estando llena';
  end if;
  select * into v_fila from partners.consumir_limite('prueba-token-B', 600, 10, v_base);
  if not v_fila.permitido or v_fila.restantes <> 9 then
    raise exception 'FALLO L-SQL-03: clave B permitido=% restantes=% (esperado true y 9)', v_fila.permitido, v_fila.restantes;
  end if;
  raise notice 'PASA L-SQL-03 aislamiento: A denegado, B permitido con restantes 9';
end
$bloque$;

\echo L-SQL-04 recuperacion por viaje en el tiempo: 11 minutos despues, permitido
do $bloque$
declare
  v_fila record;
  v_base timestamptz := now();
begin
  select * into v_fila from partners.consumir_limite('prueba-token-A', 600, 10, v_base + interval '11 minutes');
  if not v_fila.permitido or v_fila.restantes <> 9 then
    raise exception 'FALLO L-SQL-04: tras 11 min permitido=% restantes=% (esperado true y 9)', v_fila.permitido, v_fila.restantes;
  end if;
  raise notice 'PASA L-SQL-04 recuperacion: a los 11 min, permitido con restantes 9';
end
$bloque$;

\echo L-SQL-05 recuperacion real: ventana 5 s, max 3, espera 6 s, permitido
do $bloque$
declare
  v_fila record;
  v_i int;
begin
  for v_i in 1..3 loop
    select * into v_fila from partners.consumir_limite('prueba-ventana-corta', 5, 3, clock_timestamp());
    if not v_fila.permitido then
      raise exception 'FALLO L-SQL-05: intento % denegado antes del umbral', v_i;
    end if;
  end loop;
  select * into v_fila from partners.consumir_limite('prueba-ventana-corta', 5, 3, clock_timestamp());
  if v_fila.permitido then
    raise exception 'FALLO L-SQL-05: intento 4 permitido, debia denegarse';
  end if;
  perform pg_sleep(6);
  select * into v_fila from partners.consumir_limite('prueba-ventana-corta', 5, 3, clock_timestamp());
  if not v_fila.permitido or v_fila.restantes <> 2 then
    raise exception 'FALLO L-SQL-05: tras 6 s permitido=% restantes=% (esperado true y 2)', v_fila.permitido, v_fila.restantes;
  end if;
  raise notice 'PASA L-SQL-05 recuperacion real: 3 permitidos, 4 denegado, tras 6 s permitido con restantes 2';
end
$bloque$;

\echo L-SQL-06 multi-control atomico: denegado no consume ningun control
do $bloque$
declare
  v_fila record;
  v_i int;
  v_base timestamptz := now();
  v_n_token int;
  v_n_ip int;
begin
  -- Preparacion: token 9 de 10, IP 19 de 20.
  for v_i in 1..9 loop
    perform * from partners.consumir_limite('prueba-multi-token', 600, 10, v_base);
  end loop;
  for v_i in 1..19 loop
    perform * from partners.consumir_limite('prueba-multi-ip', 600, 20, v_base);
  end loop;
  -- Llamada multi con ambos al borde: permitida, consume los dos.
  select * into v_fila from partners.consumir_limites(
    '[{"clave":"prueba-multi-token","ventana_seg":600,"max":10},{"clave":"prueba-multi-ip","ventana_seg":600,"max":20}]'::jsonb, v_base);
  if not v_fila.permitido or v_fila.restantes <> 0 then
    raise exception 'FALLO L-SQL-06: multi al borde permitido=% restantes=% (esperado true y 0)', v_fila.permitido, v_fila.restantes;
  end if;
  -- Segunda multi: denegada. Ningun control debe crecer.
  select * into v_fila from partners.consumir_limites(
    '[{"clave":"prueba-multi-token","ventana_seg":600,"max":10},{"clave":"prueba-multi-ip","ventana_seg":600,"max":20}]'::jsonb, v_base);
  if v_fila.permitido then
    raise exception 'FALLO L-SQL-06: segunda multi permitida, debia denegarse';
  end if;
  select count(*) into v_n_token from partners.limite_intentos where clave = 'prueba-multi-token';
  select count(*) into v_n_ip from partners.limite_intentos where clave = 'prueba-multi-ip';
  if v_n_token <> 10 or v_n_ip <> 20 then
    raise exception 'FALLO L-SQL-06: tras denegar, token=% ip=% (esperado 10 y 20)', v_n_token, v_n_ip;
  end if;
  -- Denegacion sin consumo parcial: token lleno, IP virgen.
  for v_i in 1..10 loop
    perform * from partners.consumir_limite('prueba-multi-token2', 600, 10, v_base);
  end loop;
  select * into v_fila from partners.consumir_limites(
    '[{"clave":"prueba-multi-token2","ventana_seg":600,"max":10},{"clave":"prueba-multi-ip2","ventana_seg":600,"max":20}]'::jsonb, v_base);
  if v_fila.permitido then
    raise exception 'FALLO L-SQL-06: multi con token lleno permitida, debia denegarse';
  end if;
  select count(*) into v_n_ip from partners.limite_intentos where clave = 'prueba-multi-ip2';
  if v_n_ip <> 0 then
    raise exception 'FALLO L-SQL-06: el intento denegado consumo % lugares de la IP virgen (esperado 0)', v_n_ip;
  end if;
  raise notice 'PASA L-SQL-06 multi-control atomico: denegado no consume; token 10, IP 20, IP virgen 0';
end
$bloque$;

\echo L-SQL-07 global: 600 permitidos en 1 minuto, 601 denegado
do $bloque$
declare
  v_fila record;
  v_i int;
  v_base timestamptz := now();
begin
  for v_i in 1..600 loop
    select * into v_fila from partners.consumir_limite('prueba-global', 60, 600, v_base);
    if not v_fila.permitido then
      raise exception 'FALLO L-SQL-07: intento % denegado antes del umbral', v_i;
    end if;
  end loop;
  if v_fila.restantes <> 0 then
    raise exception 'FALLO L-SQL-07: intento 600 restantes=% (esperado 0)', v_fila.restantes;
  end if;
  select * into v_fila from partners.consumir_limite('prueba-global', 60, 600, v_base);
  if v_fila.permitido then
    raise exception 'FALLO L-SQL-07: intento 601 permitido, debia denegarse';
  end if;
  raise notice 'PASA L-SQL-07 global: 600 permitidos, 601 denegado, reintentar_en_seg=%', v_fila.reintentar_en_seg;
end
$bloque$;

\echo L-SQL-08 validacion: clave vacia, max 0 y lista vacia se rechazan
do $bloque$
declare
  v_fila record;
begin
  begin
    select * into v_fila from partners.consumir_limite('', 600, 10, now());
    raise exception 'FALLO L-SQL-08: clave vacia aceptada';
  exception when others then
    if sqlerrm not like '%clave%' then
      raise exception 'FALLO L-SQL-08: clave vacia dio otro error: %', sqlerrm;
    end if;
  end;
  begin
    select * into v_fila from partners.consumir_limite('prueba-x', 600, 0, now());
    raise exception 'FALLO L-SQL-08: max 0 aceptado';
  exception when others then
    if sqlerrm not like '%max%' then
      raise exception 'FALLO L-SQL-08: max 0 dio otro error: %', sqlerrm;
    end if;
  end;
  begin
    select * into v_fila from partners.consumir_limites('[]'::jsonb, now());
    raise exception 'FALLO L-SQL-08: lista vacia aceptada';
  exception when others then
    if sqlerrm not like '%controles%' then
      raise exception 'FALLO L-SQL-08: lista vacia dio otro error: %', sqlerrm;
    end if;
  end;
  raise notice 'PASA L-SQL-08 validacion: clave vacia, max 0 y lista vacia rechazados';
end
$bloque$;

\echo L-SQL-09 el token en claro nunca queda guardado: solo su hash
-- El hash se calcula dentro de SQL con pgcrypto, igual que lo
-- calcularia la Edge Function con SHA-256 antes de llamar a la RPC.
do $bloque$
declare
  v_fila record;
  v_clave_hash text := 'prueba-token-' || encode(digest('TOKEN-SECRETO-PRUEBA-7F3A9', 'sha256'), 'hex');
  v_n_claro int;
  v_n_hash int;
begin
  select * into v_fila from partners.consumir_limite(v_clave_hash, 600, 10, now());
  if not v_fila.permitido then
    raise exception 'FALLO L-SQL-09: intento con clave hash denegado';
  end if;
  select count(*) into v_n_claro from partners.limite_intentos
    where clave like '%TOKEN-SECRETO%';
  select count(*) into v_n_hash from partners.limite_intentos
    where clave = v_clave_hash;
  if v_n_claro <> 0 or v_n_hash <> 1 then
    raise exception 'FALLO L-SQL-09: filas con token en claro=% filas con hash=% (esperado 0 y 1)', v_n_claro, v_n_hash;
  end if;
  raise notice 'PASA L-SQL-09 sin token en claro: 0 filas con el texto del token, 1 fila con su hash';
end
$bloque$;

\echo L-SQL-10 postcondiciones: recibos intactos y limpieza de pruebas
do $bloque$
declare
  v_recibos int;
  v_suma bigint;
  v_restantes int;
begin
  select count(*), coalesce(sum(importe), 0) into v_recibos, v_suma
    from partners.recibos;
  if v_recibos <> 50 or v_suma <> 6020000 then
    raise exception 'FALLO L-SQL-10: recibos=% suma=% (esperado 50 y 6020000)', v_recibos, v_suma;
  end if;
  delete from partners.limite_intentos where clave like 'prueba-%';
  select count(*) into v_restantes from partners.limite_intentos where clave like 'prueba-%';
  if v_restantes <> 0 then
    raise exception 'FALLO L-SQL-10: quedaron % filas de prueba', v_restantes;
  end if;
  raise notice 'PASA L-SQL-10 postcondiciones: 50 recibos, suma 6020000 centavos, 0 filas de prueba';
end
$bloque$;
