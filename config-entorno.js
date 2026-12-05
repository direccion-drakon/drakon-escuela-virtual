// ============================================================================
// config-entorno.js — Configuración de Supabase POR ENTORNO (PRODUCCION)
// DRAKON PARTNERS — portal operativo (repo direccion-drakon/drakon-escuela-virtual)
// OT-DT-PARTNERS-22: adaptación a producción del archivo de pruebas del
// candidato PARTNERS-14 (rama integracion/partners-cierre, commit f3eb3fd5).
// La única clave presente es la clave PUBLICABLE (anon) del proyecto de
// producción dhfhkmkzceeclyfostde; es pública por diseño. No hay aquí ningún
// secreto: ni service_role, ni JWT, ni contraseña.
// Este portal SOLO conoce el entorno 'produccion' (proyecto de producción);
// ?entorno=pruebas u otro valor responde "Entorno desconocido" y no conecta
// a nada. Si la URL resuelta apuntara al host temporal, se rechaza como error.
// ============================================================================
(function () {
  'use strict';

  // Host del proyecto temporal de pruebas. Se conserva SOLO como cadena de
  // comparación para la salvaguarda de abajo: NUNCA se usa como valor por
  // defecto, NUNCA se construye una URL con él y NINGÚN entorno lo apunta.
  var HOST_TEMPORAL = 'kilusxphcybewodujsgh.supabase.co';

  // Entorno por defecto cuando la URL no trae ?entorno=. Siempre 'produccion'.
  var ENTORNO_PREDETERMINADO = 'produccion';

  // Entornos definidos explícitamente. Solo existe 'produccion', con la
  // clave publicable (anon) del proyecto de producción. NUNCA se escribe
  // aquí un JWT ni un service_role.
  var ENTORNOS = {
    produccion: {
      url: 'https://dhfhkmkzceeclyfostde.supabase.co',
      anonKey: "sb_publishable_Hp8fx6O2olyG7Dn1qljXYQ_yeUynZMN"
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

  function resolverConfig(entorno) {
    var pedido = entorno || null;
    var explicito = pedido !== null && pedido !== '';
    var nombre = explicito ? pedido : ENTORNO_PREDETERMINADO;
    if (!Object.prototype.hasOwnProperty.call(ENTORNOS, nombre)) {
      return { ok: false, entorno: nombre, explicito: explicito, error: 'Entorno desconocido: "' + nombre + '". Entornos válidos: produccion.' };
    }
    var cfg = ENTORNOS[nombre];
    if (!urlValida(cfg.url)) {
      return { ok: false, entorno: nombre, explicito: explicito, error: 'Configuración incompleta para el entorno "' + nombre + '": falta la URL del proyecto.' };
    }
    if (esMarcador(cfg.anonKey)) {
      return { ok: false, entorno: nombre, explicito: explicito, error: 'Configuración incompleta para el entorno "' + nombre + '": falta la clave publicable.' };
    }
    var host = cfg.url.slice('https://'.length).split('/')[0];
    if (host === HOST_TEMPORAL) {
      return { ok: false, entorno: nombre, explicito: explicito, error: 'Salvaguarda: el entorno "' + nombre + '" apunta al host temporal. Conexión rechazada.' };
    }
    return { ok: true, entorno: nombre, explicito: explicito, url: cfg.url, anonKey: cfg.anonKey };
  }

  var raiz = (typeof globalThis !== 'undefined') ? globalThis : this;
  if (raiz) {
    var resuelto = resolverConfig(entornoPedido());
    if (resuelto.ok) {
      raiz.DRAKON_SUPABASE_URL = resuelto.url;
      raiz.DRAKON_SUPABASE_ANON_KEY = resuelto.anonKey;
    } else {
      raiz.DRAKON_SUPABASE_CONFIG_ERROR = resuelto.error;
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      resolverConfig: resolverConfig,
      ENTORNOS: ENTORNOS,
      HOST_TEMPORAL: HOST_TEMPORAL,
      ENTORNO_PREDETERMINADO: ENTORNO_PREDETERMINADO
    };
  }
})();
