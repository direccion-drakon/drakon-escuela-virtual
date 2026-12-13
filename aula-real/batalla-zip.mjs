const codificador = new TextEncoder();
const decodificador = new TextDecoder();
const LIMITE_XML = 4_000_000;

function crc32(datos) {
  let crc = -1;
  for (const byte of datos) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

export function abrirZip(buffer) {
  const datos = new Uint8Array(buffer);
  const vista = new DataView(buffer);
  const u16 = p => vista.getUint16(p, true);
  const u32 = p => vista.getUint32(p, true);
  let fin = datos.length - 22;
  while (fin >= Math.max(0, datos.length - 65557) &&
      (u32(fin) !== 0x06054b50 || fin + 22 + u16(fin + 20) !== datos.length)) fin--;
  if (fin < Math.max(0, datos.length - 65557) || u16(fin + 4) || u16(fin + 6)) {
    throw new Error('El Excel no es un archivo .xlsx legible.');
  }
  const entradas = new Map();
  for (let n = 0, p = u32(fin + 16); n < u16(fin + 10); n++) {
    if (p + 46 > fin || u32(p) !== 0x02014b50) throw new Error('El archivo .xlsx está dañado.');
    const longitud = u16(p + 28);
    const nombre = decodificador.decode(datos.subarray(p + 46, p + 46 + longitud));
    entradas.set(nombre, {flags: u16(p + 8), metodo: u16(p + 10), crc: u32(p + 16), comprimido: u32(p + 20), tamano: u32(p + 24), local: u32(p + 42)});
    p += 46 + longitud + u16(p + 30) + u16(p + 32);
  }

  return async nombre => {
    const archivo = entradas.get(nombre);
    if (!archivo) return null;
    const {flags, metodo, crc, comprimido, tamano, local} = archivo;
    if (flags & 1 || ![0, 8].includes(metodo) || tamano > LIMITE_XML || local + 30 > fin || u32(local) !== 0x04034b50) {
      throw new Error('La hoja está protegida, dañada o supera el tamaño admitido.');
    }
    const inicio = local + 30 + u16(local + 26) + u16(local + 28);
    if (inicio + comprimido > fin) throw new Error('El archivo .xlsx está dañado.');
    const contenido = datos.subarray(inicio, inicio + comprimido);
    let salida = contenido;
    if (metodo === 8) {
      const lector = new Blob([contenido]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      salida = new Uint8Array(tamano);
      let posicion = 0;
      try {
        while (true) {
          const { value, done } = await lector.read();
          if (done) break;
          if (posicion + value.length > tamano) throw new Error('El archivo .xlsx está dañado.');
          salida.set(value, posicion);
          posicion += value.length;
        }
      } finally {
        await lector.cancel();
      }
      if (posicion !== tamano) throw new Error('El archivo .xlsx está dañado.');
    }
    if (salida.length !== tamano || crc32(salida) !== crc) throw new Error('El archivo .xlsx está dañado.');
    return salida;
  };
}

export async function crearZip(archivos) {
  const bloques = [], directorio = [];
  let posicion = 0, longitudDirectorio = 0;
  for (const {nombre, pdf} of archivos) {
    const etiqueta = codificador.encode(nombre);
    const datos = new Uint8Array(await pdf.arrayBuffer());
    const crc = crc32(datos);
    const local = new Uint8Array(30 + etiqueta.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(12, 33, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, datos.length, true);
    l.setUint32(22, datos.length, true);
    l.setUint16(26, etiqueta.length, true);
    local.set(etiqueta, 30);

    const central = new Uint8Array(46 + etiqueta.length);
    const c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    central.set(local.subarray(6, 28), 8);
    c.setUint32(42, posicion, true);
    central.set(etiqueta, 46);
    bloques.push(local, datos);
    directorio.push(central);
    posicion += local.length + datos.length;
    longitudDirectorio += central.length;
  }
  const fin = new Uint8Array(22);
  const f = new DataView(fin.buffer);
  f.setUint32(0, 0x06054b50, true);
  f.setUint16(8, archivos.length, true);
  f.setUint16(10, archivos.length, true);
  f.setUint32(12, longitudDirectorio, true);
  f.setUint32(16, posicion, true);
  return new Blob([...bloques, ...directorio, fin], {type:'application/zip'});
}
