// ============================================================================
// config-entorno.js — Configuración de Supabase POR ENTORNO
// DRAKON PARTNERS / Escuela Virtual — rama integracion/partners-04
// OT-DT-PARTNERS-06, Frente A (2026-12-04). Candidato PARTNERS-05.
//
// PROPÓSITO
// --------
// Fijar los globales window.DRAKON_SUPABASE_URL y
// window.DRAKON_SUPABASE_ANON_KEY que consumen partners.html (y el Frente B)
// ANTES de que se cargue supabase-js, con el entorno elegido de forma
// EXPLÍCITA. Este archivo NO lleva secretos: las claves publicables van
// como MARCADORES y las sustituye DT al desplegar (ver config-entorno-LEEME.txt).
//
// MECANISMO DE SELECCIÓN (documentado, en orden de prioridad)
// ----------------------------------------------------------
// 1. Parámetro en la URL: ?entorno=pruebas | ?entorno=produccion
//    Ejemplo: drakon.com.mx/partners.html?entorno=produccion
// 2. Si no hay parámetro: campo ENTORNO_PREDETERMINADO de este archivo.
//    Valor actual: 'pruebas'. NUNCA es 'produccion'.
//
// SALVAGUARDA
// ----------
// - El endpoint de producción (dhfhkmkzceeclyfostde.supabase.co) NUNCA es
//   el valor por defecto y SOLO se alcanza con ?entorno=produccion explícito.
// - Si el entorno pedido es desconocido, o la configuración del entorno
//   elegido está incompleta (URL o clave ausente, o todavía un MARCADOR),
//   el loader NO fija los globales y deja el motivo en
//   window.DRAKON_SUPABASE_CONFIG_ERROR. El portal, al ver ese error, NO
//   conecta a nada y muestra un error visible (nunca "Verificando sesión..."
//   infinito).
// - Defensa adicional: si la URL resuelta apuntara al host de producción
//   sin que el entorno elegido sea 'produccion', se rechaza como error.
// ============================================================================
(function () {
  'use strict';

  // Host del proyecto de producción. Se nombra SOLO para la salvaguarda:
  // nunca se usa como valor por defecto ni se construye una URL con él.
  var HOST_PRODUCCION = 'dhfhkmkzceeclyfostde.supabase.co';

  // Entorno por defecto cuando la URL no trae ?entorno=. NUNCA 'produccion'.
  var ENTORNO_PREDETERMINADO = 'pruebas';

  // Entornos definidos explícitamente. Las claves son MARCADORES: DT las
  // sustituye por la clave publicable (anon) real de cada proyecto al
  // desplegar. NUNCA se escribe aquí una clave real, un JWT ni un
  // service_role.
  var ENTORNOS = {
    pruebas: {
      // Proyecto aislado / de pruebas (lo define DT al desplegar).
      url: 'https://kilusxphcybewodujsgh.supabase.co',
      anonKey: "sb_publishable_V145S3Rr45TROswVsrZx4Q_MHzOeN42"
    },
    produccion: {
      url: 'https://dhfhkmkzceeclyfostde.supabase.co',
      anonKey: '<CLAVE-PUBLICABLE-PRODUCCION>'
    }
  };

  function esMarcador(valor) {
    return !valor || valor.indexOf('<') !== -1 || valor.indexOf('>') !== -1;
  }

  function urlValida(valor) {
    if (esMarcador(valor)) return false;
    if (valor.indexOf('https://') !== 0) return false;
    var resto = valor.slice('https://'.length);
    var host = resto.split('/')[0];
    return host.length > 0 && host.indexOf('.supabase.co') !== -1;
  }

  // Lee ?entorno=... de la URL. En Node (pruebas) se admite el override
  // globalThis.__DRAKON_ENTORNO_PARAM__.
  function entornoPedido() {
    var raiz = (typeof globalThis !== 'undefined') ? globalThis : this;
    if (raiz && typeof raiz.__DRAKON_ENTORNO_PARAM__ === 'string') {
      return raiz.__DRAKON_ENTORNO_PARAM__ || null;
    }
    if (typeof window !== 'undefined' && window.location && window.location.search) {
      var params = new URLSearchParams(window.location.search);
      return params.get('entorno');
    }
    return null;
  }

  // Resuelve la configuración. Devuelve { ok, entorno, explicito, url,
  // anonKey } o { ok: false, entorno, explicito, error }.
  function resolverConfig(entorno) {
    var pedido = entorno || null;
    var explicito = pedido !== null && pedido !== '';
    var nombre = explicito ? pedido : ENTORNO_PREDETERMINADO;
    if (!Object.prototype.hasOwnProperty.call(ENTORNOS, nombre)) {
      return { ok: false, entorno: nombre, explicito: explicito, error: 'Entorno desconocido: "' + nombre + '". Entornos válidos: pruebas, produccion.' };
    }
    var cfg = ENTORNOS[nombre];
    if (!urlValida(cfg.url)) {
      return { ok: false, entorno: nombre, explicito: explicito, error: 'Configuración incompleta para el entorno "' + nombre + '": falta la URL del proyecto.' };
    }
    if (esMarcador(cfg.anonKey)) {
      return { ok: false, entorno: nombre, explicito: explicito, error: 'Configuración incompleta para el entorno "' + nombre + '": falta la clave publicable.' };
    }
    var host = cfg.url.slice('https://'.length).split('/')[0];
    if (host === HOST_PRODUCCION && nombre !== 'produccion') {
      return { ok: false, entorno: nombre, explicito: explicito, error: 'Salvaguarda: el entorno "' + nombre + '" apunta al host de producción sin ser producción. Conexión rechazada.' };
    }
    if (nombre === 'produccion' && !explicito) {
      return { ok: false, entorno: nombre, explicito: explicito, error: 'Salvaguarda: producción requiere selección explícita (?entorno=produccion).' };
    }
    return { ok: true, entorno: nombre, explicito: explicito, url: cfg.url, anonKey: cfg.anonKey };
  }

  // Ejecución del loader (solo cuando hay un global donde fijar valores).
  var raiz = (typeof globalThis !== 'undefined') ? globalThis : this;
  if (raiz) {
    var resuelto = resolverConfig(entornoPedido());
    if (resuelto.ok) {
      raiz.DRAKON_SUPABASE_URL = resuelto.url;
      raiz.DRAKON_SUPABASE_ANON_KEY = resuelto.anonKey;
    } else {
      // No se fija NADA: el portal no conecta a ningún proyecto.
      raiz.DRAKON_SUPABASE_CONFIG_ERROR = resuelto.error;
    }
  }

  // Exportación solo para pruebas en Node; en el navegador no existe module.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      resolverConfig: resolverConfig,
      ENTORNOS: ENTORNOS,
      HOST_PRODUCCION: HOST_PRODUCCION,
      ENTORNO_PREDETERMINADO: ENTORNO_PREDETERMINADO
    };
  }
})();
