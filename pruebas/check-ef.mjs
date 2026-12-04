// check-ef.mjs - comprobacion de sintaxis y cableado de las EF actualizadas.
// Lee cada index.ts del codigo, sustituye el import de esm.sh por un
// doble local, define Deno como global y comprueba que el modulo carga
// y registra un handler en Deno.serve. No ejecuta el handler.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const base = new URL("../src/edge-functions/", import.meta.url).pathname;
const outDir = new URL("./check-ef-salida/", import.meta.url).pathname;

const stub = `
globalThis.Deno = { env: { get: () => "" }, serve: (h) => { globalThis.__handler = h; } };
function createClient() {
  return {
    rpc: async () => ({ data: null, error: null }),
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: null, error: { message: "x" } }) }) }) }),
  };
}
`;

mkdirSync(outDir, { recursive: true });

const archivos = [
  "verificar-recibo-publico/index.ts",
  "verificacion-credencial-asociado/index.ts",
  "preparar-qr-recibo/index.ts",
  "emitir-pdf-recibo/index.ts",
];

for (const f of archivos) {
  let src = readFileSync(base + f, "utf8");
  src = src.replace(/import \{ createClient \} from "https:\/\/esm\.sh[^;]+;/, "");
  src = src.replaceAll('"../_shared/', '"' + base + "_shared/");
  // OT-DT-PARTNERS-08-LU: EF-03 importa ./qr-png.ts (relativo a su
  // carpeta); el chequeo escribe el módulo en check-ef-salida, así
  // que esa ruta debe reescribirse igual que _shared. qr-png.ts se
  // carga desde su ubicación real, por eso su import de vendor/...
  // sigue resolviendo sin tocarlo.
  src = src.replaceAll('"./qr-png.ts"', '"' + base + "emitir-pdf-recibo/qr-png.ts\"");
  const nombre = f.split("/")[0] + ".check.mjs";
  writeFileSync(outDir + nombre, stub + src);
  const mod = await import(outDir + nombre);
  const okHandler = typeof globalThis.__handler === "function";
  console.log((okHandler ? "PASA" : "FALLO") + " carga EF " + f + " handler=" + okHandler);
  globalThis.__handler = undefined;
}
console.log("CHECK-EF TERMINADO");
