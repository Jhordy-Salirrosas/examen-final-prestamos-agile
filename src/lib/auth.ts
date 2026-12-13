// Autenticación: claves con scrypt (sal aleatoria) y cookie de sesión firmada con HMAC-SHA256.
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const COOKIE_SESION = "sesion";
export const DURACION_SESION = 60 * 60 * 12; // 12 horas

export function hashClave(clave: string): string {
  const sal = randomBytes(16).toString("hex");
  return `${sal}:${scryptSync(clave, sal, 32).toString("hex")}`;
}

export function verificarClave(clave: string, guardado: string | null | undefined): boolean {
  if (!guardado || !guardado.includes(":")) return false;
  const [sal, hash] = guardado.split(":");
  const calc = scryptSync(clave, sal, 32);
  const esperado = Buffer.from(hash, "hex");
  return esperado.length === calc.length && timingSafeEqual(calc, esperado);
}

function secreto(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  // Respaldo: derivado de la cadena de conexión (secreta), nunca un valor fijo en el código.
  const base = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!base) throw new Error("Falta SESSION_SECRET.");
  return createHash("sha256").update("sesion:" + base).digest("hex");
}

const firmar = (datos: string) => createHmac("sha256", secreto()).update(datos).digest("base64url");

export function crearToken(usuarioId: number, ahora = Date.now()): string {
  const datos = `${usuarioId}.${Math.floor(ahora / 1000) + DURACION_SESION}`;
  return `${datos}.${firmar(datos)}`;
}

/** Devuelve el id de usuario si la firma es válida y no expiró. */
export function leerToken(token: string | undefined, ahora = Date.now()): number | null {
  if (!token) return null;
  const partes = token.split(".");
  if (partes.length !== 3) return null;
  const [id, exp, firma] = partes;
  const esperada = Buffer.from(firmar(`${id}.${exp}`));
  const recibida = Buffer.from(firma);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  if (Number(exp) * 1000 < ahora) return null;
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Firma datos (JSON) para guardarlos en una cookie sin que el navegador pueda alterarlos. */
export function firmarDatos(datos: unknown, segundos: number): string {
  const cuerpo = Buffer.from(JSON.stringify({ d: datos, e: Math.floor(Date.now() / 1000) + segundos })).toString("base64url");
  return `${cuerpo}.${firmar(cuerpo)}`;
}

export function leerDatos<T>(token: string | undefined): T | null {
  if (!token) return null;
  const [cuerpo, firma] = token.split(".");
  if (!cuerpo || !firma) return null;
  const a = Buffer.from(firmar(cuerpo));
  const b = Buffer.from(firma);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const { d, e } = JSON.parse(Buffer.from(cuerpo, "base64url").toString());
    return e * 1000 >= Date.now() ? (d as T) : null;
  } catch {
    return null;
  }
}
