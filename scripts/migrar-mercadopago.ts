// Migración idempotente: habilita el medio "mercadopago" sin borrar ni alterar datos. Uso: npx tsx scripts/migrar-mercadopago.ts
import postgres from "postgres";
process.loadEnvFile(".env.local");

(async () => {
  const sql = postgres(process.env.DATABASE_URL!, { prepare: false, ssl: "require" } as never);
  await sql.begin(async (tx) => {
    for (const tabla of ["pagos", "caja_movimientos"]) {
      const checks = await tx`
        select conname from pg_constraint
        where conrelid = ${tabla}::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%transferencia%'`;
      for (const c of checks) await tx.unsafe(`alter table ${tabla} drop constraint "${c.conname}"`);
      await tx.unsafe(`alter table ${tabla} add constraint ${tabla}_medio_check check (medio in ('efectivo', 'yape', 'transferencia', 'mercadopago'))`);
    }
    await tx.unsafe(`create unique index if not exists pagos_mercadopago_unico on pagos (nro_operacion) where medio = 'mercadopago'`);
  });
  const [n] = await sql`select count(*)::int as prestamos from prestamos`;
  console.log("Migración aplicada. Préstamos intactos:", n.prestamos);
  await sql.end();
})();
