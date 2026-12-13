import { leerCsv, leerExcel, validarLista } from './batalla-lista.mjs';
import { crearZip } from './batalla-zip.mjs';
import { descargarArchivo, generarConstancia } from './descargar-batalla.mjs?v=instructor';

export function activarLote(cliente, fondo, crearQr) {
  const panel = document.getElementById('lote');
  const archivo = panel.querySelector('input[type=file]');
  const campoInstructor = panel.querySelector('#instructorLote');
  const emitir = panel.querySelector('button');
  const estado = panel.querySelector('[role=status]');
  let lista, folios, zip;

  archivo.addEventListener('change', async () => {
    lista = folios = zip = undefined;
    campoInstructor.disabled = false;
    emitir.disabled = true;
    emitir.textContent = 'Emitir y descargar ZIP';
    const seleccionado = archivo.files[0];
    if (!seleccionado) { estado.textContent = ''; return; }
    archivo.disabled = true;
    try {
      if (seleccionado.size > 5_000_000) throw new Error('Usa un archivo de hasta 5 MB.');
      const extension = seleccionado.name.split('.').pop().toLowerCase();
      if (!['csv','xlsx'].includes(extension)) throw new Error('Elige un archivo .xlsx o .csv.');
      const filas = extension === 'csv' ? leerCsv(await seleccionado.text()) : await leerExcel(seleccionado);
      lista = validarLista(filas);
      estado.textContent = `${lista.length} participante(s) listos para emitir.`;
      emitir.disabled = false;
    } catch (error) {
      estado.textContent = error.message;
    } finally {
      archivo.disabled = false;
    }
  });

  emitir.addEventListener('click', async () => {
    if (!lista) return;
    archivo.disabled = emitir.disabled = campoInstructor.disabled = true;
    try {
      if (!folios) {
        estado.textContent = 'Registrando los folios…';
        const participantes = lista.map(({solicitud, nombre}) => ({solicitud, nombre}));
        const { data, error } = await cliente.rpc('batalla_emitir_lote', { p_participantes: participantes });
        if (error || !Array.isArray(data) || data.length !== lista.length ||
            new Set(data).size !== data.length || !data.every(folio => /^BB-2026-[0-9A-F]{32}$/.test(folio))) {
          throw new Error('No se pudo confirmar el registro. Reintenta con esta lista para conservar los folios.');
        }
        folios = data;
      }
      if (!zip) {
        const instructor = campoInstructor.value.trim().replace(/\s+/g, ' ');
        const archivos = [];
        for (const [i, {nombre, curp}] of lista.entries()) {
          estado.textContent = `Generando PDF ${i + 1} de ${lista.length}…`;
          const folio = folios[i];
          const qr = new Image();
          qr.src = crearQr(folio);
          const pdf = await generarConstancia({fondo, qr, nombre, curp, folio, instructor});
          archivos.push({nombre: `DRAKON-Constancia-${folio}.pdf`, pdf});
        }
        zip = await crearZip(archivos);
        for (const participante of lista) participante.curp = '';
        archivo.value = '';
      }
      descargarArchivo(zip, 'DRAKON-Constancias-Batalla.zip');
      estado.textContent = `ZIP preparado con ${folios.length} constancia(s).`;
      emitir.textContent = 'Descargar ZIP de nuevo';
    } catch (error) {
      estado.textContent = folios ? 'Los folios están registrados. Pulsa el botón de nuevo para completar la descarga.' : error.message;
    } finally {
      archivo.disabled = emitir.disabled = false;
      campoInstructor.disabled = Boolean(zip);
    }
  });
}
