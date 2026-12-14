// Migración: columna de redondeo en efectivo en pagos. Uso: npx tsx scripts/migrar-redondeo.ts
import { existsSync } from "node:fs";
import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const sql = postgres(process.env.DATABASE_URL!, { prepare: false, ssl: "require", onnotice: () => {} });
  await sql`alter table pagos add column if not exists redondeo numeric(12,2) not null default 0`;
  const [c] = await sql`select count(*)::int as n from information_schema.columns where table_name = 'pagos' and column_name = 'redondeo'`;
  console.log("Columna redondeo presente:", c.n === 1);
  await sql.end();
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
