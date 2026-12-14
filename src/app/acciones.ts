"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { esFechaValida, leerFecha, leerFechaNacimiento, sumarDias } from "@/lib/fechas";
import {
  aCentimos,
  coincideRepresentante,
  DNI_VALIDO,
  MEDIOS_REGISTRO_DIRECTO,
  mismoNombrePersona,
  nombreCompleto,
  validarEstadoEmpresaSunat,
  validarRuc,
  validarTextoMonto,
  verificarIdentidad,
  type MedioPago,
  type PersonaReniec,
  type RepresentanteLegal,
  type ResumenCliente,
} from "@/lib/negocio";
import { buscarPersona, mensajeError, otorgarPrestamo, registrarPago, resumenClientePorDni, resumenClientePorRuc, type DatosEmpresaPrestamo } from "@/lib/repositorio";
import { abrirCaja, asegurarCajaSimulada, cerrarCaja, cerrarCajasAlCambiarFecha, DENOMINACIONES, registrarRemesa } from "@/lib/caja";
import { consultarReniec, consultarSunat, detectarDiscrepanciaPadron, type DiscrepanciaIdentidad, type FuenteIdentidad, type FuenteRepresentantes } from "@/lib/reniec";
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
  const s = await leerSesion();
  if (!s || s.usuario.rol !== "gerente") redirect("/login");
  const v = String(formData.get("agencia") ?? "");
  const c = await cookies();
  if (v) c.set(COOKIE_AGENCIA, v, { path: "/", maxAge: UN_ANIO });
  else c.delete(COOKIE_AGENCIA);
  const volver = String(formData.get("volver") ?? "/gerente");
  redirect(volver.startsWith("/") && !volver.startsWith("//") ? volver : "/gerente");
}

// ---------------- RENIEC y SUNAT ----------------

interface IdentidadFirmada {
  persona: PersonaReniec;
  fuente: FuenteIdentidad;
  aviso?: string;
  ruc?: string;
  tipoRuc?: "10" | "20";
  representanteVerificado?: boolean;
  empresa?: DatosEmpresaPrestamo;
}

export interface DatosRuc {
  numero: string;
  tipo: "10" | "20";
  dni?: string;
  verificadoSunat: boolean;
  razonSocial?: string;
  estadoContribuyente?: string;
  condicionContribuyente?: string;
  situacion?: string;
  tipoContribuyente?: string;
  actividadEconomica?: string;
  direccion?: string;
  endpoint?: "ruc/full" | "ruc";
  camposApi?: string[];
  representantes?: RepresentanteLegal[];
  fuenteRepresentantes?: FuenteRepresentantes;
  representanteCoincidente?: RepresentanteLegal;
  aviso?: string;
}

export interface ConsultaEmpresaRuc20 {
  ok: boolean;
  errores: string[];
  ruc?: DatosRuc;
}

export interface ConsultaDni {
  ok: boolean;
  errores: string[];
  fuente?: FuenteIdentidad;
  aviso?: string;
  discrepancia?: DiscrepanciaIdentidad;
  /** Si se consultó un RUC 10 o RUC 20: datos de SUNAT y, para RUC 20, sus representantes legales. */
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

/** Consulta una empresa por RUC 20 en SUNAT (Decolecta + representantes legales) antes de validar el DNI del representante. */
export async function consultarEmpresaRuc20(documento: string, forzarRespaldo = false): Promise<ConsultaEmpresaRuc20> {
  const s = await exigir("asesor", true);
  if (typeof s === "string") return { ok: false, errores: [s] };
  documento = documento.trim();
  const v = validarRuc(documento);
  if ("error" in v) return { ok: false, errores: [v.error] };
  if (v.tipo !== "20") return { ok: false, errores: ["Ingrese un RUC 20 (empresa / persona jurídica) de 11 dígitos."] };
  const sunat = await consultarSunat(documento, { forzarRespaldo });
  if (sunat.estado === "no_encontrado") return { ok: false, errores: [`El RUC ${documento} no figura en SUNAT.`] };
  if (sunat.estado === "sin_verificar") {
    return {
      ok: false,
      ruc: { numero: documento, tipo: "20", verificadoSunat: false, aviso: sunat.aviso },
      errores: [
        `No se pudo verificar el RUC ${documento} en SUNAT en línea (${sunat.aviso}). Para RUC 20 es obligatorio validar en línea a la empresa y a su propietario/representante legal.`,
      ],
    };
  }
  const ruc: DatosRuc = {
    numero: documento,
    tipo: "20",
    verificadoSunat: true,
    razonSocial: sunat.razonSocial,
    estadoContribuyente: sunat.estadoContribuyente,
    condicionContribuyente: sunat.condicionContribuyente,
    situacion: sunat.situacion,
    tipoContribuyente: sunat.tipoContribuyente,
    actividadEconomica: sunat.actividadEconomica,
    direccion: sunat.direccion,
    endpoint: sunat.endpoint,
    camposApi: sunat.camposApi,
    representantes: sunat.representantes,
    fuenteRepresentantes: sunat.fuenteRepresentantes,
  };
  const errores = validarEstadoEmpresaSunat(sunat.estadoContribuyente, sunat.condicionContribuyente);
  if (sunat.representantes.length === 0) {
    errores.push(
      `No se encontró propietario ni representante legal verificable en SUNAT para ${sunat.razonSocial} (RUC ${documento}). Por seguridad no se puede continuar sin acreditar oficialmente al titular.`,
    );
  }
  return { ok: errores.length === 0, errores, ruc };
}

/** Consulta el DNI (o RUC 10 / RUC 20 + DNI del representante) en SUNAT/RENIEC y la situación del cliente. */
export async function consultarDni(
  documento: string,
  forzarRespaldo = false,
  tipo: "DNI" | "RUC" | "RUC20" = "DNI",
  dniRepresentante = "",
): Promise<ConsultaDni> {
  const s = await exigir("asesor", true);
  if (typeof s === "string") return { ok: false, errores: [s] };
  documento = documento.trim();
  dniRepresentante = dniRepresentante.trim();
  let dni = documento;
  let ruc: DatosRuc | undefined;
  const erroresPrevios: string[] = [];

  if (tipo === "RUC" || tipo === "RUC20") {
    const v = validarRuc(documento);
    if ("error" in v) return { ok: false, errores: [v.error] };
    if (v.tipo === "10") {
      if (tipo === "RUC20") return { ok: false, errores: ["El número ingresado corresponde a un RUC 10 (persona natural), no a un RUC 20 (empresa)."] };
      // RUC 10 = persona natural: se valida en SUNAT (fail-closed, solo ACTIVO + HABIDO) y se extrae el DNI (8 dígitos centrales).
      const sunat = await consultarSunat(documento, { forzarRespaldo });
      if (sunat.estado === "no_encontrado") return { ok: false, errores: [`El RUC ${documento} no figura en SUNAT.`] };
      if (sunat.estado === "sin_verificar") {
        return {
          ok: false,
          ruc: { numero: documento, tipo: "10", dni: v.dni, verificadoSunat: false, aviso: sunat.aviso },
          errores: [
            `No se pudo verificar el RUC ${documento} en SUNAT en línea (${sunat.aviso}). Por seguridad no se otorga préstamo con RUC sin validar estado ACTIVO y condición HABIDO.`,
          ],
        };
      }
      dni = v.dni;
      ruc = {
        numero: documento,
        tipo: "10",
        dni,
        verificadoSunat: true,
        razonSocial: sunat.razonSocial,
        estadoContribuyente: sunat.estadoContribuyente,
        condicionContribuyente: sunat.condicionContribuyente,
        situacion: sunat.situacion,
        endpoint: sunat.endpoint,
        camposApi: sunat.camposApi,
      };
      erroresPrevios.push(...validarEstadoEmpresaSunat(sunat.estadoContribuyente, sunat.condicionContribuyente));
    } else {
      // RUC 20 = empresa: requiere validar empresa en SUNAT, propietario/representante legal y coincidencia con su DNI en RENIEC.
      if (!DNI_VALIDO.test(dniRepresentante)) {
        return { ok: false, errores: ["Ingrese el DNI de 8 dígitos del propietario o representante legal de la empresa."] };
      }
      const sunat = await consultarSunat(documento, { forzarRespaldo });
      if (sunat.estado === "no_encontrado") return { ok: false, errores: [`El RUC ${documento} no figura en SUNAT.`] };
      if (sunat.estado === "sin_verificar") {
        return {
          ok: false,
          ruc: { numero: documento, tipo: "20", dni: dniRepresentante, verificadoSunat: false, aviso: sunat.aviso },
          errores: [
            `No se pudo verificar el RUC ${documento} en SUNAT en línea (${sunat.aviso}). Para RUC 20 es obligatorio validar en línea a la empresa y a su propietario/representante legal.`,
          ],
        };
      }
      dni = dniRepresentante;
      ruc = {
        numero: documento,
        tipo: "20",
        dni,
        verificadoSunat: true,
        razonSocial: sunat.razonSocial,
        estadoContribuyente: sunat.estadoContribuyente,
        condicionContribuyente: sunat.condicionContribuyente,
        situacion: sunat.situacion,
        tipoContribuyente: sunat.tipoContribuyente,
        actividadEconomica: sunat.actividadEconomica,
        direccion: sunat.direccion,
        endpoint: sunat.endpoint,
        camposApi: sunat.camposApi,
        representantes: sunat.representantes,
        fuenteRepresentantes: sunat.fuenteRepresentantes,
      };
      erroresPrevios.push(...validarEstadoEmpresaSunat(sunat.estadoContribuyente, sunat.condicionContribuyente));
      if (sunat.representantes.length === 0) {
        erroresPrevios.push(
          `No se encontró propietario ni representante legal verificable en SUNAT para ${sunat.razonSocial} (RUC ${documento}). Por seguridad no se puede aprobar el préstamo sin validar oficialmente al representante.`,
        );
      }
    }
  } else if (!DNI_VALIDO.test(dni)) {
    return { ok: false, errores: ["El DNI debe tener exactamente 8 dígitos."] };
  }

  const sql = db();
  const r = await consultarReniec(sql, dni, { forzarRespaldo });
  if (r.estado === "no_encontrado")
    return {
      ok: false,
      fuente: r.fuente,
      aviso: r.aviso,
      ruc,
      errores: [
        ...erroresPrevios,
        (ruc ? (ruc.tipo === "20" ? `DNI ${dni} (representante legal): ` : `DNI ${dni} (extraído del RUC): `) : "") +
          (r.fuente === "reniec" ? "El DNI no figura en RENIEC." : "El DNI no figura en el padrón local de respaldo."),
      ],
    };
  const persona = r.persona;
  const errores: string[] = [...erroresPrevios];
  let discrepancia: DiscrepanciaIdentidad | undefined;
  if (persona.fallecido) errores.push("RENIEC registra a la persona como FALLECIDA: no se puede otorgar el préstamo.");
  if (ruc?.tipo === "10" && ruc.razonSocial && !mismoNombrePersona(ruc.razonSocial, nombreCompleto(persona))) {
    errores.push(`El titular del RUC en SUNAT (${ruc.razonSocial}) no coincide con el DNI en RENIEC (${nombreCompleto(persona)}).`);
  }
  if (ruc?.tipo === "20" && ruc.representantes && ruc.representantes.length > 0) {
    const coincidente = ruc.representantes.find((rep) => coincideRepresentante(rep, dni, nombreCompleto(persona)));
    if (coincidente) {
      ruc.representanteCoincidente = coincidente;
    } else {
      const registrados = ruc.representantes
        .slice(0, 5)
        .map((rep) => `${rep.nombre} (${rep.cargo})`)
        .join("; ");
      errores.push(
        `El DNI ${dni} (${nombreCompleto(persona)}) no corresponde al propietario ni a ningún representante legal registrado de ${ruc.razonSocial} (RUC ${ruc.numero}). Representante(s) registrado(s): ${registrados}.`,
      );
    }
  }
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
  const esEmpresa = ruc?.tipo === "20";
  const { prestamos, resumen } = ruc && ruc.tipo === "20"
    ? await resumenClientePorRuc(sql, ruc.numero, s.hoy)
    : await resumenClientePorDni(sql, dni, s.hoy);
  if (!esEmpresa) {
    const [previo] = await sql`select nombres, apellido_paterno, apellido_materno from clientes where dni = ${dni} and coalesce(tipo_cliente, 'natural') = 'natural'`;
    if (previo) {
      const discCli = detectarDiscrepanciaPadron(persona, previo as unknown as PersonaReniec);
      if (discCli && !discrepancia) {
        discrepancia = discCli;
        errores.push(`El nombre según ${r.fuente === "reniec" ? "RENIEC" : "el padrón"} no coincide con el del cliente registrado (${discCli.padron}): verifique la identidad.`);
      }
    }
  }
  const sujeto = esEmpresa ? "La empresa" : "El cliente";
  if (resumen.estado === "moroso") errores.push(`${sujeto} es MOROSO: no puede recibir otro préstamo.`);
  if (resumen.estado === "extrajudicial") errores.push(`${sujeto} está en cobranza EXTRAJUDICIAL: no puede recibir otro préstamo.`);
  if (resumen.cupoDisponible <= 0) errores.push(`${sujeto} ya tiene S/ 10 000 de capital vigente: no tiene cupo.`);
  const c = await cookies();
  if (discrepancia || errores.length > 0) {
    c.delete(COOKIE_RENIEC);
  } else {
    // Se guarda la identidad consultada (firmada) para no volver a consultar la API al registrar.
    const empresaFirmada: DatosEmpresaPrestamo | undefined =
      esEmpresa && ruc?.razonSocial
        ? {
            ruc: ruc.numero,
            razonSocial: ruc.razonSocial,
            direccion: ruc.direccion,
            representanteCargo: ruc.representanteCoincidente?.cargo,
          }
        : undefined;
    c.set(
      COOKIE_RENIEC,
      firmarDatos(
        {
          persona,
          fuente: r.fuente,
          aviso: r.aviso,
          ruc: ruc?.numero,
          tipoRuc: ruc?.tipo,
          representanteVerificado: esEmpresa ? Boolean(ruc?.representanteCoincidente) : undefined,
          empresa: empresaFirmada,
        } satisfies IdentidadFirmada,
        60 * 30,
      ),
      {
        path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 30,
      },
    );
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
  if (tipo !== "DNI" && tipo !== "RUC" && tipo !== "RUC20") {
    return {
      errores: [
        "Documento rechazado: solo se presta a nacionales (peruanos) con DNI vigente, RUC 10 (persona natural) o RUC 20 (empresa acreditando al propietario/representante legal con DNI). No se acepta carné de extranjería ni pasaporte.",
      ],
    };
  }
  const documento = String(formData.get("documento") ?? "").trim();
  let dni = documento;
  if (tipo === "RUC") {
    const v = validarRuc(documento);
    if ("error" in v) return { errores: [v.error] };
    if (v.tipo !== "10") return { errores: ["Seleccione RUC 20 (empresa) y valide el DNI del propietario o representante legal."] };
    dni = v.dni; // el cliente se unifica por el DNI contenido en el RUC 10 (mismo cupo y mismos bloqueos)
  } else if (tipo === "RUC20") {
    const v = validarRuc(documento);
    if ("error" in v) return { errores: [v.error] };
    if (v.tipo !== "20") return { errores: ["El número ingresado no corresponde a un RUC 20 (empresa)."] };
    dni = String(formData.get("dni_representante") ?? "").trim();
    if (!DNI_VALIDO.test(dni)) return { errores: ["Ingrese el DNI de 8 dígitos del propietario o representante legal."] };
  } else if (!DNI_VALIDO.test(dni)) {
    return { errores: ["El DNI debe tener exactamente 8 dígitos."] };
  }
  const id_ = leerDatos<IdentidadFirmada>((await cookies()).get(COOKIE_RENIEC)?.value);
  const ruc20Valido =
    tipo !== "RUC20" ||
    (id_?.ruc === documento && id_?.tipoRuc === "20" && id_?.representanteVerificado === true && Boolean(id_?.empresa));
  if (!id_ || id_.persona.dni !== dni || (tipo === "RUC" && id_.ruc !== documento) || !ruc20Valido)
    return {
      errores: [
        tipo === "RUC20"
          ? "Consulte el RUC 20 en SUNAT y valide que el DNI del propietario/representante legal coincida antes de registrar el préstamo."
          : tipo === "RUC"
            ? "Consulte el RUC en SUNAT/RENIEC antes de registrar el préstamo."
            : "Consulte el DNI en RENIEC antes de registrar el préstamo.",
      ],
    };
  const textoMonto = String(formData.get("monto") ?? "").trim();
  if (textoMonto === "") return { errores: ["Ingrese el monto del préstamo."] };
  if (!/^\d+([.,]\d{1,2})?$/.test(textoMonto))
    return { errores: ["Monto no válido: use un número positivo con máximo 2 decimales (S/ 0.01)."] };
  if (formData.get("verificado") !== "on")
    return { errores: ["Confirme que verificó el DNI físico del cliente y que el nombre coincide exactamente."] };
  const persona = { ...id_.persona };
  if (id_.fuente === "reniec") {
    // La API devuelve solo los nombres: la fecha de nacimiento y la caducidad se toman del DNI físico.
    persona.fecha_nacimiento = leerFechaNacimiento(formData.get("fecha_nacimiento"));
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
      direccion: String(formData.get("direccion") ?? "").trim() || (tipo === "RUC20" ? id_.empresa?.direccion ?? "" : ""),
      usuarioId: s.usuario.id,
      agenciaId: s.usuario.agencia_id!,
      cajaId: s.caja!.id,
      persona: { ...persona, fuente: id_.fuente },
      empresa: tipo === "RUC20" ? id_.empresa : undefined,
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
  if (!MEDIOS_REGISTRO_DIRECTO.includes(medio)) return { errores: ["Medio de pago no válido: use efectivo, Yape o transferencia."] };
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
  const nac = leerFechaNacimiento(formData.get("fecha_nacimiento"));
  if (!nac) return { errores: ["Ingrese la fecha de nacimiento (dd/mm/aaaa)."] };
  if (nac > s.hoy) return { errores: ["La fecha de nacimiento no puede ser posterior a la fecha actual."] };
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
