import postgres from "postgres";

// Conexión a Supabase Postgres (pooler en modo transacción: prepare=false).
// Las fechas (date) se reciben como texto "AAAA-MM-DD" y los numeric como texto.
function crear() {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) throw new Error("Falta la variable de entorno DATABASE_URL (conexión a Supabase).");
  return postgres(url, {
    prepare: false,
    max: 20, // holgura: en Next 16 las consultas que esperan en la cola del pool pueden no reanudarse
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: url.includes("localhost") ? false : "require",
    types: {
      fecha: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
    },
  });
}

const global_ = globalThis as unknown as { __sql?: ReturnType<typeof crear> };

export function db() {
  if (!global_.__sql) global_.__sql = crear();
  return global_.__sql;
}

export type Sql = ReturnType<typeof crear>;
