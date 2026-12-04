// AS-01: cálculo puro en centavos; no autoriza ni registra pagos.
// CORRECCIÓN H4 (INC-04, INC-21): la duración del curso es 6, 7 u 8 meses
// según evaluación. calcularComision acepta duracionMeses opcional
// (6, 7 u 8); cuando se aporta, la mensualidad debe estar entre 1 y
// esa duración. Sin duracionMeses se conserva el rango histórico 1..8.
// La autoridad es la RPC confirmar_pago en el servidor, no este módulo:
// aquí solo vive la lógica de referencia y sus pruebas.
export function calcularComision({tipo, mensualidad, exigible, confirmado, becaTotal=false, duracionMeses=null}) {
  if (!['inscripcion','mensualidad'].includes(tipo)) throw new Error('Tipo inválido');
  if (duracionMeses !== null && (!Number.isInteger(duracionMeses) || ![6,7,8].includes(duracionMeses))) throw new Error('Duración inválida: solo 6, 7 u 8 meses');
  const maxMensualidad = duracionMeses ?? 8;
  if (tipo==='mensualidad' && (!Number.isInteger(mensualidad)||mensualidad<1||mensualidad>maxMensualidad)) throw new Error('Mensualidad inválida');
  for (const n of [exigible,confirmado]) if (!Number.isSafeInteger(n)||n<0) throw new Error('Importe inválido');
  if (becaTotal || exigible===0 || confirmado<exigible) return 0;
  return tipo==='inscripcion'?20000:10000;
}
