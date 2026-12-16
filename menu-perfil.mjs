import { config } from './aula-real/config.mjs';

const nombreNodo = document.getElementById('menuPerfilNombre');
const rolNodo = document.getElementById('menuPerfilRol');
const accesoNodo = document.getElementById('menuAcceso');
const enlacesCuenta = {
  administrador: 'cuenta.html?acceso=administracion',
  instructor: 'cuenta.html?acceso=instructor&ver=panel-instructor',
  alumno: 'cuenta.html?acceso=alumno&ver=laminas'
};
const accesoVisitante = () => {
  accesoNodo.textContent = 'Iniciar sesión';
  accesoNodo.setAttribute('href', '#accesos');
};
const accesoAutenticado = (ruta = 'cuenta.html') => {
  accesoNodo.textContent = 'Mi cuenta';
  accesoNodo.setAttribute('href', ruta);
};
const mostrar = (nombre, rol) => {
  nombreNodo.textContent = nombre;
  rolNodo.textContent = rol;
};
const visitante = () => {
  mostrar('Visitante', 'Sin sesión');
  accesoVisitante();
};
const nombreSeguro = valor => {
  const nombre = typeof valor === 'string' ? valor.trim() : '';
  return /^usuario nuevo$/i.test(nombre) ? '' : nombre;
};
const roles = { administrador: 'Administración', instructor: 'Instructor', alumno: 'Alumno' };
const estados = {
  pendiente: 'Pendiente', en_revision: 'En revisión', contrato_pendiente: 'Contrato pendiente',
  suspendido: 'Suspendido', baja_voluntaria: 'Baja', baja_administrativa: 'Baja',
  rechazado: 'No autorizado'
};

// Solo se consultan el perfil y la vinculación de la cuenta autenticada.
// La Dirección General se confirma mediante la autorización del servidor.
async function resolverPerfil(api, usuario) {
  const partners = api.schema('partners');
  const [perfil, dg, vinculo] = await Promise.all([
    api.from('perfiles').select('nombre_completo,rol,autorizado,estado').eq('id', usuario.id).maybeSingle(),
    partners.rpc('es_dg'),
    partners.rpc('mi_asociado_id')
  ]);
  const p = perfil.error ? null : perfil.data;
  const nombre = nombreSeguro(p?.nombre_completo);
  const sinNombre = 'Nombre no registrado';
  if (!dg.error && dg.data === true) {
    return [nombre || sinNombre, 'Dirección General', 'cuenta.html'];
  }
  if (!vinculo.error && vinculo.data) {
    const asociado = await partners.from('asociados').select('nombre,representante,tipo,estado')
      .eq('id', vinculo.data).eq('user_id', usuario.id).maybeSingle();
    const a = asociado.error ? null : asociado.data;
    const nombreAsociado = a?.tipo === 'negocio'
      ? nombreSeguro(a?.representante) || nombreSeguro(a?.nombre)
      : nombreSeguro(a?.nombre);
    const estado = a?.estado === 'activo' ? '' : ' · ' + (estados[a?.estado] || 'Estado por verificar');
    return [nombreAsociado || nombre || sinNombre, 'Asociado' + estado, 'partners.html'];
  }
  if (p && roles[p.rol]) {
    if (vinculo.error || (p.rol === 'administrador' && dg.error)) {
      return [nombre || sinNombre, 'Perfil por verificar'];
    }
    const activo = p.autorizado === true && p.estado === 'autorizado';
    const tipo = roles[p.rol] + (activo ? '' : ' · ' + (estados[p.estado] || 'No autorizado'));
    return [nombre || sinNombre, tipo, enlacesCuenta[p.rol]];
  }
  return [nombre || sinNombre, 'Perfil por verificar'];
}

function iniciarMenu() {
  if (!window.supabase?.createClient) {
    mostrar('Usuario', 'Sesión no disponible');
    return;
  }
  try {
    const api = window.supabase.createClient(config.url, config.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
    const agenda = window.DrakonAgenda?.mount(api, document.getElementById("agendaDia"));
    let revision = 0;
    let cuentaMostrada = null;
    let temporizador;
    function revisarPronto() {
      clearTimeout(temporizador);
      temporizador = setTimeout(revisar, 0);
    }
    async function revisar() {
      const actual = ++revision;
      try {
        const sesion = await api.auth.getSession();
        if (actual !== revision) return;
        if (sesion.error) throw sesion.error;
        const id = sesion.data.session?.user?.id;
        if (!id) {
          cuentaMostrada = null;
          visitante();
          agenda?.clear();
          return;
        }
        if (cuentaMostrada !== id) {
          mostrar('Usuario', 'Verificando sesión…');
          accesoVisitante();
          agenda?.clear();
        }
        const verificado = await api.auth.getUser();
        if (actual !== revision) return;
        if (verificado.error || !verificado.data.user || verificado.data.user.id !== id) {
          cuentaMostrada = null;
          mostrar('Usuario', 'Sesión por verificar');
          accesoVisitante();
          agenda?.clear();
          return;
        }
        const perfil = await resolverPerfil(api, verificado.data.user);
        if (actual !== revision) return;
        cuentaMostrada = id;
        mostrar(perfil[0], perfil[1]);
        accesoAutenticado(perfil[2]);
        agenda?.refresh();
      } catch {
        if (actual !== revision) return;
        cuentaMostrada = null;
        mostrar('Usuario', 'Sesión por verificar');
        accesoVisitante();
        agenda?.clear();
      }
    }
    // No se consulta Supabase desde la devolución del evento de autenticación.
    api.auth.onAuthStateChange((evento, sesion) => {
      ++revision;
      if (evento === 'SIGNED_OUT' || !sesion) {
        cuentaMostrada = null;
        visitante();
        agenda?.clear();
        clearTimeout(temporizador);
      } else {
        if (sesion.user?.id !== cuentaMostrada) {
          mostrar('Usuario', 'Verificando sesión…');
          accesoVisitante();
          agenda?.clear();
        }
        revisarPronto();
      }
    });
    window.addEventListener('pageshow', evento => { if (evento.persisted) revisarPronto(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') revisarPronto();
    });
    revisarPronto();
  } catch {
    mostrar('Usuario', 'Sesión no disponible');
  }
}
if (document.readyState === 'complete') iniciarMenu();
else window.addEventListener('load', iniciarMenu, { once: true });
