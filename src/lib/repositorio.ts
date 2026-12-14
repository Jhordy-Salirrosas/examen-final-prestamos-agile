// Acceso a datos (Supabase Postgres) + operaciones transaccionales del negocio.
import type postgres from "postgres";
import type { Fecha } from "./fechas";
import {
  aCentimos,
  evaluarPrestamo,
  generarCronograma,
  nombreCompleto,
  redondeoEfectivo,
  resumirCliente,
  soles,
  validarPago,
  validarSolicitud,
  verificarIdentidad,
  type Centimos,
  type CuotaPlan,
  type Evaluacion,
  type MedioPago,
  type PagoHistorico,
  type PersonaReniec,
  type ResumenCliente,
} from "./negocio";
import { arqueoCaja, validarBancoOrigen, validarNroOperacion } from "./negocio";
import { exigirCajaAbierta, insertarMovimiento, movimientosCaja } from "./caja";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Q = postgres.Sql<any>;

export class ErrorNegocio extends Error {
  constructor(public errores: string[]) {
    super(errores.join(" "));
  }
}

export interface Agencia { id: number; nombre: string; serie: string }
export interface Usuario { id: number; nombre: string; rol: "asesor" | "gerente"; agencia_id: number | null; agencia: string | null; usuario: string | null }

export interface PagoFila {
  id: number;
  fecha: Fecha;
  monto: Centimos;
  redondeo: Centimos;
  monto_cuotas: Centimos;
  medio: MedioPago;
  nro_operacion: string | null;
  comprobante: string;
  agencia: string;
  agencia_id: number;
}

export interface PrestamoCompleto {
  id: number;
  codigo: string;
  fecha: Fecha;
  capital: Centimos;
  plazo: number;
  cuotaFija: Centimos;
  agenciaId: number;
  agencia: string;
  asesor: string;
  cliente: { id: number; dni: string; nombre: string; telefono: string | null };
  plan: CuotaPlan[];
  pagos: PagoFila[];
  ev: Evaluacion;
}

export const codigoPrestamo = (id: number) => `P-${String(id).padStart(5, "0")}`;

export async function listarAgencias(q: Q): Promise<Agencia[]> {
  return q<Agencia[]>`select id, nombre, serie from agencias order by id`;
}

export async function listarUsuarios(q: Q): Promise<Usuario[]> {
  return q<Usuario[]>`
    select u.id, u.nombre, u.rol, u.agencia_id, a.nombre as agencia, u.usuario
    from usuarios u left join agencias a on a.id = u.agencia_id order by u.id`;
}

interface FiltroCarga { prestamoId?: number; clienteId?: number; dni?: string }

/** Carga préstamos con su cronograma y pagos, y los evalúa a la fecha `hoy`. */
export async function cargarPrestamos(q: Q, hoy: Fecha, f: FiltroCarga = {}): Promise<PrestamoCompleto[]> {
  const cond = f.prestamoId
    ? q`where p.id = ${f.prestamoId}`
    : f.clienteId
      ? q`where p.cliente_id = ${f.clienteId}`
      : f.dni
        ? q`where c.dni = ${f.dni}`
        : q``;
  const filas = await q`
    select p.id, p.fecha, p.capital, p.plazo_meses, p.cuota_fija, p.agencia_id, a.nombre as agencia,
           u.nombre as asesor, c.id as cliente_id, c.dni, c.nombres, c.apellido_paterno, c.apellido_materno, c.telefono
    from prestamos p
    join clientes c on c.id = p.cliente_id
    join agencias a on a.id = p.agencia_id
    join usuarios u on u.id = p.usuario_id
    ${cond}
    order by p.id`;
  if (filas.length === 0) return [];
  const ids = filas.map((r) => Number(r.id));
  const [cuotas, pagos] = await Promise.all([
    q`select prestamo_id, numero, vencimiento, cuota, interes, amortizacion, saldo
      from cuotas where prestamo_id = any(${ids}) order by prestamo_id, numero`,
    q`select g.id, g.prestamo_id, g.fecha, g.monto, g.redondeo, g.monto_cuotas, g.medio, g.nro_operacion,
             g.comprobante, g.agencia_id, a.nombre as agencia
      from pagos g join agencias a on a.id = g.agencia_id
      where g.prestamo_id = any(${ids}) order by g.fecha, g.id`,
  ]);
  const planes = new Map<number, CuotaPlan[]>();
  for (const c of cuotas) {
    const k = Number(c.prestamo_id);
    if (!planes.has(k)) planes.set(k, []);
    planes.get(k)!.push({
      numero: c.numero,
      vencimiento: c.vencimiento,
      cuota: aCentimos(c.cuota),
      interes: aCentimos(c.interes),
      amortizacion: aCentimos(c.amortizacion),
      saldo: aCentimos(c.saldo),
    });
  }
  const pagosPor = new Map<number, PagoFila[]>();
  for (const g of pagos) {
    const k = Number(g.prestamo_id);
    if (!pagosPor.has(k)) pagosPor.set(k, []);
    pagosPor.get(k)!.push({
      id: Number(g.id),
      fecha: g.fecha,
      monto: aCentimos(g.monto),
      redondeo: aCentimos(g.redondeo),
      monto_cuotas: aCentimos(g.monto_cuotas),
      medio: g.medio,
      nro_operacion: g.nro_operacion,
      comprobante: g.comprobante,
      agencia: g.agencia,
      agencia_id: g.agencia_id,
    });
  }
  return filas.map((r) => {
    const id = Number(r.id);
    const plan = planes.get(id) ?? [];
    const pg = pagosPor.get(id) ?? [];
    return {
      id,
      codigo: codigoPrestamo(id),
      fecha: r.fecha,
      capital: aCentimos(r.capital),
      plazo: r.plazo_meses,
      cuotaFija: aCentimos(r.cuota_fija),
      agenciaId: r.agencia_id,
      agencia: r.agencia,
      asesor: r.asesor,
      cliente: {
        id: Number(r.cliente_id),
        dni: r.dni,
        nombre: nombreCompleto(r as unknown as PersonaReniec),
        telefono: r.telefono,
      },
      plan,
      pagos: pg,
      ev: evaluarPrestamo(plan, pg.map((p) => ({ id: p.id, fecha: p.fecha, monto: p.monto, redondeo: p.redondeo })), hoy),
    };
  });
}

export async function buscarPersona(q: Q, dni: string): Promise<PersonaReniec | null> {
  const [p] = await q<PersonaReniec[]>`
    select dni, nombres, apellido_paterno, apellido_materno, nacionalidad, fecha_caducidad, fecha_nacimiento, fallecido, fuente
    from padron_reniec where dni = ${dni}`;
  return p ?? null;
}

export async function resumenClientePorDni(q: Q, dni: string, hoy: Fecha) {
  const prestamos = await cargarPrestamos(q, hoy, { dni });
  return { prestamos, resumen: resumirCliente(prestamos) as ResumenCliente };
}

export interface DatosNuevoPrestamo {
  dni: string;
  monto: Centimos;
  plazo: number;
  fecha: Fecha;
  telefono?: string;
  direccion?: string;
  usuarioId: number;
  agenciaId: number;
  cajaId: number;
  /** Identidad verificada (RENIEC vía API o padrón local de respaldo) con las fechas del DNI físico. */
  persona: PersonaReniec & { fuente: "reniec" | "local" };
}

/** Otorga un préstamo validando identidad, morosidad y el tope de S/ 10 000 (transacción). */
export async function otorgarPrestamo(sql: Q, d: DatosNuevoPrestamo, hoy: Fecha): Promise<number> {
  return (await sql.begin(async (tx) => {
    const q = tx as unknown as Q;
    await exigirCajaAbierta(q, d.cajaId, d.agenciaId, hoy);
    const p = d.persona;
    if (p.dni !== d.dni) throw new ErrorNegocio(["El DNI no coincide con la consulta RENIEC."]);
    const errId = verificarIdentidad(p, hoy);
    if (errId.length) throw new ErrorNegocio(errId);
    if (p.fuente === "reniec") {
      const enPadron = await buscarPersona(q, d.dni);
      if (enPadron && nombreCompleto(enPadron).toUpperCase() !== nombreCompleto(p).toUpperCase()) {
        throw new ErrorNegocio([
          `Discrepancia de identidad para DNI ${d.dni}: RENIEC (Decolecta) devuelve "${nombreCompleto(p)}", pero el padrón local registra "${nombreCompleto(enPadron)}". Préstamo bloqueado.`,
        ]);
      }
    }
    const [previo] = await q`select nombres, apellido_paterno, apellido_materno from clientes where dni = ${d.dni}`;
    if (previo && nombreCompleto(previo as unknown as PersonaReniec) !== nombreCompleto(p))
      throw new ErrorNegocio([`El nombre según RENIEC (${nombreCompleto(p)}) no coincide con el del cliente registrado (${nombreCompleto(previo as unknown as PersonaReniec)}). Verifique la identidad antes de prestar.`]);
    // Réplica local de la identidad verificada (necesaria para el cliente y como respaldo).
    await q`
      insert into padron_reniec (dni, nombres, apellido_paterno, apellido_materno, fecha_nacimiento, fecha_caducidad, fallecido, fuente, consultado_en)
      values (${p.dni}, ${p.nombres}, ${p.apellido_paterno}, ${p.apellido_materno}, ${p.fecha_nacimiento ?? null}, ${p.fecha_caducidad},
              false, ${p.fuente}, ${p.fuente === "reniec" ? new Date() : null})
      on conflict (dni) do update set
        nombres = excluded.nombres, apellido_paterno = excluded.apellido_paterno, apellido_materno = excluded.apellido_materno,
        fecha_nacimiento = excluded.fecha_nacimiento, fecha_caducidad = excluded.fecha_caducidad,
        fuente = excluded.fuente, consultado_en = coalesce(excluded.consultado_en, padron_reniec.consultado_en)`;
    // El nombre se copia del padrón: nunca se digita (evita errores de tildes o letras).
    const [cli] = await q`
      insert into clientes (dni, nombres, apellido_paterno, apellido_materno, telefono, direccion)
      values (${p.dni}, ${p.nombres}, ${p.apellido_paterno}, ${p.apellido_materno}, ${d.telefono || null}, ${d.direccion || null})
      on conflict (dni) do update set
        nombres = excluded.nombres, apellido_paterno = excluded.apellido_paterno,
        apellido_materno = excluded.apellido_materno,
        telefono = coalesce(excluded.telefono, clientes.telefono),
        direccion = coalesce(excluded.direccion, clientes.direccion)
      returning id`;
    await q`select id from clientes where id = ${cli.id} for update`; // serializa préstamos del mismo cliente
    const previos = await cargarPrestamos(q, hoy, { clienteId: Number(cli.id) });
    const errores = validarSolicitud({ monto: d.monto, plazo: d.plazo, fecha: d.fecha }, resumirCliente(previos), hoy);
    if (errores.length) throw new ErrorNegocio(errores);
    const plan = generarCronograma(d.monto, d.plazo, d.fecha);
    const [pr] = await q`
      insert into prestamos (cliente_id, agencia_id, usuario_id, fecha, capital, plazo_meses, cuota_fija)
      values (${cli.id}, ${d.agenciaId}, ${d.usuarioId}, ${d.fecha}, ${d.monto / 100}, ${d.plazo}, ${plan[0].cuota / 100})
      returning id`;
    const filas = plan.map((c) => ({
      prestamo_id: pr.id,
      numero: c.numero,
      vencimiento: c.vencimiento,
      cuota: c.cuota / 100,
      interes: c.interes / 100,
      amortizacion: c.amortizacion / 100,
      saldo: c.saldo / 100,
    }));
    await q`insert into cuotas ${q(filas)}`;
    // Desembolso en efectivo desde la caja de la agencia.
    const efectivo = arqueoCaja(await movimientosCaja(q, [d.cajaId])).esperado;
    if (d.monto > efectivo)
      throw new ErrorNegocio([`Efectivo insuficiente en caja (${soles(efectivo)}) para desembolsar ${soles(d.monto)}: registre una remesa de bóveda en el módulo Caja.`]);
    await insertarMovimiento(q, { cajaId: d.cajaId, tipo: "desembolso", monto: d.monto, referencia: codigoPrestamo(Number(pr.id)), prestamoId: Number(pr.id) });
    return Number(pr.id);
  })) as number;
}

export interface DatosPago {
  prestamoId: number;
  monto: Centimos;
  medio: MedioPago;
  nroOperacion?: string;
  bancoOrigen?: string; // transferencia
  usuarioId: number;
  agenciaId: number;
  cajaId: number;
}

/** Calcula cómo se aplica un pago con fecha `hoy` y el detalle que se guarda para el comprobante. */
export function calcularPago(plan: CuotaPlan[], historico: PagoHistorico[], hoy: Fecha, monto: Centimos, medio: MedioPago = "efectivo") {
  const antes = evaluarPrestamo(plan, historico, hoy);
  const redondeo = medio === "efectivo" ? redondeoEfectivo(plan, historico, hoy, monto) : 0;
  const despues = evaluarPrestamo(plan, historico, hoy, monto, redondeo);
  const ap = despues.aplicaciones.get(-1)!;
  const detalle = {
    cuotas: ap.cuotas.map((c) => ({
      ...c,
      vencimiento: plan.find((x) => x.numero === c.numero)!.vencimiento,
      cuota: plan.find((x) => x.numero === c.numero)!.cuota,
    })),
    redondeo: ap.redondeo,
    mora: ap.mora,
    moraDetenidaHasta: ap.moraDetenidaHasta,
    deudaAntes: antes.totalCancelar,
    saldoDespues: despues.totalCancelar,
    estadoDespues: despues.estado,
    proximaCuota: despues.proximaCuota
      ? { numero: despues.proximaCuota.numero, vencimiento: despues.proximaCuota.vencimiento, pendiente: despues.proximaCuota.pendiente }
      : null,
  };
  return { antes, despues, ap, detalle };
}

/** Registra un pago en cualquier agencia: se aplica a la cuota más antigua pendiente. */
export async function registrarPago(sql: Q, d: DatosPago, hoy: Fecha): Promise<number> {
  return (await sql.begin(async (tx) => {
    const q = tx as unknown as Q;
    await exigirCajaAbierta(q, d.cajaId, d.agenciaId, hoy);
    const [bloqueo] = await q`select id from prestamos where id = ${d.prestamoId} for update`;
    if (!bloqueo) throw new ErrorNegocio(["El préstamo no existe."]);
    const errOp = [...validarNroOperacion(d.medio, d.nroOperacion ?? ""), ...validarBancoOrigen(d.medio, d.bancoOrigen ?? "")];
    if (errOp.length) throw new ErrorNegocio(errOp);
    const [reciente] = await q`
      select comprobante from pagos
      where prestamo_id = ${d.prestamoId} and monto = ${d.monto / 100} and medio = ${d.medio} and creado_en > now() - interval '20 seconds'`;
    if (reciente) throw new ErrorNegocio([`Este pago ya se registró hace unos segundos (comprobante ${reciente.comprobante}). Revise antes de volver a cobrar.`]);
    if (d.medio !== "efectivo") {
      const [dup] = await q`select comprobante from pagos where medio = ${d.medio} and upper(nro_operacion) = upper(${d.nroOperacion!.trim()})`;
      if (dup) throw new ErrorNegocio([`El N.° de operación ${d.nroOperacion!.trim()} ya fue registrado (comprobante ${dup.comprobante}).`]);
    }
    const [pr] = await cargarPrestamos(q, hoy, { prestamoId: d.prestamoId });
    const historico = pr.pagos.map((p) => ({ id: p.id, fecha: p.fecha, monto: p.monto, redondeo: p.redondeo }));
    if (pr.pagos.some((p) => p.fecha > hoy))
      throw new ErrorNegocio(["Hay pagos con fecha posterior a la fecha actual simulada: avance la fecha para registrar."]);
    if (hoy < pr.fecha) throw new ErrorNegocio(["La fecha actual es anterior al desembolso del préstamo."]);
    const errores = validarPago(pr.ev, d.monto, d.medio);
    if (errores.length) throw new ErrorNegocio(errores);
    const { ap, detalle: det } = calcularPago(pr.plan, historico, hoy, d.monto, d.medio);
    const detalle = d.medio === "transferencia" ? { ...det, bancoOrigen: d.bancoOrigen } : det;
    const [{ serie }] = await q`select serie from agencias where id = ${d.agenciaId}`;
    const [{ n }] = await q`select nextval('comprobante_seq') as n`;
    const comprobante = `${serie}-${String(n).padStart(8, "0")}`;
    const [pg] = await q`
      insert into pagos (prestamo_id, agencia_id, usuario_id, fecha, medio, nro_operacion, monto, monto_mora, redondeo, monto_cuotas, comprobante, detalle)
      values (${d.prestamoId}, ${d.agenciaId}, ${d.usuarioId}, ${hoy}, ${d.medio}, ${d.medio === "efectivo" ? null : d.nroOperacion!.trim()},
              ${d.monto / 100}, ${ap.mora / 100}, ${ap.redondeo / 100}, ${(d.monto - ap.mora + ap.redondeo) / 100}, ${comprobante}, ${q.json(detalle)})
      returning id`;
    await insertarMovimiento(q, { cajaId: d.cajaId, tipo: "cobro", monto: d.monto, medio: d.medio, referencia: comprobante, prestamoId: d.prestamoId, pagoId: Number(pg.id) });
    return Number(pg.id);
  })) as number;
}

export interface Comprobante {
  id: number;
  comprobante: string;
  fecha: Fecha;
  medio: MedioPago;
  nro_operacion: string | null;
  monto: Centimos;
  redondeo: Centimos;
  monto_cuotas: Centimos;
  agencia_pago: string;
  agencia_prestamo: string;
  usuario: string;
  prestamo_id: number;
  dni: string;
  cliente: string;
  capital: Centimos;
  plazo: number;
  detalle: {
    cuotas: { numero: number; monto: Centimos; completa: boolean; vencimiento: Fecha; cuota: Centimos }[];
    redondeo?: Centimos;
    mora?: Centimos; // parte del pago que cubrió mora (1 % diario)
    moraDetenidaHasta?: Fecha | null;
    deudaAntes: Centimos;
    saldoDespues: Centimos;
    estadoDespues: string;
    proximaCuota: { numero: number; vencimiento: Fecha; pendiente: Centimos } | null;
    bancoOrigen?: string; // transferencia: banco desde el que pagó el cliente
  };
  creado_en: string;
  /** Interés de cada cuota del cronograma y lo ya aplicado a cada cuota por pagos anteriores (desglose SUNAT). */
  interesPorCuota: Map<number, Centimos>;
  pagadoAntes: Map<number, Centimos>;
}

export async function obtenerComprobante(q: Q, id: number): Promise<Comprobante | null> {
  const [r] = await q`
    select g.id, g.comprobante, g.fecha, g.medio, g.nro_operacion, g.monto, g.redondeo, g.monto_cuotas, g.detalle,
           g.creado_en::text as creado_en,
           ap.nombre as agencia_pago, a.nombre as agencia_prestamo, u.nombre as usuario, p.id as prestamo_id,
           p.capital, p.plazo_meses, c.dni, c.nombres, c.apellido_paterno, c.apellido_materno
    from pagos g
    join prestamos p on p.id = g.prestamo_id
    join clientes c on c.id = p.cliente_id
    join agencias ap on ap.id = g.agencia_id
    join agencias a on a.id = p.agencia_id
    join usuarios u on u.id = g.usuario_id
    where g.id = ${id}`;
  if (!r) return null;
  const detalle = typeof r.detalle === "string" ? JSON.parse(r.detalle) : r.detalle;
  const interesPorCuota = new Map<number, Centimos>();
  for (const x of await q`select numero, interes from cuotas where prestamo_id = ${r.prestamo_id}`) interesPorCuota.set(Number(x.numero), aCentimos(x.interes));
  const pagadoAntes = new Map<number, Centimos>();
  for (const x of await q`select detalle from pagos where prestamo_id = ${r.prestamo_id} and id < ${r.id}`) {
    const dt = typeof x.detalle === "string" ? JSON.parse(x.detalle) : x.detalle;
    for (const c of dt?.cuotas ?? []) pagadoAntes.set(c.numero, (pagadoAntes.get(c.numero) ?? 0) + c.monto);
  }
  return {
    id: Number(r.id),
    comprobante: r.comprobante,
    fecha: r.fecha,
    medio: r.medio,
    nro_operacion: r.nro_operacion,
    monto: aCentimos(r.monto),
    redondeo: aCentimos(r.redondeo),
    monto_cuotas: aCentimos(r.monto_cuotas),
    agencia_pago: r.agencia_pago,
    agencia_prestamo: r.agencia_prestamo,
    usuario: r.usuario,
    prestamo_id: Number(r.prestamo_id),
    dni: r.dni,
    cliente: nombreCompleto(r as unknown as PersonaReniec),
    capital: aCentimos(r.capital),
    plazo: r.plazo_meses,
    detalle,
    creado_en: r.creado_en,
    interesPorCuota,
    pagadoAntes,
  };
}

export async function listarPadron(q: Q) {
  return q<(PersonaReniec & { fecha_nacimiento: Fecha | null; fuente: "local" | "reniec"; tiene_prestamos: boolean })[]>`
    select r.dni, r.nombres, r.apellido_paterno, r.apellido_materno, r.nacionalidad, r.fecha_caducidad,
           r.fallecido, r.fecha_nacimiento, r.fuente, exists(select 1 from clientes c where c.dni = r.dni) as tiene_prestamos
    from padron_reniec r order by r.apellido_paterno, r.apellido_materno, r.nombres`;
}

export function mensajeError(e: unknown): string[] {
  if (e instanceof ErrorNegocio) return e.errores;
  const m = e instanceof Error ? e.message : String(e);
  if (/duplicate key|unique/i.test(m)) return ["El registro ya existe."];
  console.error(e);
  return ["Error inesperado al guardar en la base de datos: " + m];
}

export { soles };
