import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { esFechaValida, hoyLima, type Fecha } from "./fechas";
import { listarUsuarios, type Usuario } from "./repositorio";
import { asegurarCajaSimulada, cajaDelDia, cerrarCajasAlCambiarFecha, OBS_CIERRE_AUTO, type Caja } from "./caja";
import { COOKIE_SESION, leerToken } from "./auth";

export const COOKIE_FECHA = "fecha_simulada";
export const COOKIE_AGENCIA = "filtro_agencia"; // filtro de agencia del gerente (persistente)

export interface Sesion {
  usuario: Usuario;
  hoy: Fecha;
  hoyReal: Fecha;
  simulada: boolean;
  /** Caja de la agencia del asesor en la fecha de operación (null si no se abrió). */
  caja: Caja | null;
  /** Caja de un día anterior que quedó sin cerrar. */
  cajaPendiente: Caja | null;
  cajaAbierta: boolean;
}

/** Sesión actual o null si no hay login válido. */
export async function leerSesion(): Promise<Sesion | null> {
  const c = await cookies();
  const id = leerToken(c.get(COOKIE_SESION)?.value);
  if (!id) return null;
  const sql = db();
  const usuario = (await listarUsuarios(sql)).find((u) => u.id === id);
  if (!usuario) return null;
  const hoyReal = hoyLima();
  const sim = c.get(COOKIE_FECHA)?.value;
  const simulada = esFechaValida(sim) && sim !== hoyReal;
  const hoy = simulada ? sim! : hoyReal;
  let caja: Caja | null = null;
  if (usuario.agencia_id) {
    // Cierra automáticamente cajas abiertas de otras fechas para evitar bloqueos al cambiar de día.
    await cerrarCajasAlCambiarFecha(sql, usuario.agencia_id, hoy);
    if (simulada) {
      caja = await asegurarCajaSimulada(sql, { agenciaId: usuario.agencia_id, usuarioId: usuario.id, fecha: hoy });
    } else {
      caja = await cajaDelDia(sql, usuario.agencia_id, hoy);
      if (caja?.estado === "cerrada" && caja.observacion === OBS_CIERRE_AUTO) {
        caja = await asegurarCajaSimulada(sql, { agenciaId: usuario.agencia_id, usuarioId: usuario.id, fecha: hoy });
      }
    }
  }
  return { usuario, hoy, hoyReal, simulada, caja, cajaPendiente: null, cajaAbierta: caja?.estado === "abierta" };
}

/** Exige login (redirige a /login). */
export async function obtenerSesion(): Promise<Sesion> {
  const s = await leerSesion();
  if (!s) redirect("/login");
  return s;
}

/** Módulos del asesor: solo su agencia y, por defecto, con la caja abierta. */
export async function sesionAsesor(opciones: { caja?: boolean } = {}): Promise<Sesion & { usuario: { agencia_id: number; agencia: string } }> {
  const s = await obtenerSesion();
  if (s.usuario.rol !== "asesor") redirect("/gerente");
  if ((opciones.caja ?? true) && !s.cajaAbierta) redirect("/caja?bloqueado=1");
  return s as Sesion & { usuario: { agencia_id: number; agencia: string } };
}

/** Módulos del gerente (solo lectura). */
export async function sesionGerente(): Promise<Sesion> {
  const s = await obtenerSesion();
  if (s.usuario.rol !== "gerente") redirect("/");
  return s;
}

/** Vistas de consulta compartidas (detalle, comprobante, cronograma): el asesor necesita caja abierta. */
export async function sesionLectura(): Promise<Sesion> {
  const s = await obtenerSesion();
  if (s.usuario.rol === "asesor" && !s.cajaAbierta) redirect("/caja?bloqueado=1");
  return s;
}

/** Agencia filtrada por el gerente (cookie), consistente entre pantallas. */
export async function agenciaFiltrada(param: string | undefined): Promise<number | null> {
  if (param !== undefined) return param ? Number(param) || null : null;
  const v = (await cookies()).get(COOKIE_AGENCIA)?.value;
  return v ? Number(v) || null : null;
}
