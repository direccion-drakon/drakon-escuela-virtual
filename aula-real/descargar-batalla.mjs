export function crearPdf(jpeg, ancho, alto) {
  const codificar = new TextEncoder();
  const partes = [];
  const offsets = [0];
  let longitud = 0;
  function agregar(datos) {
    const bytes = typeof datos === 'string' ? codificar.encode(datos) : datos;
    partes.push(bytes);
    longitud += bytes.length;
  }
  function objeto(descripcion, flujo) {
    offsets.push(longitud);
    agregar(`${offsets.length - 1} 0 obj\n${descripcion}\n`);
    if (flujo) {
      agregar('stream\n');
      agregar(flujo);
      agregar('\nendstream\n');
    }
    agregar('endobj\n');
  }

  agregar('%PDF-1.4\n');
  objeto('<< /Type /Catalog /Pages 2 0 R >>');
  objeto('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objeto('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 792 612] /Resources << /XObject << /Constancia 4 0 R >> >> /Contents 5 0 R >>');
  objeto(`<< /Type /XObject /Subtype /Image /Width ${ancho} /Height ${alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg);
  const contenido = 'q\n792 0 0 612 0 0 cm\n/Constancia Do\nQ';
  objeto(`<< /Length ${contenido.length} >>`, contenido);
  const inicioXref = longitud;
  agregar('xref\n0 6\n0000000000 65535 f \n');
  for (const offset of offsets.slice(1)) agregar(`${String(offset).padStart(10, '0')} 00000 n \n`);
  agregar(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`);
  return new Blob(partes, { type: 'application/pdf' });
}

export async function generarConstancia({ fondo, qr, nombre, curp, folio, lugar = 0, instructor = '' }) {
  await Promise.all([fondo.decode(), qr.decode()]);
  const lienzo = document.createElement('canvas');
  lienzo.width = 2376;
  lienzo.height = 1836;
  const dibujo = lienzo.getContext('2d');
  dibujo.scale(3, 3);
  dibujo.drawImage(fondo, 0, 0, 792, 612);
  dibujo.fillStyle = '#171615';
  dibujo.textAlign = 'center';
  dibujo.font = 'bold 23px Georgia, serif';
  dibujo.fillText(nombre, 396, lugar ? 325 : 294, 590);
  if (instructor) {
    dibujo.font = 'bold 13px Georgia, serif';
    dibujo.fillText(instructor, 558, 507, 198);
  }
  dibujo.textAlign = 'left';
  dibujo.font = 'bold 11px Arial, sans-serif';
  dibujo.fillText(curp, 324, lugar ? 359 : 334, 160);
  dibujo.font = 'bold 8px Arial, sans-serif';
  dibujo.fillText(folio, 81, 573, 164);
  dibujo.imageSmoothingEnabled = false;
  dibujo.drawImage(qr, 660, 426, 78, 78);

  const jpeg = await new Promise(resolve => lienzo.toBlob(resolve, 'image/jpeg', .98));
  if (!jpeg) throw new Error('No se pudo generar la imagen de la constancia');
  return crearPdf(new Uint8Array(await jpeg.arrayBuffer()), lienzo.width, lienzo.height);
}

export function descargarArchivo(archivo, nombre) {
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(archivo);
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 30000);
}

export async function descargarConstancia(datos) {
  const tipo = datos.lugar ? `Reconocimiento-Lugar-${datos.lugar}` : 'Constancia';
  descargarArchivo(await generarConstancia(datos), `DRAKON-${tipo}-${datos.folio}.pdf`);
}
