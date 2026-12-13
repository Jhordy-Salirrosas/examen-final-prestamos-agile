import postgres from "postgres";

// Conexión a Supabase Postgres (pooler en modo transacción: prepare=false).
// Las fechas (date) se reciben como texto "AAAA-MM-DD" y los numeric como texto.
function crear() {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) throw new Error("Falta la variable de entorno DATABASE_URL (conexión a Supabase).");
  // Sin pipelining: el pooler de Supabase (modo transacción) pierde las respuestas de consultas
  // enviadas juntas por una misma conexión y la petición queda colgada. 0 = una consulta a la vez
  // por conexión (opción soportada por postgres.js aunque no figura en sus tipos).
  const sinPipelining = { max_pipeline: 0 } as object;
  return postgres(url, {
    ...sinPipelining,
    prepare: false,
    max: 10,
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
