// Parche de postgres.js para Next.js 16: Next reemplaza globalmente setImmediate durante el render
// y puede no ejecutar a tiempo el setImmediate con el que postgres.js termina de enviar cada consulta
// (el servidor queda esperando el resto del mensaje → conexión colgada / statement timeout).
// Este parche hace que postgres.js use el setImmediate nativo (Next guarda los originales en un símbolo global).
// Se ejecuta en postinstall (también en Vercel). Es idempotente.
const fs = require("fs");
const path = require("path");

const MARCA = "/* parche-setImmediate-nativo */";
const CABECERA = `${MARCA}
const __nativos = globalThis[Symbol.for("next.fast-set-immediate.originals")];
const setImmediate = (__nativos && __nativos.setImmediate) || globalThis.setImmediate;
const clearImmediate = (__nativos && __nativos.clearImmediate) || globalThis.clearImmediate;
`;

const base = path.join(__dirname, "..", "node_modules", "postgres");
if (!fs.existsSync(base)) { console.log("parche postgres.js: paquete no instalado"); process.exit(0); }
let parchados = 0;
for (const rel of ["cjs/src/connection.js", "src/connection.js"]) {
  const archivo = path.join(base, rel);
  if (!fs.existsSync(archivo)) continue;
  let s = fs.readFileSync(archivo, "utf8");
  if (s.includes(MARCA)) continue;
  if (!s.includes("setImmediate(nextWrite)")) throw new Error(`postgres.js cambió: revise el parche (${rel})`);
  // Insertar después de "use strict" (cjs) o de los imports (esm).
  const m = rel.startsWith("cjs") ? /^(['"]use strict['"];?\n)?/ : /^((?:import[^\n]*\n)+)/;
  s = s.replace(m, (x) => x + CABECERA);
  fs.writeFileSync(archivo, s);
  parchados++;
}
console.log(`parche postgres.js (setImmediate nativo): ${parchados} archivo(s) parchado(s)`);
