-- ============================================================================
-- OT-DT-PARTNERS-03, Frente B — 04-calendario.sql
-- Siembra del calendario de dias habiles para diciembre 2026 y enero
-- 2027 (meses que usan las pruebas). Lun-Vie habil; Sab-Dom no habil.
-- Es una SIEMBRA DE PRUEBA, no el calendario oficial: el calendario
-- oficial lo define y siembra DG (D-01) antes del piloto.
-- Diciembre 2026: 1 mar, 2 mie, 3 jue, 4 vie, 7 lun, 8 mar, 9 mie,
-- 10 jue, 11 vie, 14 lun, 15 mar, 16 mie, 17 jue, 18 vie, 21 lun,
-- 22 mar, 23 mie, 24 jue, 25 vie, 28 lun, 29 mar, 30 mie, 31 jue.
-- Los primeros 5 dias habiles de diciembre 2026 son 1, 2, 3, 4 y 7:
-- las pruebas de liquidacion del periodo 2026-11 corren el 3-4 dic
-- 2026, dentro de ventana.
-- Enero 2027: 1 vie, 4 lun, 5 mar, 6 mie, 7 jue, 8 vie, 11 lun,
-- 12 mar, 13 mie, 14 jue, 15 vie, 18 lun, 19 mar, 20 mie, 21 jue,
-- 22 vie, 25 lun, 26 mar, 27 mie, 28 jue, 29 vie.
-- ============================================================================
insert into partners.calendario_dias_habiles (fecha, es_habil, descripcion)
select d, extract(isodow from d) between 1 and 5, 'siembra de pruebas Frente B'
  from generate_series(date '2026-12-01', date '2026-12-31', interval '1 day') as d
on conflict (fecha) do nothing;
insert into partners.calendario_dias_habiles (fecha, es_habil, descripcion)
select d, extract(isodow from d) between 1 and 5, 'siembra de pruebas Frente B'
  from generate_series(date '2027-01-01', date '2027-01-31', interval '1 day') as d
on conflict (fecha) do nothing;
-- Noviembre 2026 (para periodos y ventanas de pruebas con periodo 2026-11
-- no se necesita; se siembra igual por completitud del mes en curso).
insert into partners.calendario_dias_habiles (fecha, es_habil, descripcion)
select d, extract(isodow from d) between 1 and 5, 'siembra de pruebas Frente B'
  from generate_series(date '2026-11-01', date '2026-11-30', interval '1 day') as d
on conflict (fecha) do nothing;
do $$
declare
  n integer;
begin
  select count(*) into n from partners.calendario_dias_habiles;
  raise notice 'Calendario OK: % dias sembrados (nov 2026 a ene 2027).', n;
end $$;
