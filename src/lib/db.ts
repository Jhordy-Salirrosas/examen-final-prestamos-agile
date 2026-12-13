import postgres from "postgres";

// Conexión a Supabase Postgres (pooler en modo transacción: prepare=false).
// Las fechas (date) se reciben como texto "AAAA-MM-DD" y los numeric como texto.
function crear(url: string, opciones: object, max: number) {
  return postgres(url, {
    ...opciones,
    prepare: false,
    max,
    idle_timeout: 20,
    connect_timeout: 15,
    ssl: url.includes("localhost") ? false : "require",
    types: {
      fecha: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x },
    },
  });
}

type Instancia = ReturnType<typeof crear>;

function crearConexion(): Instancia {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) throw new Error("Falta la variable de entorno DATABASE_URL (conexión a Supabase).");
  // Consultas sueltas SIN pipelining: el pooler de Supabase (modo transacción) devuelve la conexión
  // al terminar la primera consulta y pierde las respuestas de las demás enviadas juntas, con lo que
  // la petición queda colgada. max_pipeline 0 = una consulta a la vez por conexión (opción soportada
  // por postgres.js aunque no figura en sus tipos).
  const sql = crear(url, { max_pipeline: 0 }, 10);
  // Las transacciones (sql.begin) necesitan el pipelining por defecto para reservar su conexión;
  // dentro de una transacción el pooler mantiene la conexión asignada, así que ahí es seguro.
  const transacciones = crear(url, {}, 5);
  sql.begin = transacciones.begin;
  return sql;
}

const global_ = globalThis as unknown as { __sql?: Instancia };

export function db() {
  if (!global_.__sql) global_.__sql = crearConexion();
  return global_.__sql;
}

export type Sql = Instancia;
