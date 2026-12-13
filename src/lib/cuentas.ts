// Cuentas de demostración (visibles en la pantalla de login para la exposición).
// En la base de datos solo se guarda el hash scrypt de cada clave.
export interface CuentaDemo { id: number; usuario: string; clave: string; rol: "gerente" | "asesor"; agencia: string | null }

export const CUENTAS_DEMO: CuentaDemo[] = [
  { id: 6, usuario: "gerente", clave: "gerente2026", rol: "gerente", agencia: null },
  { id: 2, usuario: "trujillo", clave: "trujillo2026", rol: "asesor", agencia: "Trujillo" },
  { id: 4, usuario: "piura", clave: "piura2026", rol: "asesor", agencia: "Piura" },
  { id: 3, usuario: "chiclayo", clave: "chiclayo2026", rol: "asesor", agencia: "Chiclayo" },
  { id: 1, usuario: "chimbote", clave: "chimbote2026", rol: "asesor", agencia: "Chimbote" },
  { id: 5, usuario: "tumbes", clave: "tumbes2026", rol: "asesor", agencia: "Tumbes" },
];
