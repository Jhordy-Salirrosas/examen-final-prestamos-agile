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

let esquemaEmpresaListo: Promise<void> | null = null;

/**
 * Asegura en caliente las columnas de empresa (RUC 20) y la secuencia independiente de facturas (`factura_seq`)
 * sobre bases ya desplegadas en Supabase sin perder datos.
 */
export async function asegurarEsquemaEmpresa(sql: Q): Promise<void> {
  if (!esquemaEmpresaListo) {
    esquemaEmpresaListo = (async () => {
      await sql`alter table clientes alter column dni drop not null`;
      await sql`alter table clientes add column if not exists tipo_cliente text not null default 'natural'`;
      await sql`alter table clientes add column if not exists ruc char(11)`;
      await sql`alter table clientes add column if not exists razon_social text`;
      await sql`alter table clientes add column if not exists representante_dni char(8)`;
      await sql`alter table clientes add column if not exists representante_nombre text`;
      await sql`alter table clientes add column if not exists representante_cargo text`;
      await sql`create unique index if not exists clientes_ruc_unico on clientes (ruc) where ruc is not null`;
      await sql`create sequence if not exists factura_seq start 1`;
    })().catch((e) => {
      esquemaEmpresaListo = null;
      throw e;
    });
  }
  await esquemaEmpresaListo;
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
  cliente: {
    id: number;
    tipo: "natural" | "empresa";
    dni: string | null;
    ruc: string | null;
    documento: string;
    tipoDocumento: "DNI" | "RUC";
    nombre: string;
    telefono: string | null;
    direccion: string | null;
    representante: { dni: string; nombre: string; cargo: string | null } | null;
  };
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

interface FiltroCarga { prestamoId?: number; clienteId?: number; dni?: string; ruc?: string }

/** Carga préstamos con su cronograma y pagos, y los evalúa a la fecha `hoy`. */
export async function cargarPrestamos(q: Q, hoy: Fecha, f: FiltroCarga = {}): Promise<PrestamoCompleto[]> {
  await asegurarEsquemaEmpresa(q);
  const cond = f.prestamoId
    ? q`where p.id = ${f.prestamoId}`
    : f.clienteId
      ? q`where p.cliente_id = ${f.clienteId}`
      : f.ruc
        ? q`where c.ruc = ${f.ruc}`
        : f.dni
          ? q`where c.dni = ${f.dni} and coalesce(c.tipo_cliente, 'natural') = 'natural'`
          : q``;
  const filas = await q`
    select p.id, p.fecha, p.capital, p.plazo_meses, p.cuota_fija, p.agencia_id, a.nombre as agencia,
           u.nombre as asesor, c.id as cliente_id, coalesce(c.tipo_cliente, 'natural') as tipo_cliente,
           c.dni, c.ruc, c.razon_social, c.nombres, c.apellido_paterno, c.apellido_materno,
           c.representante_dni, c.representante_nombre, c.representante_cargo, c.telefono, c.direccion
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
    const esEmpresa = r.tipo_cliente === "empresa" && Boolean(r.ruc);
    const dni = r.dni ? String(r.dni).trim() : null;
    const ruc = r.ruc ? String(r.ruc).trim() : null;
    const repDni = r.representante_dni ? String(r.representante_dni).trim() : null;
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
        tipo: esEmpresa ? "empresa" : "natural",
        dni,
        ruc,
        documento: esEmpresa ? ruc! : (dni ?? ""),
        tipoDocumento: esEmpresa ? "RUC" : "DNI",
        nombre: esEmpresa ? String(r.razon_social ?? r.nombres).trim() : nombreCompleto(r as unknown as PersonaReniec),
        telefono: r.telefono,
        direccion: r.direccion ?? null,
        representante:
          esEmpresa && repDni && r.representante_nombre
            ? { dni: repDni, nombre: String(r.representante_nombre).trim(), cargo: r.representante_cargo ? String(r.representante_cargo).trim() : null }
            : null,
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

export async function resumenClientePorRuc(q: Q, ruc: string, hoy: Fecha) {
  const prestamos = await cargarPrestamos(q, hoy, { ruc });
  return { prestamos, resumen: resumirCliente(prestamos) as ResumenCliente };
}

export interface DatosEmpresaPrestamo {
  ruc: string;
  razonSocial: string;
  direccion?: string;
  representanteCargo?: string;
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
  /** Identidad verificada en RENIEC (del cliente natural, o del representante legal en caso de RUC 20). */
  persona: PersonaReniec & { fuente: "reniec" | "local" };
  /** Si el titular/deudor es una empresa (RUC 20): datos fiscales SUNAT. El representante actúa por la empresa (LGS arts. 12-13). */
  empresa?: DatosEmpresaPrestamo;
}

/** Otorga un préstamo validando identidad, morosidad y el tope de S/ 10 000 (transacción). */
export async function otorgarPrestamo(sql: Q, d: DatosNuevoPrestamo, hoy: Fecha): Promise<number> {
  await asegurarEsquemaEmpresa(sql);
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
    // Réplica local de la identidad verificada en RENIEC (cliente natural o representante legal de la empresa).
    await q`
      insert into padron_reniec (dni, nombres, apellido_paterno, apellido_materno, fecha_nacimiento, fecha_caducidad, fallecido, fuente, consultado_en)
      values (${p.dni}, ${p.nombres}, ${p.apellido_paterno}, ${p.apellido_materno}, ${p.fecha_nacimiento ?? null}, ${p.fecha_caducidad},
              false, ${p.fuente}, ${p.fuente === "reniec" ? new Date() : null})
      on conflict (dni) do update set
        nombres = excluded.nombres, apellido_paterno = excluded.apellido_paterno, apellido_materno = excluded.apellido_materno,
        fecha_nacimiento = excluded.fecha_nacimiento, fecha_caducidad = excluded.fecha_caducidad,
        fuente = excluded.fuente, consultado_en = coalesce(excluded.consultado_en, padron_reniec.consultado_en)`;

    let clienteId: number;
    if (d.empresa) {
      // Titular/deudor: la empresa (RUC 20). El representante legal solo queda registrado para trazabilidad y firma.
      const dirEmpresa = (d.direccion || d.empresa.direccion || "").trim() || null;
      const repNombre = nombreCompleto(p);
      const repCargo = d.empresa.representanteCargo ?? null;
      const [existente] = await q`select id from clientes where ruc = ${d.empresa.ruc} for update`;
      if (existente) {
        clienteId = Number(existente.id);
        await q`
          update clientes set
            razon_social = ${d.empresa.razonSocial},
            nombres = ${d.empresa.razonSocial},
            representante_dni = ${p.dni},
            representante_nombre = ${repNombre},
            representante_cargo = ${repCargo},
            telefono = coalesce(${d.telefono || null}, telefono),
            direccion = coalesce(${dirEmpresa}, direccion)
          where id = ${clienteId}`;
      } else {
        const [nuevo] = await q`
          insert into clientes (
            tipo_cliente, dni, ruc, razon_social, nombres, apellido_paterno, apellido_materno,
            representante_dni, representante_nombre, representante_cargo, telefono, direccion
          )
          values (
            'empresa', null, ${d.empresa.ruc}, ${d.empresa.razonSocial}, ${d.empresa.razonSocial}, '', '',
            ${p.dni}, ${repNombre}, ${repCargo}, ${d.telefono || null}, ${dirEmpresa}
          )
          returning id`;
        clienteId = Number(nuevo.id);
      }
    } else {
      const [previo] = await q`select nombres, apellido_paterno, apellido_materno from clientes where dni = ${d.dni}`;
      if (previo && nombreCompleto(previo as unknown as PersonaReniec) !== nombreCompleto(p))
        throw new ErrorNegocio([`El nombre según RENIEC (${nombreCompleto(p)}) no coincide con el del cliente registrado (${nombreCompleto(previo as unknown as PersonaReniec)}). Verifique la identidad antes de prestar.`]);
      // El nombre se copia del padrón: nunca se digita (evita errores de tildes o letras).
      const [cli] = await q`
        insert into clientes (tipo_cliente, dni, nombres, apellido_paterno, apellido_materno, telefono, direccion)
        values ('natural', ${p.dni}, ${p.nombres}, ${p.apellido_paterno}, ${p.apellido_materno}, ${d.telefono || null}, ${d.direccion || null})
        on conflict (dni) do update set
          nombres = excluded.nombres, apellido_paterno = excluded.apellido_paterno,
          apellido_materno = excluded.apellido_materno,
          telefono = coalesce(excluded.telefono, clientes.telefono),
          direccion = coalesce(excluded.direccion, clientes.direccion)
        returning id`;
      clienteId = Number(cli.id);
      await q`select id from clientes where id = ${clienteId} for update`; // serializa préstamos del mismo cliente
    }

    const [reciente] = await q`
      select id from prestamos
      where cliente_id = ${clienteId} and capital = ${d.monto / 100} and plazo_meses = ${d.plazo} and fecha = ${d.fecha}
        and creado_en > now() - interval '20 seconds'`;
    if (reciente) {
      throw new ErrorNegocio([
        `Este préstamo ya se registró hace unos segundos (${codigoPrestamo(Number(reciente.id))}). Revise antes de volver a registrar.`,
      ]);
    }

    const previos = await cargarPrestamos(q, hoy, { clienteId });
    const errores = validarSolicitud({ monto: d.monto, plazo: d.plazo, fecha: d.fecha }, resumirCliente(previos), hoy);
    if (errores.length) throw new ErrorNegocio(errores);
    const plan = generarCronograma(d.monto, d.plazo, d.fecha);
    const [pr] = await q`
      insert into prestamos (cliente_id, agencia_id, usuario_id, fecha, capital, plazo_meses, cuota_fija)
      values (${clienteId}, ${d.agenciaId}, ${d.usuarioId}, ${d.fecha}, ${d.monto / 100}, ${d.plazo}, ${plan[0].cuota / 100})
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
  await asegurarEsquemaEmpresa(sql);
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
    const esEmpresa = pr.cliente.tipo === "empresa";
    // SUNAT: Factura Electrónica (serie F + secuencia propia) para RUC 20; Boleta (serie B) para DNI/RUC 10.
    const serieComprobante = esEmpresa ? String(serie).trim().replace(/^B/i, "F") : String(serie).trim();
    const [{ n }] = esEmpresa
      ? await q`select nextval('factura_seq') as n`
      : await q`select nextval('comprobante_seq') as n`;
    const comprobante = `${serieComprobante}-${String(n).padStart(8, "0")}`;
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
  tipo_cliente: "natural" | "empresa";
  dni: string | null;
  ruc: string | null;
  direccion_cliente: string | null;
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
  await asegurarEsquemaEmpresa(q);
  const [r] = await q`
    select g.id, g.comprobante, g.fecha, g.medio, g.nro_operacion, g.monto, g.redondeo, g.monto_cuotas, g.detalle,
           g.creado_en::text as creado_en,
           ap.nombre as agencia_pago, a.nombre as agencia_prestamo, u.nombre as usuario, p.id as prestamo_id,
           p.capital, p.plazo_meses, coalesce(c.tipo_cliente, 'natural') as tipo_cliente,
           c.dni, c.ruc, c.razon_social, c.direccion as direccion_cliente,
           c.nombres, c.apellido_paterno, c.apellido_materno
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
  const esEmpresa = r.tipo_cliente === "empresa" && Boolean(r.ruc);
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
    tipo_cliente: esEmpresa ? "empresa" : "natural",
    dni: r.dni ? String(r.dni).trim() : null,
    ruc: r.ruc ? String(r.ruc).trim() : null,
    direccion_cliente: r.direccion_cliente ? String(r.direccion_cliente).trim() : null,
    cliente: esEmpresa ? String(r.razon_social ?? r.nombres).trim() : nombreCompleto(r as unknown as PersonaReniec),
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
