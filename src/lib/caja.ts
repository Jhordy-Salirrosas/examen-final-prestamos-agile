// Caja de agencia (estilo Hermes): apertura con remesa de bóveda, movimientos del día y cierre con arqueo.
import type { Fecha } from "./fechas";
import { aCentimos, arqueoCaja, DENOMINACIONES_EFECTIVO, desglosarDenominaciones, soles, type Arqueo, type Centimos, type MedioPago, type MovimientoCaja, type TipoMovimiento } from "./negocio";
import { ErrorNegocio, type Q } from "./repositorio";

export interface Caja {
  id: number;
  agencia_id: number;
  agencia: string;
  serie: string;
  usuario_id: number;
  usuario: string;
  fecha: Fecha;
  codigo_remesa: string;
  saldo_inicial: Centimos;
  estado: "abierta" | "cerrada";
  abierta_en: string;
  cerrada_en: string | null;
  esperado: Centimos | null;
  declarado: Centimos | null;
  diferencia: Centimos | null;
  denominaciones: Record<string, number> | null;
  observacion: string | null;
}

export interface Movimiento extends MovimientoCaja {
  id: number;
  referencia: string | null;
  prestamo_id: number | null;
  pago_id: number | null;
  creado_en: string;
}

export const ETIQUETA_MOVIMIENTO: Record<TipoMovimiento, string> = {
  apertura: "Apertura (remesa de bóveda)",
  remesa_ingreso: "Remesa recibida de bóveda",
  remesa_salida: "Remesa enviada a bóveda",
  desembolso: "Desembolso de préstamo",
  cobro: "Cobro de cuota",
};

/** Denominaciones del arqueo en efectivo (soles, múltiplos de S/ 0.10; sin céntimos de 0.01). */
export const DENOMINACIONES = DENOMINACIONES_EFECTIVO;
export { desglosarDenominaciones };

const MONTO_REMESA: Record<number, number> = { 1: 5000, 2: 8000, 3: 5000, 4: 5000, 5: 5000 };

/** Precinto de seguridad Hermes asociado a una remesa (derivado del código de remesa). */
export function precintoHermes(codigoRemesa: string): string {
  const limpio = codigoRemesa.trim().toUpperCase();
  return limpio.startsWith("REM-") ? `HER-${limpio.slice(4)}` : `HER-${limpio}`;
}

/** Remesa de apertura que bóveda asigna a la agencia para el día (código, precinto Hermes y monto). */
export function remesaApertura(agenciaId: number, serie: string, fecha: Fecha) {
  const [a, m, d] = fecha.split("-");
  const codigo = `REM-${serie}-${d}${m}${a.slice(2)}`;
  return { codigo, precinto: precintoHermes(codigo), monto: Math.round((MONTO_REMESA[agenciaId] ?? 5000) * 100) };
}

export const CODIGO_REMESA = /^[A-Z0-9][A-Z0-9-]{3,24}$/;

const SELECT_CAJA = (q: Q) => q`
  select c.id, c.agencia_id, a.nombre as agencia, a.serie, c.usuario_id, u.nombre as usuario, c.fecha, c.codigo_remesa,
         c.saldo_inicial, c.estado, c.abierta_en, c.cerrada_en, c.esperado, c.declarado, c.diferencia,
         c.denominaciones, c.observacion
  from cajas c join agencias a on a.id = c.agencia_id join usuarios u on u.id = c.usuario_id`;

function aCaja(r: Record<string, unknown>): Caja {
  const n = (v: unknown) => (v === null || v === undefined ? null : aCentimos(String(v)));
  return {
    ...(r as unknown as Caja),
    id: Number(r.id),
    saldo_inicial: aCentimos(String(r.saldo_inicial)),
    esperado: n(r.esperado),
    declarado: n(r.declarado),
    diferencia: n(r.diferencia),
    abierta_en: String(r.abierta_en),
    cerrada_en: r.cerrada_en ? String(r.cerrada_en) : null,
  };
}

export async function cajaDelDia(q: Q, agenciaId: number, fecha: Fecha): Promise<Caja | null> {
  const [r] = await q`${SELECT_CAJA(q)} where c.agencia_id = ${agenciaId} and c.fecha = ${fecha}`;
  return r ? aCaja(r) : null;
}

/** Caja de un día anterior que quedó abierta: debe cerrarse antes de abrir la de hoy. */
export async function cajaPendiente(q: Q, agenciaId: number, hoy: Fecha): Promise<Caja | null> {
  const [r] = await q`${SELECT_CAJA(q)} where c.agencia_id = ${agenciaId} and c.estado = 'abierta' and c.fecha < ${hoy} order by c.fecha limit 1`;
  return r ? aCaja(r) : null;
}

export async function obtenerCaja(q: Q, id: number): Promise<Caja | null> {
  const [r] = await q`${SELECT_CAJA(q)} where c.id = ${id}`;
  return r ? aCaja(r) : null;
}

export async function listarCajas(q: Q, f: { agenciaId?: number | null; desde?: Fecha; hasta?: Fecha } = {}): Promise<Caja[]> {
  const filas = await q`${SELECT_CAJA(q)}
    where (${f.agenciaId ?? null}::smallint is null or c.agencia_id = ${f.agenciaId ?? null})
      and (${f.desde ?? null}::date is null or c.fecha >= ${f.desde ?? null})
      and (${f.hasta ?? null}::date is null or c.fecha <= ${f.hasta ?? null})
    order by c.fecha desc, c.agencia_id`;
  return filas.map(aCaja);
}

/** Separa cierres concluidos de cajas aún abiertas para no mezclar la caja abierta de hoy en el historial de cierres. */
export function separarCierres<T extends Pick<Caja, "estado">>(cajas: T[]): { cerradas: T[]; abiertas: T[] } {
  return {
    cerradas: cajas.filter((c) => c.estado === "cerrada"),
    abiertas: cajas.filter((c) => c.estado === "abierta"),
  };
}

export async function movimientosCaja(q: Q, cajaIds: number[]): Promise<(Movimiento & { caja_id: number })[]> {
  if (!cajaIds.length) return [];
  const filas = await q`
    select id, caja_id, tipo, medio, monto, referencia, prestamo_id, pago_id, creado_en
    from caja_movimientos where caja_id = any(${cajaIds}) order by creado_en, id`;
  return filas.map((r) => ({
    id: Number(r.id),
    caja_id: Number(r.caja_id),
    tipo: r.tipo,
    medio: r.medio,
    monto: aCentimos(r.monto),
    referencia: r.referencia,
    prestamo_id: r.prestamo_id === null ? null : Number(r.prestamo_id),
    pago_id: r.pago_id === null ? null : Number(r.pago_id),
    creado_en: String(r.creado_en),
  }));
}

export async function arqueoDe(q: Q, cajaId: number): Promise<Arqueo> {
  return arqueoCaja(await movimientosCaja(q, [cajaId]));
}

/** Bloquea la caja (dentro de una transacción) y verifica que esté abierta en la fecha de operación. */
export async function exigirCajaAbierta(q: Q, cajaId: number, agenciaId: number, hoy: Fecha) {
  const [c] = await q`select id, agencia_id, fecha, estado from cajas where id = ${cajaId} for update`;
  if (!c || Number(c.agencia_id) !== agenciaId) throw new ErrorNegocio(["La caja indicada no corresponde a la agencia."]);
  if (c.estado !== "abierta" || c.fecha !== hoy)
    throw new ErrorNegocio(["La caja de la agencia está cerrada: ábrala en el módulo Caja para operar."]);
}

export async function insertarMovimiento(
  q: Q,
  m: { cajaId: number; tipo: TipoMovimiento; monto: Centimos; medio?: MedioPago; referencia?: string | null; prestamoId?: number; pagoId?: number },
) {
  await q`
    insert into caja_movimientos (caja_id, tipo, medio, monto, referencia, prestamo_id, pago_id)
    values (${m.cajaId}, ${m.tipo}, ${m.medio ?? "efectivo"}, ${m.monto / 100}, ${m.referencia ?? null},
            ${m.prestamoId ?? null}, ${m.pagoId ?? null})`;
}

export interface DatosApertura { agenciaId: number; serie: string; usuarioId: number; fecha: Fecha; codigo: string; saldoInicial: Centimos }

export async function abrirCaja(sql: Q, d: DatosApertura): Promise<number> {
  return (await sql.begin(async (tx) => {
    const q = tx as unknown as Q;
    await q`select id from agencias where id = ${d.agenciaId} for update`; // serializa aperturas de la agencia
    if (await cajaPendiente(q, d.agenciaId, d.fecha))
      throw new ErrorNegocio(["Hay una caja de un día anterior sin cerrar: ciérrela primero."]);
    const existente = await cajaDelDia(q, d.agenciaId, d.fecha);
    if (existente)
      throw new ErrorNegocio([existente.estado === "abierta" ? "La caja de hoy ya está abierta." : "La caja de hoy ya fue cerrada: no se puede reabrir."]);
    const remesa = remesaApertura(d.agenciaId, d.serie, d.fecha);
    const codigo = d.codigo.trim().toUpperCase();
    if (codigo !== remesa.codigo) throw new ErrorNegocio(["Código de remesa inválido para la agencia y la fecha."]);
    if (d.saldoInicial !== remesa.monto)
      throw new ErrorNegocio([`El saldo inicial contado no coincide con la remesa (${soles(remesa.monto)}). Vuelva a contar el efectivo.`]);
    const [c] = await q`
      insert into cajas (agencia_id, usuario_id, fecha, codigo_remesa, saldo_inicial)
      values (${d.agenciaId}, ${d.usuarioId}, ${d.fecha}, ${codigo}, ${d.saldoInicial / 100}) returning id`;
    await insertarMovimiento(q, { cajaId: Number(c.id), tipo: "apertura", monto: d.saldoInicial, referencia: codigo });
    return Number(c.id);
  })) as number;
}

export const OBS_CIERRE_AUTO = "Cierre automático por cambio de fecha";

/**
 * Cierra automáticamente cualquier caja abierta de la agencia que corresponda a otra fecha
 * (cuadrando exacto con el efectivo esperado) para evitar bloqueos al cambiar de día o simular fechas.
 */
export async function cerrarCajasAlCambiarFecha(sql: Q, agenciaId: number, fechaDestino: Fecha): Promise<number> {
  return (await sql.begin(async (tx) => {
    const q = tx as unknown as Q;
    await q`select id from agencias where id = ${agenciaId} for update`;
    const abiertas = await q<{ id: number }[]>`
      select id from cajas where agencia_id = ${agenciaId} and estado = 'abierta' and fecha <> ${fechaDestino} for update`;
    for (const c of abiertas) {
      const id = Number(c.id);
      const a = arqueoCaja(await movimientosCaja(q, [id]));
      const den = desglosarDenominaciones(a.esperado, DENOMINACIONES);
      const denFmt: Record<string, number> = {};
      for (const [k, n] of Object.entries(den)) denFmt[Number(k).toFixed(2)] = n;
      await q`
        update cajas set estado = 'cerrada', cerrada_en = now(), esperado = ${a.esperado / 100}, declarado = ${a.esperado / 100},
               diferencia = 0, denominaciones = ${q.json(denFmt)}, observacion = ${OBS_CIERRE_AUTO}
        where id = ${id}`;
    }
    return abiertas.length;
  })) as number;
}

/**
 * En cambio de fecha (simulada o al volver a una fecha con cierre automático), asegura que la caja
 * del día destino esté abierta sin bloquear Cartera, Consulta, Nuevo préstamo ni Cobranza.
 */
export async function asegurarCajaSimulada(
  sql: Q,
  d: { agenciaId: number; usuarioId: number; fecha: Fecha },
): Promise<Caja | null> {
  return (await sql.begin(async (tx) => {
    const q = tx as unknown as Q;
    await q`select id from agencias where id = ${d.agenciaId} for update`;
    const ya = await cajaDelDia(q, d.agenciaId, d.fecha);
    if (ya) {
      if (ya.estado === "cerrada" && ya.observacion === OBS_CIERRE_AUTO) {
        await q`
          update cajas set estado = 'abierta', cerrada_en = null, esperado = null, declarado = null,
                 diferencia = null, denominaciones = null, observacion = null
          where id = ${ya.id}`;
        return obtenerCaja(q, ya.id);
      }
      return ya;
    }
    const [ag] = await q`select serie from agencias where id = ${d.agenciaId}`;
    if (!ag) return null;
    const rem = remesaApertura(d.agenciaId, ag.serie, d.fecha);
    const [c] = await q`
      insert into cajas (agencia_id, usuario_id, fecha, codigo_remesa, saldo_inicial)
      values (${d.agenciaId}, ${d.usuarioId}, ${d.fecha}, ${rem.codigo}, ${rem.monto / 100}) returning id`;
    await insertarMovimiento(q, { cajaId: Number(c.id), tipo: "apertura", monto: rem.monto, referencia: rem.codigo });
    return obtenerCaja(q, Number(c.id));
  })) as Caja | null;
}

export async function registrarRemesa(
  sql: Q,
  d: { cajaId: number; agenciaId: number; hoy: Fecha; tipo: "remesa_ingreso" | "remesa_salida"; monto: Centimos; codigo: string },
) {
  await sql.begin(async (tx) => {
    const q = tx as unknown as Q;
    await exigirCajaAbierta(q, d.cajaId, d.agenciaId, d.hoy);
    const codigo = d.codigo.trim().toUpperCase();
    if (!CODIGO_REMESA.test(codigo)) throw new ErrorNegocio(["Ingrese el código de la remesa (letras, números y guiones)."]);
    if (Number.isNaN(d.monto)) throw new ErrorNegocio(["Monto de la remesa no válido: use un número positivo con máximo 2 decimales (S/ 0.01)."]);
    if (!(d.monto > 0)) throw new ErrorNegocio(["El monto de la remesa debe ser mayor a cero."]);
    const [dup] = await q`select 1 from caja_movimientos where caja_id = ${d.cajaId} and referencia = ${codigo}`;
    if (dup) throw new ErrorNegocio([`La remesa ${codigo} ya fue registrada en esta caja.`]);
    if (d.tipo === "remesa_salida") {
      const a = arqueoCaja(await movimientosCaja(q, [d.cajaId]));
      if (d.monto > a.esperado) throw new ErrorNegocio([`No hay suficiente efectivo en caja (${soles(a.esperado)}).`]);
    }
    await insertarMovimiento(q, { cajaId: d.cajaId, tipo: d.tipo, monto: d.monto, referencia: codigo });
  });
}

export async function cerrarCaja(
  sql: Q,
  d: { cajaId: number; agenciaId: number; declarado: Centimos; denominaciones: Record<string, number>; observacion: string },
): Promise<Arqueo> {
  return (await sql.begin(async (tx) => {
    const q = tx as unknown as Q;
    const [c] = await q`select id, agencia_id, estado from cajas where id = ${d.cajaId} for update`;
    if (!c || Number(c.agencia_id) !== d.agenciaId) throw new ErrorNegocio(["Caja no encontrada."]);
    if (c.estado !== "abierta") throw new ErrorNegocio(["La caja ya está cerrada."]);
    const a = arqueoCaja(await movimientosCaja(q, [d.cajaId]));
    const diferencia = d.declarado - a.esperado;
    if (diferencia !== 0 && !d.observacion.trim())
      throw new ErrorNegocio(["Hay diferencia en el arqueo: explique el sobrante o faltante en la observación."]);
    await q`
      update cajas set estado = 'cerrada', cerrada_en = now(), esperado = ${a.esperado / 100}, declarado = ${d.declarado / 100},
             diferencia = ${diferencia / 100}, denominaciones = ${q.json(d.denominaciones)}, observacion = ${d.observacion.trim() || null}
      where id = ${d.cajaId}`;
    return a;
  })) as Arqueo;
}
