"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { esFechaValida, leerFecha, sumarDias } from "@/lib/fechas";
import {
  aCentimos,
  DNI_VALIDO,
  MEDIOS_REGISTRO_DIRECTO,
  nombreCompleto,
  validarRuc,
  validarTextoMonto,
  verificarIdentidad,
  type MedioPago,
  type PersonaReniec,
  type ResumenCliente,
} from "@/lib/negocio";
import { buscarPersona, mensajeError, otorgarPrestamo, registrarPago, resumenClientePorDni } from "@/lib/repositorio";
import { abrirCaja, asegurarCajaSimulada, cerrarCaja, cerrarCajasAlCambiarFecha, DENOMINACIONES, registrarRemesa } from "@/lib/caja";
import { consultarReniec, consultarSunat, detectarDiscrepanciaPadron, type DiscrepanciaIdentidad, type FuenteIdentidad } from "@/lib/reniec";
import { COOKIE_SESION, crearToken, DURACION_SESION, firmarDatos, leerDatos, verificarClave } from "@/lib/auth";
import { sembrar } from "@/lib/semilla";
import { COOKIE_AGENCIA, COOKIE_FECHA, leerSesion, type Sesion } from "@/lib/sesion";

/** Monto en céntimos solo si es positivo y con máximo 2 decimales; si no, NaN (lo rechaza la validación). */
function montoEstricto(v: FormDataEntryValue | null): number {
  const t = String(v ?? "").trim();
  return /^\d+([.,]\d{1,2})?$/.test(t) ? aCentimos(t) : NaN;
}

const UN_ANIO = 60 * 60 * 24 * 365;
const COOKIE_RENIEC = "reniec_consulta";

export interface EstadoFormulario { errores: string[]; ok?: string }

// ---------------- Sesión ----------------

export async function iniciarSesion(_: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const usuario = String(formData.get("usuario") ?? "").trim().toLowerCase();
  const clave = String(formData.get("clave") ?? "");
  if (!usuario || !clave) return { errores: ["Ingrese usuario y clave."] };
  const [u] = await db()`select id, rol, clave_hash from usuarios where usuario = ${usuario}`;
  if (!u || !verificarClave(clave, u.clave_hash)) return { errores: ["Usuario o clave incorrectos."] };
  (await cookies()).set(COOKIE_SESION, crearToken(Number(u.id)), {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: DURACION_SESION,
  });
  redirect(u.rol === "gerente" ? "/gerente" : "/caja");
}

export async function cerrarSesion() {
  const c = await cookies();
  c.delete(COOKIE_SESION);
  c.delete(COOKIE_RENIEC);
  redirect("/login");
}

async function exigir(rol?: "asesor" | "gerente", conCaja = false): Promise<Sesion | string> {
  const s = await leerSesion();
  if (!s) return "La sesión expiró: vuelva a ingresar.";
  if (rol === "asesor" && s.usuario.rol !== "asesor") return "Solo un asesor de agencia puede realizar esta operación (el gerente es de solo lectura).";
  if (rol === "gerente" && s.usuario.rol !== "gerente") return "Solo el gerente puede realizar esta operación.";
  if (conCaja && !s.cajaAbierta) return "La caja de la agencia está cerrada: ábrala en el módulo Caja para operar.";
  return s;
}

export async function cambiarFecha(formData: FormData) {
  const s = await leerSesion();
  if (!s) redirect("/login");
  const c = await cookies();
  const accion = String(formData.get("accion") ?? "fijar");
  let nueva = leerFecha(formData.get("fecha")) ?? "";
  if (accion === "real") nueva = s.hoyReal;
  else if (/^[+-]\d+$/.test(accion)) nueva = sumarDias(s.hoy, Number(accion));
  if (!esFechaValida(nueva)) return;
  if (s.usuario.agencia_id && nueva !== s.hoy) {
    const sql = db();
    await cerrarCajasAlCambiarFecha(sql, s.usuario.agencia_id, nueva);
    if (nueva !== s.hoyReal) {
      await asegurarCajaSimulada(sql, { agenciaId: s.usuario.agencia_id, usuarioId: s.usuario.id, fecha: nueva });
    }
  }
  if (nueva === s.hoyReal) c.delete(COOKIE_FECHA);
  else c.set(COOKIE_FECHA, nueva, { path: "/", maxAge: UN_ANIO });
  revalidatePath("/", "layout");
}

/** Filtro de agencia del gerente: se guarda para que sea el mismo en todas sus pantallas. */
export async function fijarAgencia(formData: FormData) {
  const v = String(formData.get("agencia") ?? "");
  const c = await cookies();
  if (v) c.set(COOKIE_AGENCIA, v, { path: "/", maxAge: UN_ANIO });
  else c.delete(COOKIE_AGENCIA);
  const volver = String(formData.get("volver") ?? "/gerente");
  redirect(volver.startsWith("/") && !volver.startsWith("//") ? volver : "/gerente");
}

// ---------------- RENIEC ----------------

/** SUNAT nombra a la persona natural como "APELLIDOS NOMBRES": se comparan las palabras, no el orden. */
function mismoTitular(razonSocial: string, nombre: string): boolean {
  const palabras = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().split(/[^A-ZÑ]+/).filter(Boolean).sort().join(" ");
  return palabras(razonSocial) === palabras(nombre);
}

interface IdentidadFirmada { persona: PersonaReniec; fuente: FuenteIdentidad; aviso?: string; ruc?: string }

export interface DatosRuc {
  numero: string;
  dni: string;
  verificadoSunat: boolean;
  razonSocial?: string;
  situacion?: string;
  aviso?: string;
}

export interface ConsultaDni {
  ok: boolean;
  errores: string[];
  fuente?: FuenteIdentidad;
  aviso?: string;
  discrepancia?: DiscrepanciaIdentidad;
  /** Si se consultó un RUC 10: datos de SUNAT y DNI extraído (el cliente se unifica por ese DNI). */
  ruc?: DatosRuc;
  persona?: {
    dni: string;
    nombreCompleto: string;
    nombres: string;
    apellidos: string;
    caducidad: string | null;
    nacimiento: string | null;
  };
  cliente?: ResumenCliente & { prestamos: { codigo: string; capital: number; estado: string; agencia: string }[] };
}

/** Consulta el DNI en RENIEC (API Decolecta; padrón local solo si la API falla) y la situación del cliente. */
export async function consultarDni(documento: string, forzarRespaldo = false, tipo: "DNI" | "RUC" = "DNI"): Promise<ConsultaDni> {
  const s = await exigir("asesor", true);
  if (typeof s === "string") return { ok: false, errores: [s] };
  documento = documento.trim();
  let dni = documento;
  let ruc: DatosRuc | undefined;
  if (tipo === "RUC") {
    // RUC 10 = persona natural: se valida en SUNAT y se extrae el DNI (8 dígitos centrales), que identifica al cliente.
    const v = validarRuc(documento);
    if ("error" in v) return { ok: false, errores: [v.error] };
    const sunat = await consultarSunat(documento, { forzarRespaldo });
    if (sunat.estado === "no_encontrado") return { ok: false, errores: [`El RUC ${documento} no figura en SUNAT.`] };
    dni = v.dni;
    ruc = sunat.estado === "encontrado"
      ? { numero: documento, dni, verificadoSunat: true, razonSocial: sunat.razonSocial, situacion: sunat.situacion }
      : { numero: documento, dni, verificadoSunat: false, aviso: sunat.aviso };
  } else if (!DNI_VALIDO.test(dni)) return { ok: false, errores: ["El DNI debe tener exactamente 8 dígitos."] };
  const sql = db();
  const r = await consultarReniec(sql, dni, { forzarRespaldo });
  if (r.estado === "no_encontrado")
    return {
      ok: false,
      fuente: r.fuente,
      aviso: r.aviso,
      ruc,
      errores: [
        (ruc ? `DNI ${dni} (extraído del RUC): ` : "") +
          (r.fuente === "reniec" ? "El DNI no figura en RENIEC." : "El DNI no figura en el padrón local de respaldo."),
      ],
    };
  const persona = r.persona;
  const errores: string[] = [];
  let discrepancia: DiscrepanciaIdentidad | undefined;
  if (persona.fallecido) errores.push("RENIEC registra a la persona como FALLECIDA: no se puede otorgar el préstamo.");
  if (ruc?.razonSocial && !mismoTitular(ruc.razonSocial, nombreCompleto(persona)))
    errores.push(`El titular del RUC en SUNAT (${ruc.razonSocial}) no coincide con el DNI en RENIEC (${nombreCompleto(persona)}).`);
  if (r.fuente === "local") errores.push(...verificarIdentidad(persona, s.hoy).filter((e) => !/FALLECID/i.test(e)));
  if (r.fuente === "reniec") {
    const enPadron = await buscarPersona(sql, dni);
    const disc = detectarDiscrepanciaPadron(persona, enPadron);
    if (disc) {
      discrepancia = disc;
      errores.push(
        `Discrepancia de identidad para DNI ${dni}: RENIEC (Decolecta) devuelve "${disc.reniec}", pero el padrón local registra "${disc.padron}". Operación bloqueada.`,
      );
    }
  }
  const { prestamos, resumen } = await resumenClientePorDni(sql, dni, s.hoy);
  const [previo] = await sql`select nombres, apellido_paterno, apellido_materno from clientes where dni = ${dni}`;
  if (previo) {
    const discCli = detectarDiscrepanciaPadron(persona, previo as unknown as PersonaReniec);
    if (discCli && !discrepancia) {
      discrepancia = discCli;
      errores.push(`El nombre según ${r.fuente === "reniec" ? "RENIEC" : "el padrón"} no coincide con el del cliente registrado (${discCli.padron}): verifique la identidad.`);
    }
  }
  if (resumen.estado === "moroso") errores.push("El cliente es MOROSO: no puede recibir otro préstamo.");
  if (resumen.estado === "extrajudicial") errores.push("El cliente está en cobranza EXTRAJUDICIAL: no puede recibir otro préstamo.");
  if (resumen.cupoDisponible <= 0) errores.push("El cliente ya tiene S/ 10 000 de capital vigente: no tiene cupo.");
  const c = await cookies();
  if (discrepancia || errores.length > 0) {
    c.delete(COOKIE_RENIEC);
  } else {
    // Se guarda la identidad consultada (firmada) para no volver a consultar la API al registrar.
    c.set(COOKIE_RENIEC, firmarDatos({ persona, fuente: r.fuente, aviso: r.aviso, ruc: ruc?.numero } satisfies IdentidadFirmada, 60 * 30), {
      path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 30,
    });
  }
  return {
    ok: errores.length === 0,
    errores,
    fuente: r.fuente,
    aviso: r.aviso,
    discrepancia,
    ruc,
    persona: {
      dni,
      nombreCompleto: nombreCompleto(persona),
      nombres: persona.nombres,
      apellidos: `${persona.apellido_paterno} ${persona.apellido_materno}`,
      caducidad: persona.fecha_caducidad,
      nacimiento: persona.fecha_nacimiento ?? null,
    },
    cliente: {
      ...resumen,
      prestamos: prestamos.map((p) => ({ codigo: p.codigo, capital: p.capital, estado: p.ev.estado, agencia: p.agencia })),
    },
  };
}

// ---------------- Préstamos y pagos ----------------

export async function crearPrestamo(_: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const s = await exigir("asesor", true);
  if (typeof s === "string") return { errores: [s] };
  const tipo = String(formData.get("tipo_documento"));
  if (tipo !== "DNI" && tipo !== "RUC") return { errores: ["Documento rechazado: solo se presta a nacionales (peruanos) con DNI vigente o RUC 10 (persona natural). No se acepta carné de extranjería, pasaporte ni extranjeros no domiciliados."] };
  const documento = String(formData.get("documento") ?? "").trim();
  let dni = documento;
  if (tipo === "RUC") {
    const v = validarRuc(documento);
    if ("error" in v) return { errores: [v.error] };
    dni = v.dni; // el cliente se unifica por el DNI contenido en el RUC 10 (mismo cupo y mismos bloqueos)
  } else if (!DNI_VALIDO.test(dni)) return { errores: ["El DNI debe tener exactamente 8 dígitos."] };
  const id_ = leerDatos<IdentidadFirmada>((await cookies()).get(COOKIE_RENIEC)?.value);
  if (!id_ || id_.persona.dni !== dni || (tipo === "RUC" && id_.ruc !== documento))
    return { errores: [tipo === "RUC" ? "Consulte el RUC en SUNAT/RENIEC antes de registrar el préstamo." : "Consulte el DNI en RENIEC antes de registrar el préstamo."] };
  const textoMonto = String(formData.get("monto") ?? "").trim();
  if (textoMonto === "") return { errores: ["Ingrese el monto del préstamo."] };
  if (!/^\d+([.,]\d{1,2})?$/.test(textoMonto))
    return { errores: ["Monto no válido: use un número positivo con máximo 2 decimales (S/ 0.01)."] };
  if (formData.get("verificado") !== "on")
    return { errores: ["Confirme que verificó el DNI físico del cliente y que el nombre coincide exactamente."] };
  const persona = { ...id_.persona };
  if (id_.fuente === "reniec") {
    // La API devuelve solo los nombres: la fecha de nacimiento y la caducidad se toman del DNI físico.
    persona.fecha_nacimiento = leerFecha(formData.get("fecha_nacimiento"));
    persona.fecha_caducidad = formData.get("no_caduca") === "on" ? null : leerFecha(formData.get("fecha_caducidad"));
    const err: string[] = [];
    if (!persona.fecha_nacimiento) err.push("Ingrese la fecha de nacimiento del DNI (dd/mm/aaaa).");
    if (formData.get("no_caduca") !== "on" && !persona.fecha_caducidad) err.push("Ingrese la fecha de caducidad del DNI (dd/mm/aaaa) o marque «No caduca».");
    if (err.length) return { errores: err };
  }
  const fecha = leerFecha(formData.get("fecha")) ?? s.hoy;
  let id: number;
  try {
    id = await otorgarPrestamo(db(), {
      dni,
      monto: montoEstricto(formData.get("monto")),
      plazo: Number(formData.get("plazo")),
      fecha,
      telefono: String(formData.get("telefono") ?? "").trim(),
      direccion: String(formData.get("direccion") ?? "").trim(),
      usuarioId: s.usuario.id,
      agenciaId: s.usuario.agencia_id!,
      cajaId: s.caja!.id,
      persona: { ...persona, fuente: id_.fuente },
    }, s.hoy);
  } catch (e) {
    return { errores: mensajeError(e) };
  }
  (await cookies()).delete(COOKIE_RENIEC);
  revalidatePath("/");
  redirect(`/prestamos/${id}?nuevo=1`);
}

export async function pagar(_: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const s = await exigir("asesor", true);
  if (typeof s === "string") return { errores: [s] };
  const medio = String(formData.get("medio")) as MedioPago;
  if (!MEDIOS_REGISTRO_DIRECTO.includes(medio)) return { errores: ["Aquí solo se registra efectivo, Yape o transferencia: los pagos con Mercado Pago se registran solos al volver aprobados del checkout."] };
  // La agencia que cobra es la de la caja abierta del asesor.
  // La agencia que cobra es SIEMPRE la de la sesión del asesor (su caja abierta): no se elige en el formulario.
  const agenciaId = s.caja!.agencia_id;
  if (agenciaId !== s.usuario.agencia_id) return { errores: ["Solo puede cobrar en su propia agencia, con su caja abierta."] };
  const errMonto = validarTextoMonto(String(formData.get("monto") ?? ""), medio);
  if (errMonto.length) return { errores: errMonto };
  const prestamoId = Number(formData.get("prestamo"));
  let id: number;
  try {
    id = await registrarPago(db(), {
      prestamoId,
      monto: montoEstricto(formData.get("monto")),
      medio,
      nroOperacion: String(formData.get("nro_operacion") ?? ""),
      bancoOrigen: String(formData.get("banco_origen") ?? ""),
      usuarioId: s.usuario.id,
      agenciaId,
      cajaId: s.caja!.id,
    }, s.hoy);
  } catch (e) {
    return { errores: mensajeError(e) };
  }
  revalidatePath("/");
  redirect(`/comprobantes/${id}?nuevo=1`);
}

// ---------------- Caja ----------------

export async function abrirCajaAccion(_: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const s = await exigir("asesor");
  if (typeof s === "string") return { errores: [s] };
  const [u] = await db()`select clave_hash from usuarios where id = ${s.usuario.id}`;
  if (!verificarClave(String(formData.get("clave") ?? ""), u?.clave_hash)) return { errores: ["Clave del asesor incorrecta."] };
  const [ag] = await db()`select serie from agencias where id = ${s.usuario.agencia_id}`;
  try {
    await abrirCaja(db(), {
      agenciaId: s.usuario.agencia_id!,
      serie: ag.serie,
      usuarioId: s.usuario.id,
      fecha: s.hoy,
      codigo: String(formData.get("codigo") ?? ""),
      saldoInicial: montoEstricto(formData.get("saldo_inicial")),
    });
  } catch (e) {
    return { errores: mensajeError(e) };
  }
  revalidatePath("/", "layout");
  redirect("/caja?abierta=1");
}

export async function remesaAccion(_: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const s = await exigir("asesor", true);
  if (typeof s === "string") return { errores: [s] };
  const tipo = String(formData.get("tipo")) === "remesa_salida" ? "remesa_salida" : "remesa_ingreso";
  try {
    await registrarRemesa(db(), {
      cajaId: s.caja!.id,
      agenciaId: s.usuario.agencia_id!,
      hoy: s.hoy,
      tipo,
      monto: montoEstricto(formData.get("monto")),
      codigo: String(formData.get("codigo") ?? ""),
    });
  } catch (e) {
    return { errores: mensajeError(e) };
  }
  revalidatePath("/caja");
  return { errores: [], ok: tipo === "remesa_ingreso" ? "Remesa recibida y sumada a la caja." : "Remesa enviada a bóveda y descontada de la caja." };
}

export async function cerrarCajaAccion(_: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const s = await exigir("asesor");
  if (typeof s === "string") return { errores: [s] };
  const cajaId = Number(formData.get("caja"));
  if (cajaId !== s.caja?.id && cajaId !== s.cajaPendiente?.id) return { errores: ["Caja no válida."] };
  const denominaciones: Record<string, number> = {};
  let declarado = 0;
  for (const v of DENOMINACIONES) {
    const n = Number(formData.get(`den_${v}`) || 0);
    if (!Number.isInteger(n) || n < 0) return { errores: [`Cantidad inválida para S/ ${v.toFixed(2)}.`] };
    if (n) denominaciones[v.toFixed(2)] = n;
    declarado += n * Math.round(v * 100);
  }
  try {
    await cerrarCaja(db(), { cajaId, agenciaId: s.usuario.agencia_id!, declarado, denominaciones, observacion: String(formData.get("observacion") ?? "") });
  } catch (e) {
    return { errores: mensajeError(e) };
  }
  revalidatePath("/", "layout");
  redirect(`/caja?cerrada=${cajaId}`);
}

// ---------------- Padrón local (respaldo) y demo ----------------

export async function agregarPersonaPadron(_: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const s = await exigir("asesor", true);
  if (typeof s === "string") return { errores: [s] };
  const g = (k: string) => String(formData.get(k) ?? "").trim().replace(/\s+/g, " ").toUpperCase();
  const dni = g("dni");
  if (!DNI_VALIDO.test(dni)) return { errores: ["El DNI debe tener 8 dígitos."] };
  if (!g("nombres") || !g("apellido_paterno") || !g("apellido_materno"))
    return { errores: ["Complete nombres y ambos apellidos tal como figuran en el DNI."] };
  const nac = leerFecha(formData.get("fecha_nacimiento"));
  if (!nac) return { errores: ["Ingrese la fecha de nacimiento (dd/mm/aaaa)."] };
  const cadTxt = String(formData.get("fecha_caducidad") ?? "").trim();
  const cad = cadTxt ? leerFecha(cadTxt) : null;
  if (cadTxt && !cad) return { errores: ["Fecha de caducidad inválida (dd/mm/aaaa)."] };
  try {
    await db()`
      insert into padron_reniec (dni, nombres, apellido_paterno, apellido_materno, fecha_nacimiento, fecha_caducidad, fallecido)
      values (${dni}, ${g("nombres")}, ${g("apellido_paterno")}, ${g("apellido_materno")}, ${nac}, ${cad}, ${formData.get("fallecido") === "on"})`;
  } catch (e) {
    const m = mensajeError(e);
    return { errores: m[0] === "El registro ya existe." ? [`El DNI ${dni} ya está en el padrón.`] : m };
  }
  revalidatePath("/padron");
  return { errores: [] };
}

export async function reiniciarDemo(formData: FormData) {
  const s = await leerSesion();
  if (!s) redirect("/login");
  if (formData.get("confirmar") !== "REINICIAR") redirect("/padron?reinicio=cancelado");
  await sembrar(db(), s.hoy);
  revalidatePath("/", "layout");
  redirect(s.usuario.rol === "gerente" ? "/gerente?reinicio=ok" : "/caja?reinicio=ok");
}
