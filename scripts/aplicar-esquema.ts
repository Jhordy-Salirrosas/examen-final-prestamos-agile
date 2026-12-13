// Crea las tablas en Supabase ejecutando schema.sql. Uso: npm run db:schema
import { readFileSync, existsSync } from "node:fs";
import postgres from "postgres";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const sql = postgres(process.env.DATABASE_URL!, { prepare: false, ssl: "require", onnotice: () => {} });
  await sql.unsafe(readFileSync("schema.sql", "utf8"));
  const tablas = await sql`select table_name from information_schema.tables where table_schema = 'public' order by 1`;
  console.log("Esquema aplicado. Tablas:", tablas.map((t) => t.table_name).join(", "));
  await sql.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
