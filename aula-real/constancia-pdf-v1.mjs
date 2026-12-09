import qrcode from './vendor/qrcode-generator-2.0.4.mjs';

const encoder = new TextEncoder();

function makePdf(jpeg, width, height) {
  const pageWidth = 792;
  const pageHeight = (pageWidth * height / width).toFixed(2);
  const stream = 'q 792 0 0 ' + pageHeight + ' 0 0 cm /Cert Do Q\n';
  const parts = [];
  const offsets = [0];
  let length = 0;
  function append(value) {
    const bytes = typeof value === 'string' ? encoder.encode(value) : value;
    parts.push(bytes);
    length += bytes.length;
  }
  function object(id, body, bytes) {
    offsets[id] = length;
    append(id + ' 0 obj\n' + body);
    if (bytes) append(bytes);
    append(bytes ? '\nendstream\nendobj\n' : '\nendobj\n');
  }
  append('%PDF-1.4\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 ' + pageHeight + '] /Resources << /XObject << /Cert 4 0 R >> >> /Contents 5 0 R >>');
  object(4, '<< /Type /XObject /Subtype /Image /Width ' + width + ' /Height ' + height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n', jpeg);
  object(5, '<< /Length ' + stream.length + ' >>\nstream\n', encoder.encode(stream));
  const xref = length;
  append('xref\n0 6\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) append(String(offset).padStart(10, '0') + ' 00000 n \n');
  append('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(parts, {type: 'application/pdf'});
}

export async function constanciaPdf(cert) {
  const plantilla = new Image();
  plantilla.src = new URL('./formato-constancia-v1.jpg', import.meta.url);
  await plantilla.decode();
  const canvas = document.createElement('canvas');
  canvas.width = plantilla.width;
  canvas.height = plantilla.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(plantilla, 0, 0);
  ctx.scale(canvas.width / 380, canvas.height / 267);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  function campo(x, y, ancho, alto, value, size, max = ancho - 4) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(x, y, ancho, alto);
    ctx.fillStyle = '#121212';
    ctx.font = 'bold ' + size + 'px Georgia, serif';
    ctx.fillText(value, x + ancho / 2, y + alto / 2, max);
  }
  const fecha = new Intl.DateTimeFormat('es-MX', {dateStyle:'long',timeZone:'America/Mexico_City'}).format(new Date(cert.emitido_en));
  campo(153, 14, 74, 21, 'DRAKON', 11);
  campo(34, 111, 312, 23, cert.nombre.toUpperCase(), 20);
  campo(84, 171, 212, 11, 'Periodo: ' + cert.periodo, 8);
  campo(76, 182, 228, 13, 'Fecha de expedición: ' + fecha, 8);
  campo(48, 204, 106, 12, cert.instructor, 8);
  campo(191, 204, 102, 12, 'Autorización registrada en el aula', 7);
  campo(21, 233, 95, 10, 'Folio: ' + cert.folio, 6);
  campo(115, 233, 244, 10, 'Constancia institucional de formación. No sustituye el certificado EC1136.', 6);
  campo(94, 245, 194, 10, cert.prueba ? 'PRUEBA DE EMISIÓN - SIN VALIDEZ' : 'VERIFICA LA CONSTANCIA CON EL QR', 8);

  const url = new URL('/verificar-constancia.html', location.origin);
  url.searchParams.set('codigo', cert.id);
  const qr = qrcode(0, 'M');
  qr.addData(url.href);
  qr.make();
  const dimension = qr.getModuleCount();
  const size = 45;
  const step = size / (dimension + 8);
  ctx.fillStyle = '#fff';
  ctx.fillRect(316, 190, size + 2, size + 2);
  ctx.fillStyle = '#000';
  for (let row = 0; row < dimension; row++) {
    for (let col = 0; col < dimension; col++) {
      if (qr.isDark(row, col)) ctx.fillRect(317 + (col + 4) * step, 191 + (row + 4) * step, step + 0.08, step + 0.08);
    }
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.96));
  if (!blob) throw new Error('No se pudo generar el PDF.');
  return makePdf(new Uint8Array(await blob.arrayBuffer()), canvas.width, canvas.height);
}

export async function descargarConstanciaPdf(cert) {
  const blob = await constanciaPdf(cert);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Constancia-' + cert.folio + '.pdf';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
