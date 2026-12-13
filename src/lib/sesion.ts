import { cookies } from "next/headers";
import { db } from "./db";
import { esFechaValida, hoyLima, type Fecha } from "./fechas";
import { listarUsuarios, type Usuario } from "./repositorio";

export const COOKIE_USUARIO = "usuario";
export const COOKIE_FECHA = "fecha_simulada";
export const USUARIO_POR_DEFECTO = 2; // Asesor de Trujillo

export interface Sesion {
  usuario: Usuario;
  usuarios: Usuario[];
  hoy: Fecha;
  hoyReal: Fecha;
  simulada: boolean;
}

/** Usuario elegido (sin contraseña, para que el docente pruebe sin restricciones) y fecha actual simulada. */
export async function obtenerSesion(): Promise<Sesion> {
  const c = await cookies();
  const usuarios = await listarUsuarios(db());
  const id = Number(c.get(COOKIE_USUARIO)?.value ?? USUARIO_POR_DEFECTO);
  const usuario = usuarios.find((u) => u.id === id) ?? usuarios.find((u) => u.id === USUARIO_POR_DEFECTO)!;
  const hoyReal = hoyLima();
  const sim = c.get(COOKIE_FECHA)?.value;
  const simulada = esFechaValida(sim) && sim !== hoyReal;
  return { usuario, usuarios, hoy: simulada ? sim! : hoyReal, hoyReal, simulada };
}
