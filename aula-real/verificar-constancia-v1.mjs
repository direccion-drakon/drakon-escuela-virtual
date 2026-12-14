import {config} from './config.mjs';

const porId = id => document.getElementById(id);
const consulta = porId('consulta');
const detalle = porId('detalle');
const reintentar = porId('reintentar');
const codigo = new URLSearchParams(location.search).get('codigo') ?? '';
const formatoFecha = new Intl.DateTimeFormat('es-MX', {
  day:'numeric', month:'long', year:'numeric', timeZone:'UTC'
});

function mostrar(estado, etiqueta, titulo, texto) {
  consulta.dataset.estado = estado;
  porId('resultado').textContent = etiqueta;
  porId('titulo').textContent = titulo;
  porId('mensaje').textContent = texto;
  detalle.replaceChildren();
  detalle.hidden = true;
  porId('nota').hidden = true;
  reintentar.hidden = estado !== 'error';
}

function dato(etiqueta, valor, estilo = 'dato') {
  if (valor == null || String(valor).trim() === '') return;
  const grupo = document.createElement('div');
  grupo.className = estilo;
  const dt = document.createElement('dt');
  const dd = document.createElement('dd');
  dt.textContent = etiqueta;
  dd.textContent = valor;
  grupo.append(dt, dd);
  detalle.append(grupo);
}

function presentar(registro) {
  if (registro === null) {
    mostrar('invalida','Folio no encontrado','Sin registro','Comprueba que estás usando el código QR del documento original.');
    return;
  }
  if (registro.prueba === true) {
    mostrar('invalida','Sin validez','Registro de prueba','Este documento de prueba no acredita estudios.');
    return;
  }
  if (registro.vigente === false) {
    mostrar('invalida','Sin vigencia','Constancia no vigente','Este documento ya no está vigente. Consulta a Control Escolar de DRAKON.');
    return;
  }
  const {folio, fecha, vigente, prueba, tipo} = registro;
  if (vigente !== true || prueba !== false || typeof folio !== 'string' || !folio.trim()
      || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error();
  const emision = new Date(fecha + 'T00:00:00Z');
  if (emision.toISOString().slice(0,10) !== fecha) throw new Error();

  // Tanto el estado como la identidad proceden del registro de este QR.
  const titulo = tipo === 'calificaciones' ? 'Constancia de calificaciones'
    : tipo === 'terminacion' ? 'Constancia de terminación de curso' : 'Constancia de estudios';
  mostrar('vigente','Válida y vigente',titulo,
    'Grupo DRAKON SHOP BARBER S.A.S. confirma la autenticidad de esta constancia.');
  dato('Folio verificado', folio, 'principal');
  dato('Alumno', registro.nombre, 'identidad');
  dato('Curso', registro.curso, 'identidad');
  dato('Modalidad', registro.modalidad);
  if (Number.isInteger(registro.horas) && registro.horas > 0) {
    dato('Duración', registro.horas + (registro.horas === 1 ? ' hora' : ' horas'));
  }
  dato('Sede', registro.sede);
  dato('Periodo', registro.periodo);
  dato('Fecha de emisión', formatoFecha.format(emision));
  detalle.hidden = false;
  porId('nota').hidden = false;
}

async function verificar() {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(codigo)
      || new URLSearchParams(location.search).getAll('codigo').length !== 1) {
    mostrar('aviso','Código requerido','Verificar constancia','Escanea el código QR impreso en tu constancia para consultar su vigencia.');
    return;
  }
  mostrar('pendiente','Consultando folio…','Verificar constancia','Estamos consultando el registro de DRAKON.');
  const control = new AbortController();
  const limite = setTimeout(() => control.abort(), 18000);
  try {
    const respuesta = await fetch(config.url + '/rest/v1/rpc/aula_verificar_constancia', {
      method:'POST', cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer',
      headers:{apikey:config.publishableKey, 'Content-Type':'application/json'},
      body:JSON.stringify({p_codigo:codigo}), signal:control.signal
    });
    if (!respuesta.ok) throw new Error();
    presentar(await respuesta.json());
  } catch {
    mostrar('error','Consulta pendiente','No se pudo verificar','Intenta de nuevo para confirmar la vigencia de la constancia.');
  } finally {
    clearTimeout(limite);
  }
}

reintentar.addEventListener('click', verificar);
verificar();
