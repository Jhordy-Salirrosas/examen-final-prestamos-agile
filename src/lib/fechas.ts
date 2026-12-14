// Utilidades de fechas. Todas las fechas de negocio son cadenas ISO "AAAA-MM-DD"
// (sin hora) y se operan en UTC para evitar desfases por zona horaria.

export type Fecha = string;

const MS_DIA = 86_400_000;

export function aDate(f: Fecha): Date {
  const [a, m, d] = f.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

export function deDate(d: Date): Fecha {
  return d.toISOString().slice(0, 10);
}

export function esFechaValida(f: unknown): f is Fecha {
  if (typeof f !== "string" || !/^(20\d{2}|2100)-\d{2}-\d{2}$/.test(f)) return false;
  return deDate(aDate(f)) === f;
}

export function sumarDias(f: Fecha, dias: number): Fecha {
  return deDate(new Date(aDate(f).getTime() + dias * MS_DIA));
}

/** Días de `desde` a `hasta` (positivo si `hasta` es posterior). */
export function diferenciaDias(desde: Fecha, hasta: Fecha): number {
  return Math.round((aDate(hasta).getTime() - aDate(desde).getTime()) / MS_DIA);
}

export function finDeMes(f: Fecha): Fecha {
  const d = aDate(f);
  return deDate(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
}

export function inicioDeMes(f: Fecha): Fecha {
  return f.slice(0, 8) + "01";
}

/** Semana calendario de `f` (lunes a domingo). */
export function semanaDe(f: Fecha): { lunes: Fecha; domingo: Fecha } {
  const dow = (aDate(f).getUTCDay() + 6) % 7; // 0 = lunes … 6 = domingo
  const lunes = sumarDias(f, -dow);
  return { lunes, domingo: sumarDias(lunes, 6) };
}

export function mismoMes(a: Fecha, b: Fecha): boolean {
  return a.slice(0, 7) === b.slice(0, 7);
}

/** Fecha real de hoy en Perú (America/Lima). */
export function hoyLima(): Fecha {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

export function formatoFecha(f: Fecha): string {
  const [a, m, d] = f.split("-");
  return `${d}/${m}/${a}`;
}

export function formatoFechaLarga(f: Fecha): string {
  const d = aDate(f);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}

export function nombreMes(f: Fecha): string {
  const d = aDate(f);
  return `${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Lee una fecha operativa (2000–2100) escrita como dd/mm/aaaa (o ISO aaaa-mm-dd); null si es inválida. */
export function leerFecha(v: unknown): Fecha | null {
  const t = String(v ?? "").trim();
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  const iso = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : t;
  return esFechaValida(iso) ? iso : null;
}

/** Valida fechas de nacimiento (años 1900–2100). */
export function esFechaNacimientoValida(f: unknown): f is Fecha {
  if (typeof f !== "string" || !/^(19\d{2}|20\d{2}|2100)-\d{2}-\d{2}$/.test(f)) return false;
  return deDate(aDate(f)) === f;
}

/** Lee una fecha de nacimiento escrita como dd/mm/aaaa (o ISO aaaa-mm-dd) entre 1900 y 2100. */
export function leerFechaNacimiento(v: unknown): Fecha | null {
  const t = String(v ?? "").trim();
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  const iso = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : t;
  return esFechaNacimientoValida(iso) ? iso : null;
}
