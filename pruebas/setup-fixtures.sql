-- ============================================================================
-- OT-DT-PARTNERS-03, Frente B — setup-fixtures.sql
-- Fixtures FICTICIOS para las pruebas del entorno aislado. Corre como
-- superusuario postgres (siembra directa, no por RPC) y se ejecuta
-- DESPUES de las migraciones 00-04 sobre una base limpia.
-- Usuarios fijos (UUID deterministas para referenciarlos en las pruebas):
--   DG        10000000-0000-4000-8000-000000000001 (perfil administrador, autorizado)
--   ASOC_A    10000000-0000-4000-8000-0000000000a1 (asociado activo A)
--   ASOC_B    10000000-0000-4000-8000-0000000000a2 (asociado activo B)
--   PEND_U    10000000-0000-4000-8000-0000000000c1 (asociado pendiente)
--   SUSP_U    10000000-0000-4000-8000-0000000000c2 (asociado suspendido)
--   BAJA_U    10000000-0000-4000-8000-0000000000c3 (asociado baja voluntaria)
--   ALUMnn    10000000-0000-4000-8000-0000000000b1..b9, 0000000000d1..d3
--             (alumnos con perfil alumno autorizado e inscripcion pre-registro)
-- Los asociados A y B se crean por RPC de DG y se activan con contrato
-- (asi se prueba el flujo real); PEND, SUSP y BAJA se crean por RPC y se
-- llevan a su estado final tambien por RPC, salvo SUSP/BAJA que parten
-- de activo con contrato.
-- Correos y telefonos ficticios, dominio ejemplo.invalid.
-- ============================================================================
set time zone 'America/Mexico_City';

-- Usuarios auth + perfiles DG y alumnos.
insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000001', 'dg@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000a1', 'asociado-a@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000a2', 'asociado-b@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000c1', 'pendiente@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000c2', 'suspendido@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000c3', 'baja@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000b1', 'alumno01@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000b2', 'alumno02@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000b3', 'alumno03@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000b4', 'alumno04@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000b5', 'alumno05@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000b6', 'alumno06@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000b7', 'alumno07@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000b8', 'alumno08@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000b9', 'alumno09@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000d1', 'alumno10@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000d2', 'alumno11@ejemplo.invalid'),
  ('10000000-0000-4000-8000-0000000000d3', 'alumno12@ejemplo.invalid')
on conflict (id) do nothing;

insert into public.perfiles (id, nombre_completo, correo, telefono, rol, autorizado, estado) values
  ('10000000-0000-4000-8000-000000000001', 'Direccion General', 'dg@ejemplo.invalid', '4531025006', 'administrador', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000b1', 'Alumno Uno', 'alumno01@ejemplo.invalid', '4531000001', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000b2', 'Alumno Dos', 'alumno02@ejemplo.invalid', '4531000002', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000b3', 'Alumno Tres', 'alumno03@ejemplo.invalid', '4531000003', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000b4', 'Alumno Cuatro', 'alumno04@ejemplo.invalid', '4531000004', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000b5', 'Alumno Cinco', 'alumno05@ejemplo.invalid', '4531000005', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000b6', 'Alumno Seis', 'alumno06@ejemplo.invalid', '4531000006', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000b7', 'Alumno Siete', 'alumno07@ejemplo.invalid', '4531000007', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000b8', 'Alumno Ocho', 'alumno08@ejemplo.invalid', '4531000008', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000b9', 'Alumno Nueve', 'alumno09@ejemplo.invalid', '4531000009', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000d1', 'Alumno Diez', 'alumno10@ejemplo.invalid', '4531000010', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000d2', 'Alumno Once', 'alumno11@ejemplo.invalid', '4531000011', 'alumno', true, 'autorizado'),
  ('10000000-0000-4000-8000-0000000000d3', 'Alumno Doce', 'alumno12@ejemplo.invalid', '4531000012', 'alumno', true, 'autorizado')
on conflict (id) do nothing;

-- Personas e inscripciones pre-registro (una por alumno).
insert into public.personas (id, nombre_completo)
select gen_random_uuid(), nombre_completo from public.perfiles where rol = 'alumno';
-- Inscripcion por alumno: persona asociada por nombre (1 a 1 en fixtures).
insert into public.inscripciones (perfil_id, nombre_completo, correo, telefono, estado, persona_id)
select p.id, p.nombre_completo, p.correo, p.telefono, 'pre-registro', pe.id
  from public.perfiles p join public.personas pe on pe.nombre_completo = p.nombre_completo
 where p.rol = 'alumno'
on conflict do nothing;

-- Periodos de liquidacion abiertos para las pruebas.
insert into partners.periodos_liquidacion (periodo, estado, fecha_corte, fecha_limite_liquidacion) values
  ('2026-11', 'abierto', date '2026-11-30', date '2026-12-07'),
  ('2026-12', 'abierto', date '2026-12-31', date '2027-01-07'),
  ('2027-01', 'abierto', date '2027-01-31', date '2027-02-08')
on conflict (periodo) do nothing;

do $$
declare
  n integer;
begin
  select count(*) into n from public.inscripciones;
  raise notice 'Fixtures base OK: % inscripciones pre-registro, % periodos.', n, (select count(*) from partners.periodos_liquidacion);
end $$;
