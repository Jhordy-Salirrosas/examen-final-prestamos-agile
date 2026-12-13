"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { esFechaValida, sumarDias } from "@/lib/fechas";
import {
  aCentimos,
  DNI_VALIDO,
  MEDIOS_PAGO,
  nombreCompleto,
  verificarIdentidad,
  type MedioPago,
  type ResumenCliente,
} from "@/lib/negocio";
import {
  buscarPersona,
  mensajeError,
  otorgarPrestamo,
  registrarPago,
  resumenClientePorDni,
} from "@/lib/repositorio";
import { sembrar } from "@/lib/semilla";
import { COOKIE_FECHA, COOKIE_USUARIO, obtenerSesion } from "@/lib/sesion";

const UN_ANIO = 60 * 60 * 24 * 365;

export async function cambiarUsuario(formData: FormData) {
  const id = Number(formData.get("usuario"));
  (await cookies()).set(COOKIE_USUARIO, String(id), { path: "/", maxAge: UN_ANIO });
  revalidatePath("/", "layout");
}

export async function cambiarFecha(formData: FormData) {
  const c = await cookies();
  const s = await obtenerSesion();
  const accion = String(formData.get("accion") ?? "fijar");
  let nueva = String(formData.get("fecha") ?? "");
  if (accion === "real") nueva = s.hoyReal;
  else if (accion.startsWith("+")) nueva = sumarDias(s.hoy, Number(accion.slice(1)));
  if (!esFechaValida(nueva)) return;
  if (nueva === s.hoyReal) c.delete(COOKIE_FECHA);
  else c.set(COOKIE_FECHA, nueva, { path: "/", maxAge: UN_ANIO });
  revalidatePath("/", "layout");
}

export interface ConsultaDni {
  ok: boolean;
  errores: string[];
  persona?: { dni: string; nombreCompleto: string; nombres: string; apellidos: string; caducidad: string | null };
  cliente?: ResumenCliente & { prestamos: { codigo: string; capital: number; estado: string; agencia: string }[] };
}

/** Consulta el DNI en el padrón RENIEC y el estado del cliente (morosidad y cupo). */
export async function consultarDni(dni: string): Promise<ConsultaDni> {
  dni = dni.trim();
  if (!DNI_VALIDO.test(dni)) return { ok: false, errores: ["El DNI debe tener exactamente 8 dígitos."] };
  const { hoy } = await obtenerSesion();
  const sql = db();
  const persona = await buscarPersona(sql, dni);
  const errores = verificarIdentidad(persona, hoy);
  if (!persona) return { ok: false, errores };
  const { prestamos, resumen } = await resumenClientePorDni(sql, dni, hoy);
  if (resumen.estado === "moroso") errores.push("El cliente es MOROSO: no puede recibir otro préstamo.");
  if (resumen.estado === "extrajudicial") errores.push("El cliente está en EXTRAJUDICIAL: no puede recibir otro préstamo.");
  if (resumen.cupoDisponible <= 0) errores.push("El cliente ya tiene S/ 10 000 de capital vigente: no tiene cupo.");
  return {
    ok: errores.length === 0,
    errores,
    persona: {
      dni,
      nombreCompleto: nombreCompleto(persona),
      nombres: persona.nombres,
      apellidos: `${persona.apellido_paterno} ${persona.apellido_materno}`,
      caducidad: persona.fecha_caducidad,
    },
    cliente: {
      ...resumen,
      prestamos: prestamos.map((p) => ({ codigo: p.codigo, capital: p.capital, estado: p.ev.estado, agencia: p.agencia })),
    },
  };
}

export interface EstadoFormulario { errores: string[] }

export async function crearPrestamo(_: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const s = await obtenerSesion();
  const tipo = String(formData.get("tipo_documento"));
  if (tipo !== "DNI") return { errores: ["Documento rechazado: solo se presta a nacionales (peruanos) con DNI vigente. No se acepta carné de extranjería, pasaporte ni extranjeros no domiciliados."] };
  if (formData.get("verificado") !== "on")
    return { errores: ["Confirme que verificó el DNI físico del cliente y que el nombre coincide exactamente."] };
  const dni = String(formData.get("dni") ?? "").trim();
  if (!DNI_VALIDO.test(dni)) return { errores: ["El DNI debe tener exactamente 8 dígitos."] };
  const agenciaId = s.usuario.agencia_id ?? Number(formData.get("agencia"));
  if (!agenciaId) return { errores: ["Seleccione la agencia donde se otorga el préstamo."] };
  const fecha = String(formData.get("fecha") || s.hoy);
  if (!esFechaValida(fecha)) return { errores: ["Fecha del préstamo inválida."] };
  let id: number;
  try {
    id = await otorgarPrestamo(db(), {
      dni,
      monto: aCentimos(String(formData.get("monto") ?? "")),
      plazo: Number(formData.get("plazo")),
      fecha,
      telefono: String(formData.get("telefono") ?? "").trim(),
      direccion: String(formData.get("direccion") ?? "").trim(),
      usuarioId: s.usuario.id,
      agenciaId,
    }, s.hoy);
  } catch (e) {
    return { errores: mensajeError(e) };
  }
  revalidatePath("/");
  redirect(`/prestamos/${id}?nuevo=1`);
}

export async function pagar(_: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const s = await obtenerSesion();
  const medio = String(formData.get("medio")) as MedioPago;
  if (!MEDIOS_PAGO.includes(medio)) return { errores: ["Seleccione el medio de pago."] };
  const agenciaId = s.usuario.agencia_id ?? Number(formData.get("agencia"));
  if (!agenciaId) return { errores: ["Seleccione la agencia donde se recibe el pago."] };
  const prestamoId = Number(formData.get("prestamo"));
  let id: number;
  try {
    id = await registrarPago(db(), {
      prestamoId,
      monto: aCentimos(String(formData.get("monto") ?? "")),
      medio,
      nroOperacion: String(formData.get("nro_operacion") ?? ""),
      usuarioId: s.usuario.id,
      agenciaId,
    }, s.hoy);
  } catch (e) {
    return { errores: mensajeError(e) };
  }
  revalidatePath("/");
  redirect(`/comprobantes/${id}?nuevo=1`);
}

export async function agregarPersonaPadron(_: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const g = (k: string) => String(formData.get(k) ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  const dni = g("dni");
  if (!DNI_VALIDO.test(dni)) return { errores: ["El DNI debe tener 8 dígitos."] };
  if (!g("nombres") || !g("apellido_paterno") || !g("apellido_materno"))
    return { errores: ["Complete nombres y ambos apellidos tal como figuran en el DNI."] };
  const cad = String(formData.get("fecha_caducidad") ?? "");
  try {
    await db()`
      insert into padron_reniec (dni, nombres, apellido_paterno, apellido_materno, fecha_caducidad, fallecido)
      values (${dni}, ${g("nombres")}, ${g("apellido_paterno")}, ${g("apellido_materno")},
              ${esFechaValida(cad) ? cad : null}, ${formData.get("fallecido") === "on"})`;
  } catch (e) {
    const m = mensajeError(e);
    return { errores: m[0] === "El registro ya existe." ? [`El DNI ${dni} ya está en el padrón.`] : m };
  }
  revalidatePath("/padron");
  return { errores: [] };
}

export async function reiniciarDemo(formData: FormData) {
  if (formData.get("confirmar") !== "REINICIAR") redirect("/padron?reinicio=cancelado");
  const s = await obtenerSesion();
  await sembrar(db(), s.hoy);
  revalidatePath("/", "layout");
  redirect("/?reinicio=ok");
}
