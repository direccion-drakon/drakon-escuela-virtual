-- 05-limite-frecuencia.sql
-- OT-DT-PARTNERS-04, Frente L, mecanismo de limitacion de frecuencia (PAPI-02).
-- Candidato PARTNERS-03, base partners_aislado, esquema partners.
-- Fecha de redaccion: 2026-12-04 CST. Autor: agente Frente L.
--
-- IDEA CENTRAL
-- El limitador viejo (limite.ts v1) vivia solo en la memoria de cada
-- aislado de Deno: cada aislado contaba por su cuenta, se reiniciaba
-- con cada despliegue y guardaba el token en claro como clave. Este
-- archivo mueve el conteo a Postgres, donde es compartido por todas
-- las Edge Functions, atomico y persistente entre despliegues. La
-- Edge Function solo pide permiso con claves ya anonimizadas; nunca
-- llega el token en claro a esta tabla.
--
-- TABLA
-- partners.limite_intentos guarda un renglon por intento permitido:
-- clave (que se limita) y momento (cuando se permitio). No guarda
-- tokens, no guarda IP en claro fuera de la clave, no guarda datos
-- de asociados ni de recibos. Las filas viejas se borran en cada
-- llamada, asi que la tabla no crece sin cota.
--
-- FUNCIONES
-- partners.consumir_limites(p_controles, p_ahora): recibe una lista
-- de controles, cada uno con clave, ventana_seg y max. Revisa todos
-- los controles y solo si TODOS permiten, registra el intento en
-- todos ellos. Si alguno niega, no registra nada: un intento
-- rechazado no consume presupuesto de ningun control y no alarga el
-- bloqueo. Devuelve permitido, restantes, limite, reintentar_en_seg
-- y reinicio_en. La ventana es deslizante: cuenta los intentos de
-- los ultimos ventana_seg segundos. El bloqueo se calcula desde el
-- intento mas antiguo vigente, asi que reintentar_en_seg es el
-- tiempo real que falta para recuperar el primer lugar.
-- partners.consumir_limite(p_clave, p_ventana_seg, p_max, p_ahora):
-- atajo de un solo control, para pruebas y usos simples.
--
-- CONCURRENCIA
-- Cada clave se protege con pg_advisory_xact_lock sobre el hash de
-- la clave, tomado en orden alfabetico de clave para no crear
-- interbloqueos. Dos rafagas simultaneas sobre la misma clave se
-- atienden en serie y el conteo final es exacto: nunca se permiten
-- mas intentos que max.
--
-- SEGURIDAD DE ACCESO
-- Las funciones son SECURITY DEFINER y su ejecucion se revoca a
-- public. Solo service_role (ademas del dueno postgres) puede
-- ejecutarlas, y solo a traves de las Edge Functions, que ya usan
-- service_role. anon y authenticated no pueden llamarlas ni leer la
-- tabla. En el entorno aislado no existe el rol service_role, asi
-- que la concesion se hace solo si el rol existe; las pruebas
-- aisladas corren como postgres, dueno de las funciones.
-- El parametro p_ahora existe solo para las pruebas (viaje en el
-- tiempo). En produccion las Edge Functions nunca lo envian y la
-- funcion usa now(). Como anon y authenticated no pueden ejecutar
-- la funcion, ningun cliente puede falsificar la hora.
--
-- REVERSIBILIDAD
-- DROP FUNCTION partners.consumir_limite(text, integer, integer,
-- timestamptz); DROP FUNCTION partners.consumir_limites(jsonb,
-- timestamptz); DROP TABLE partners.limite_intentos; No toca
-- ninguna otra tabla. No hay datos financieros en este archivo.

create table if not exists partners.limite_intentos (
  id bigint generated always as identity primary key,
  clave text not null,
  momento timestamptz not null
);
-- El id es la clave primaria, no (clave, momento): dos intentos en
-- el mismo instante comparten momento y deben contar como dos filas.
-- La primera version de este archivo usaba (clave, momento) como
-- primaria y la prueba L-SQL-01 lo delato: el segundo intento con la
-- misma hora chocaba y no se contaba. Corregido antes de entregar.

comment on table partners.limite_intentos is
  'Intentos permitidos por el limitador de frecuencia (PAPI-02). Una fila por intento permitido. La clave ya viene anonimizada desde la Edge Function (hash SHA-256 del token, nunca el token en claro). Las filas fuera de ventana se borran en cada llamada.';

create index if not exists limite_intentos_clave_momento_idx
  on partners.limite_intentos (clave, momento);

create or replace function partners.consumir_limites(
  p_controles jsonb,
  p_ahora timestamptz default now()
)
returns table (
  permitido boolean,
  restantes int,
  limite int,
  reintentar_en_seg int,
  reinicio_en timestamptz
)
language plpgsql
security definer
as $cuerpo$
declare
  v_elemento jsonb;
  v_clave text;
  v_ventana int;
  v_max int;
  v_corte timestamptz;
  v_n int;
  v_antiguo timestamptz;
  v_reinicio timestamptz;
  v_min_restantes int := null;
  v_limite_min int := null;
  v_reinicio_min timestamptz := null;
  v_negado boolean := false;
  v_limite_negado int := null;
  v_reintentar_negado int := 0;
  v_reinicio_negado timestamptz := null;
begin
  if p_controles is null or jsonb_typeof(p_controles) <> 'array'
     or jsonb_array_length(p_controles) = 0
     or jsonb_array_length(p_controles) > 10 then
    raise exception 'se exige una lista de 1 a 10 controles';
  end if;
  if p_ahora is null then
    raise exception 'la hora de referencia no puede ser nula';
  end if;

  -- Paso 0: validar cada control antes de tocar nada.
  for v_elemento in select * from jsonb_array_elements(p_controles) loop
    v_clave := nullif(btrim(v_elemento ->> 'clave'), '');
    v_ventana := (v_elemento ->> 'ventana_seg')::int;
    v_max := (v_elemento ->> 'max')::int;
    if v_clave is null then
      raise exception 'cada control exige una clave no vacia';
    end if;
    if v_ventana is null or v_ventana < 1 or v_ventana > 86400 then
      raise exception 'ventana_seg debe estar entre 1 y 86400';
    end if;
    if v_max is null or v_max < 1 or v_max > 100000 then
      raise exception 'max debe estar entre 1 y 100000';
    end if;
  end loop;

  -- Paso 1: tomar los cerrojos por clave en orden alfabetico.
  -- Asi dos llamadas concurrentes nunca se interbloquean.
  for v_clave in
    select distinct (e ->> 'clave')
    from jsonb_array_elements(p_controles) e
    order by 1
  loop
    perform pg_advisory_xact_lock(hashtext(v_clave));
  end loop;

  -- Paso 2: revisar todos los controles sin registrar nada aun.
  for v_elemento in select * from jsonb_array_elements(p_controles) loop
    v_clave := v_elemento ->> 'clave';
    v_ventana := (v_elemento ->> 'ventana_seg')::int;
    v_max := (v_elemento ->> 'max')::int;
    v_corte := p_ahora - make_interval(secs => v_ventana);
    delete from partners.limite_intentos
      where clave = v_clave and momento <= v_corte;
    select count(*), min(momento) into v_n, v_antiguo
      from partners.limite_intentos where clave = v_clave;
    v_reinicio := coalesce(v_antiguo, p_ahora)
      + make_interval(secs => v_ventana);
    if v_n >= v_max then
      v_negado := true;
      v_limite_negado := v_max;
      -- Si niegan varios controles, se informa la espera mas larga.
      v_reintentar_negado := greatest(
        v_reintentar_negado,
        greatest(1, ceil(extract(epoch from (v_reinicio - p_ahora)))::int)
      );
      if v_reinicio_negado is null or v_reinicio > v_reinicio_negado then
        v_reinicio_negado := v_reinicio;
      end if;
    else
      -- Control mas restrictivo: el de menos lugares restantes.
      if v_min_restantes is null or (v_max - v_n - 1) < v_min_restantes then
        v_min_restantes := v_max - v_n - 1;
        v_limite_min := v_max;
        v_reinicio_min := v_reinicio;
      end if;
    end if;
  end loop;

  -- Paso 3a: algun control nego. No se registra nada.
  if v_negado then
    return query select false, 0, v_limite_negado,
      v_reintentar_negado, v_reinicio_negado;
    return;
  end if;

  -- Paso 3b: todos permiten. Se registra el intento en cada control.
  for v_elemento in select * from jsonb_array_elements(p_controles) loop
    v_clave := v_elemento ->> 'clave';
    insert into partners.limite_intentos (clave, momento)
      values (v_clave, p_ahora);
  end loop;

  return query select true, v_min_restantes, v_limite_min,
    0, v_reinicio_min;
end;
$cuerpo$;

comment on function partners.consumir_limites(jsonb, timestamptz) is
  'Limitador de frecuencia compartido (PAPI-02). Consume un intento en todos los controles dados o en ninguno. Ventana deslizante. Solo service_role.';

create or replace function partners.consumir_limite(
  p_clave text,
  p_ventana_seg int,
  p_max int,
  p_ahora timestamptz default now()
)
returns table (
  permitido boolean,
  restantes int,
  limite int,
  reintentar_en_seg int,
  reinicio_en timestamptz
)
language sql
security definer
as $cuerpo$
  select * from partners.consumir_limites(
    jsonb_build_array(
      jsonb_build_object(
        'clave', p_clave,
        'ventana_seg', p_ventana_seg,
        'max', p_max
      )
    ),
    p_ahora
  );
$cuerpo$;

comment on function partners.consumir_limite(text, integer, integer, timestamptz) is
  'Atajo de un solo control sobre partners.consumir_limites (PAPI-02). Solo service_role.';

-- Acceso: nadie mas que el dueno y service_role.
revoke all on table partners.limite_intentos from public;
revoke all on function partners.consumir_limites(jsonb, timestamptz) from public;
revoke all on function partners.consumir_limite(text, integer, integer, timestamptz) from public;
do $concesion$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function partners.consumir_limites(jsonb, timestamptz) to service_role;
    grant execute on function partners.consumir_limite(text, integer, integer, timestamptz) to service_role;
  end if;
end
$concesion$;
