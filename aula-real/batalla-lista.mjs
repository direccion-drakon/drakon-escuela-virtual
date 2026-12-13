import { abrirZip } from './batalla-zip.mjs';

export function leerCsv(texto) {
  texto = texto.replace(/^\uFEFF/, '');
  const delimitador = texto.split(/\r?\n/, 1)[0].includes(';') ? ';' : ',';
  const filas = [];
  let fila = [], valor = '', estado = 'inicio';
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (estado === 'citado') {
      if (c !== '"') valor += c;
      else if (texto[i + 1] === '"') { valor += '"'; i++; }
      else estado = 'cerrado';
    } else if (c === delimitador || c === '\n' || c === '\r') {
      fila.push(valor);
      valor = '';
      estado = 'inicio';
      if (c !== delimitador) {
        if (c === '\r' && texto[i + 1] === '\n') i++;
        filas.push(fila);
        fila = [];
      }
    } else if (c === '"' && estado === 'inicio') {
      estado = 'citado';
    } else {
      if (estado === 'cerrado' || c === '"') throw new Error('Hay comillas sin cerrar o mal colocadas en el CSV.');
      valor += c;
      estado = 'texto';
    }
  }
  if (estado === 'citado') throw new Error('Hay comillas sin cerrar en el CSV.');
  if (fila.length || valor) filas.push([...fila, valor]);
  return filas;
}

function nodos(xml, etiqueta) {
  return Array.from(xml.getElementsByTagNameNS('*', etiqueta));
}

export async function leerExcel(archivo) {
  const extraer = abrirZip(await archivo.arrayBuffer());
  async function leerXml(ruta, opcional = false) {
    const bytes = await extraer(ruta);
    if (!bytes && opcional) return null;
    if (!bytes) throw new Error('El Excel no contiene una hoja legible.');
    const xml = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
    if (nodos(xml, 'parsererror').length) throw new Error('El archivo Excel está dañado.');
    return xml;
  }
  const libro = await leerXml('xl/workbook.xml');
  const relaciones = await leerXml('xl/_rels/workbook.xml.rels');
  const primera = nodos(libro, 'sheet')[0];
  const id = primera && Array.from(primera.attributes).find(a => a.localName === 'id')?.value;
  const destino = nodos(relaciones, 'Relationship').find(r => r.getAttribute('Id') === id)?.getAttribute('Target');
  if (!destino) throw new Error('No encontré la primera hoja del Excel.');
  const ruta = destino.startsWith('/') ? destino.slice(1) : 'xl/' + destino;
  const hoja = await leerXml(ruta);
  const compartidas = await leerXml('xl/sharedStrings.xml', true);
  const texto = celda => nodos(celda, 't').map(nodo => nodo.textContent).join('');
  const cadenas = compartidas ? nodos(compartidas, 'si').map(texto) : [];
  return nodos(hoja, 'row').map(fila => {
    const celdas = [];
    let siguienteColumna = 0;
    for (const celda of nodos(fila, 'c')) {
      const letras = /^[A-Z]+/.exec(celda.getAttribute('r') || '')?.[0];
      const columna = letras ? [...letras].reduce((n, letra) => n * 26 + letra.charCodeAt(0) - 64, 0) - 1 : siguienteColumna;
      siguienteColumna = columna + 1;
      const valor = nodos(celda, 'v')[0]?.textContent ?? '';
      const tipo = celda.getAttribute('t');
      celdas[columna] = tipo === 's' ? (cadenas[Number(valor)] ?? '') : tipo === 'inlineStr' ? texto(celda) : valor;
    }
    return celdas;
  });
}

export function validarLista(filas) {
  const completas = filas.map((celdas, indice) => ({celdas, fila: indice + 1}))
    .filter(({celdas}) => celdas.some(celda => celda?.trim()));
  const encabezados = completas.shift()?.celdas.map(celda => celda?.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()) ?? [];
  const nombreCol = encabezados.findIndex(celda => /^(nombre|nombre completo|nombres y apellidos)$/.test(celda ?? ''));
  const curpCol = encabezados.indexOf('curp');
  if (nombreCol < 0 || curpCol < 0) throw new Error('La primera fila debe incluir las columnas Nombre completo y CURP.');
  if (completas.length < 1 || completas.length > 100) throw new Error('Incluye de 1 a 100 participantes por archivo.');
  const vistos = new Set();
  return completas.map(({celdas, fila}) => {
    const nombre = (celdas[nombreCol] ?? '').trim().replace(/\s+/g, ' ');
    const curp = (celdas[curpCol] ?? '').trim().toUpperCase();
    if (!nombre || nombre.length > 90) throw new Error(`Fila ${fila}: revisa el nombre completo.`);
    if (!/^[A-Z0-9]{18}$/.test(curp)) throw new Error(`Fila ${fila}: la CURP debe tener 18 letras o números.`);
    if (vistos.has(curp)) throw new Error(`Fila ${fila}: la CURP está repetida.`);
    vistos.add(curp);
    return {nombre, curp, solicitud: crypto.randomUUID()};
  });
}
