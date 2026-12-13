// Carga los datos semilla relativos a una fecha (por defecto hoy en Lima). Uso: npm run db:seed [AAAA-MM-DD]
import { existsSync } from "node:fs";
import { hoyLima } from "../src/lib/fechas";
import { sembrar } from "../src/lib/semilla";
import { db } from "../src/lib/db";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const hoy = process.argv[2] ?? hoyLima();
  const sql = db();
  const r = await sembrar(sql, hoy);
  console.log(`Semilla cargada para ${hoy}: ${r.personas} personas en el padrón, ${r.prestamos} préstamos.`);
  await sql.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
