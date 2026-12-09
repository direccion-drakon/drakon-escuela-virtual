// Criptografía de credenciales de recibo (EF-02), misma lógica que
// prueba pruebas/ef-crypto-test.mjs (PSEG-19).
// Token: 32 bytes aleatorios en base64url (43 caracteres).
// Hash: SHA-256 hex del token; solo el hash se guarda.
// Cifrado: AES-256-GCM, IV de 12 bytes, folio como dato adicional
// autenticado (AAD). El tag GCM va concatenado al final de data.
// La clave vive como secreto del servidor (RECIBO_AES_KEY en base64,
// 32 bytes) con su identificador RECIBO_AES_KEY_ID. NUNCA en código,
// chat, Drive ni bitácora. La rotación guarda la clave nueva con un
// key_id nuevo y conserva las viejas por key_id para descifrar.
function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function generarToken() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function hashToken(token) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function importarClave(base64) {
  const cruda = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  if (cruda.length !== 32) throw new Error("clave AES inválida: se exigen 32 bytes");
  return crypto.subtle.importKey("raw", cruda, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function cifrarToken(token, folio, clave) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(folio) },
    clave,
    new TextEncoder().encode(token),
  );
  const combinado = new Uint8Array(cifrado);
  const data = combinado.slice(0, combinado.length - 16);
  const tag = combinado.slice(combinado.length - 16);
  const unido = new Uint8Array(data.length + tag.length);
  unido.set(data, 0);
  unido.set(tag, data.length);
  return {
    iv: btoa(String.fromCharCode(...iv)),
    data: btoa(String.fromCharCode(...unido)),
  };
}

export async function descifrarToken(cifradoJson, folio, clave) {
  const iv = Uint8Array.from(atob(cifradoJson.iv), (c) => c.charCodeAt(0));
  const unido = Uint8Array.from(atob(cifradoJson.data), (c) => c.charCodeAt(0));
  const data = unido.slice(0, unido.length - 16);
  const tag = unido.slice(unido.length - 16);
  const combinado = new Uint8Array(data.length + tag.length);
  combinado.set(data, 0);
  combinado.set(tag, data.length);
  const claro = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(folio) },
    clave,
    combinado,
  );
  return new TextDecoder().decode(claro);
}
