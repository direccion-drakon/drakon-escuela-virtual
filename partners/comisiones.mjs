// AS-01: cálculo puro en centavos; no autoriza ni registra pagos.
export function calcularComision({tipo, mensualidad, exigible, confirmado, becaTotal=false}) {
  if (!['inscripcion','mensualidad'].includes(tipo)) throw new Error('Tipo inválido');
  if (tipo==='mensualidad' && (!Number.isInteger(mensualidad)||mensualidad<1||mensualidad>8)) throw new Error('Mensualidad inválida');
  for (const n of [exigible,confirmado]) if (!Number.isSafeInteger(n)||n<0) throw new Error('Importe inválido');
  if (becaTotal || exigible===0 || confirmado<exigible) return 0;
  return tipo==='inscripcion'?0:mensualidad===1?30000:10000;
}
