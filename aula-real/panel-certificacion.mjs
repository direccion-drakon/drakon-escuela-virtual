import {config} from './config.mjs';

const api = window.supabase.createClient(config.url, config.publishableKey);
const q = id => document.getElementById(id);
const etiquetas = {
  alineacion: 'Alineación',
  capacitacion: 'Capacitación',
  evaluacion: 'Evaluación',
  concluido: 'Concluido',
};
const acceso = q('acceso');
const form = q('guardarCert');
const aviso = q('aviso');
const avisoGestion = q('avisoGestion');
let expedientes = [];

function restablecerEdicion() {
  form.reset();
  form.elements.correo.readOnly = false;
  q('tituloFormulario').textContent = 'Registrar interesado';
  q('cancelar').hidden = true;
}

function mostrarExpedientes() {
  const busqueda = q('buscar').value.trim().toLowerCase();
  const filtro = q('filtro').value;
  const resultados = expedientes.filter(persona => {
    const coincide = (persona.nombre + ' ' + persona.correo).toLowerCase().includes(busqueda);
    return coincide && (!filtro || persona.activo === (filtro === 'activo'));
  });
  q('resultado').textContent = resultados.length
    ? 'Expedientes encontrados: ' + resultados.length
    : 'No hay expedientes que mostrar.';
  q('interesados').replaceChildren(...resultados.map(persona => {
    const fila = document.createElement('li');
    fila.textContent = [persona.nombre, persona.correo, etiquetas[persona.etapa],
      persona.activo ? 'Autorizado' : 'Suspendido'].join(' · ');
    const editar = document.createElement('button');
    editar.type = 'button';
    editar.textContent = 'Editar';
    editar.setAttribute('aria-label', 'Editar acceso de ' + persona.correo);
    editar.onclick = () => {
      const {nombre, correo, etapa, activo} = form.elements;
      nombre.value = persona.nombre;
      correo.value = persona.correo;
      correo.readOnly = true;
      etapa.value = persona.etapa;
      activo.checked = persona.activo;
      q('tituloFormulario').textContent = 'Editar interesado';
      q('cancelar').hidden = false;
      avisoGestion.textContent = '';
      nombre.focus();
    };
    fila.append(editar);
    return fila;
  }));
}

async function refrescar() {
  const {data} = await api.auth.getUser();
  const usuario = data?.user;
  acceso.hidden = Boolean(usuario);
  q('salir').hidden = !usuario;
  q('proceso').hidden = true;
  q('gestion').hidden = true;
  if (!usuario) return;

  const panel = await api.rpc('certificacion_dg_panel');
  if (!panel.error) {
    expedientes = panel.data ?? [];
    mostrarExpedientes();
    q('gestion').hidden = false;
    return;
  }
  if (panel.error.code !== '42501') throw panel.error;

  const {data: perfil, error} = await api.rpc('certificacion_mi_acceso');
  if (error) throw error;
  if (!perfil) {
    aviso.textContent = 'Tu correo aún no tiene acceso activo. Contacta a Dirección General.';
    return;
  }

  q('bienvenida').textContent = 'Tu proceso, ' + perfil.nombre;
  q('etapa').textContent = 'Etapa asignada: ' + etiquetas[perfil.etapa];
  for (const paso of q('etapas').children) {
    if (paso.dataset.etapa === perfil.etapa) paso.setAttribute('aria-current', 'step');
    else paso.removeAttribute('aria-current');
  }
  q('proceso').hidden = false;
}

q('buscar').oninput = mostrarExpedientes;
q('filtro').onchange = mostrarExpedientes;
q('cancelar').onclick = () => {
  avisoGestion.textContent = '';
  restablecerEdicion();
};

q('salir').onclick = async () => {
  const salir = q('salir');
  salir.disabled = true;
  try {
    const {error} = await api.auth.signOut({scope: 'local'});
    if (error) throw error;
    q('gestion').hidden = q('proceso').hidden = true;
    expedientes = [];
    mostrarExpedientes();
    restablecerEdicion();
    avisoGestion.textContent = '';
    aviso.textContent = 'Sesión cerrada.';
    await refrescar();
  } catch {
    aviso.textContent = 'No se pudo cerrar la sesión. Inténtalo nuevamente.';
  } finally {
    salir.disabled = false;
  }
};

acceso.onsubmit = async evento => {
  evento.preventDefault();
  const botones = acceso.querySelectorAll('button');
  const {correo, contrasena} = acceso.elements;
  const credenciales = {email: correo.value.trim(), password: contrasena.value};
  const crear = evento.submitter?.value === 'crear';
  botones.forEach(boton => boton.disabled = true);
  aviso.textContent = '';
  try {
    const {data, error} = crear
      ? await api.auth.signUp({
          ...credenciales,
          options: {emailRedirectTo: location.origin + location.pathname},
        })
      : await api.auth.signInWithPassword(credenciales);
    if (error) {
      aviso.textContent = crear
        ? 'No se pudo crear la cuenta. Si ya tienes una, inicia sesión o recupera tu contraseña.'
        : 'No se pudo iniciar sesión. Revisa tus datos y confirma tu correo.';
      return;
    }
    if (crear && !data.session) {
      aviso.textContent = 'Revisa tu correo para confirmar la cuenta. Después vuelve a Certificación para ingresar.';
      return;
    }
    await refrescar();
  } catch {
    aviso.textContent = 'No se pudo cargar el panel de Certificación. Inténtalo nuevamente.';
  } finally {
    contrasena.value = '';
    botones.forEach(boton => boton.disabled = false);
  }
};

form.onsubmit = async evento => {
  evento.preventDefault();
  const {nombre, correo, etapa, activo} = form.elements;
  const parametros = {
    p_nombre: nombre.value.trim(),
    p_correo: correo.value.trim(),
    p_etapa: etapa.value,
    p_activo: activo.checked,
  };
  const botones = form.querySelectorAll('button');
  botones.forEach(boton => boton.disabled = true);
  try {
    const {error} = await api.rpc('certificacion_dg_guardar', parametros);
    if (error) throw error;
    restablecerEdicion();
    avisoGestion.textContent = 'Acceso actualizado.';
    const panel = await api.rpc('certificacion_dg_panel');
    if (panel.error) {
      avisoGestion.textContent = 'Se guardó el acceso. Recarga la página para actualizar el listado.';
      return;
    }
    expedientes = panel.data ?? [];
    mostrarExpedientes();
  } catch {
    avisoGestion.textContent = 'No se pudo guardar el acceso. Revisa los datos e inténtalo nuevamente.';
  } finally {
    botones.forEach(boton => boton.disabled = false);
  }
};

refrescar().catch(() => {
  aviso.textContent = 'No se pudo comprobar el acceso a Certificación. Recarga la página.';
});
