// Indicadores del dashboard, gráficos y lista de cobranza. Funciones puras sobre los préstamos
// ya evaluados a la fecha actual (real o simulada); no guardan nada.
import { diferenciaDias, mismoMes, sumarDias, type Fecha } from "./fechas";
import type { Centimos, Evaluacion } from "./negocio";

export interface PrestamoEvaluado {
  id: number;
  agenciaId: number;
  capital: Centimos;
  ev: Evaluacion;
}
export interface PagoAgencia {
  fecha: Fecha;
  monto: Centimos;
  monto_mora: Centimos;
  agencia_id: number;
}

const suma = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((t, x) => t + f(x), 0);
const activo = (p: PrestamoEvaluado) => p.ev.estado === "vigente" || p.ev.estado === "moroso";

/** Monto de las cuotas que vencen exactamente `hoy` y siguen pendientes. */
export const cuotaDeHoy = (ev: Evaluacion) => suma(ev.cuotas.filter((c) => c.vencimiento === ev.hoy && c.pendiente > 0), (c) => c.pendiente);

export interface Kpis {
  activos: number;
  carteraVigente: Centimos; // capital pendiente de préstamos activos (vigentes + morosos)
  morosos: number;
  montoMoroso: Centimos; // cuotas vencidas + mora de los morosos
  venceHoy: number;
  montoVenceHoy: Centimos;
  venceSemana: number;
  montoVenceSemana: Centimos;
  recaudadoMes: Centimos; // pagos recibidos en el ámbito durante el mes de `hoy`
  pagosMes: number;
  moraCobradaMes: Centimos;
  moraPendiente: Centimos; // mora acumulada por cobrar de los morosos
  moraExtrajudicial: Centimos; // mora de préstamos ya derivados a la firma de abogados
  extrajudiciales: number;
}

/** `agencia` = null para todas las agencias (gerente). Los pagos se cuentan en la agencia donde se recibieron. */
export function calcularKpis(prestamos: PrestamoEvaluado[], pagos: PagoAgencia[], hoy: Fecha, agencia: number | null): Kpis {
  const ps = agencia === null ? prestamos : prestamos.filter((p) => p.agenciaId === agencia);
  const pg = pagos.filter((g) => g.fecha <= hoy && mismoMes(g.fecha, hoy) && (agencia === null || g.agencia_id === agencia));
  const morosos = ps.filter((p) => p.ev.estado === "moroso");
  const hoyL = ps.filter((p) => p.ev.color === "amarillo");
  const semana = ps.filter((p) => p.ev.color === "verde");
  const extra = ps.filter((p) => p.ev.estado === "extrajudicial");
  return {
    activos: ps.filter(activo).length,
    carteraVigente: suma(ps.filter(activo), (p) => p.ev.capitalPendiente),
    morosos: morosos.length,
    montoMoroso: suma(morosos, (p) => p.ev.deudaVencida + p.ev.moraPendiente),
    venceHoy: hoyL.length,
    montoVenceHoy: suma(hoyL, (p) => cuotaDeHoy(p.ev)),
    venceSemana: semana.length,
    montoVenceSemana: suma(semana, (p) => p.ev.proximaCuota?.pendiente ?? 0),
    recaudadoMes: suma(pg, (g) => g.monto),
    pagosMes: pg.length,
    moraCobradaMes: suma(pg, (g) => g.monto_mora),
    moraPendiente: suma(morosos, (p) => p.ev.moraPendiente),
    moraExtrajudicial: suma(extra, (p) => p.ev.moraPendiente),
    extrajudiciales: extra.length,
  };
}

export type ClaveDistribucion = "al_dia" | "verde" | "amarillo" | "moroso" | "extrajudicial" | "pagado";
export const ORDEN_DISTRIBUCION: ClaveDistribucion[] = ["al_dia", "verde", "amarillo", "moroso", "extrajudicial", "pagado"];

/** Cantidad de préstamos por situación (mismas categorías que la leyenda de colores). */
export function distribucionPorEstado(prestamos: PrestamoEvaluado[]): Record<ClaveDistribucion, number> {
  const r: Record<ClaveDistribucion, number> = { al_dia: 0, verde: 0, amarillo: 0, moroso: 0, extrajudicial: 0, pagado: 0 };
  for (const p of prestamos) {
    if (p.ev.estado !== "vigente") r[p.ev.estado as "moroso" | "extrajudicial" | "pagado"]++;
    else if (p.ev.color === "amarillo") r.amarillo++;
    else if (p.ev.color === "verde") r.verde++;
    else r.al_dia++;
  }
  return r;
}

export interface DiaVencimiento { fecha: Fecha; monto: Centimos; cuotas: number }

/** Cuotas pendientes que vencen desde hoy hasta dentro de `dias - 1` días (sin extrajudiciales ni pagados). */
export function vencimientosProximos(prestamos: PrestamoEvaluado[], hoy: Fecha, dias = 30): DiaVencimiento[] {
  const r: DiaVencimiento[] = Array.from({ length: dias }, (_, i) => ({ fecha: sumarDias(hoy, i), monto: 0, cuotas: 0 }));
  for (const p of prestamos) {
    if (!activo(p)) continue;
    for (const c of p.ev.cuotas) {
      if (c.pendiente <= 0 || c.vencimiento < hoy) continue;
      const i = diferenciaDias(hoy, c.vencimiento);
      if (i >= dias) break;
      r[i].monto += c.pendiente;
      r[i].cuotas++;
    }
  }
  return r;
}

export interface CarteraAgencia { agenciaId: number; alDia: Centimos; enMora: Centimos; extrajudicial: Centimos }

/** Capital pendiente por agencia, separado en préstamos al día, morosos y extrajudiciales. */
export function carteraPorAgencia(prestamos: PrestamoEvaluado[], agencias: number[]): CarteraAgencia[] {
  return agencias.map((id) => {
    const ps = prestamos.filter((p) => p.agenciaId === id);
    const de = (e: string) => suma(ps.filter((p) => p.ev.estado === e), (p) => p.ev.capitalPendiente);
    return { agenciaId: id, alDia: de("vigente"), enMora: de("moroso"), extrajudicial: de("extrajudicial") };
  });
}

/**
 * Lista de cobranza del día: préstamos con cuotas vencidas o que vencen hoy, ordenados por el
 * vencimiento más antiguo pendiente. Los extrajudiciales no se cobran en agencia.
 */
export function listaCobranza<T extends PrestamoEvaluado>(prestamos: T[]) {
  return prestamos
    .filter((p) => p.ev.estado === "moroso" || (p.ev.estado === "vigente" && cuotaDeHoy(p.ev) > 0))
    .map((p) => ({
      p,
      vencimiento: p.ev.proximaCuota!.vencimiento,
      cuotasVencidas: p.ev.cuotas.filter((c) => c.situacion === "vencida").length,
      cuotaHoy: cuotaDeHoy(p.ev),
      aCobrar: p.ev.deudaVencida + cuotaDeHoy(p.ev) + p.ev.moraPendiente,
    }))
    .sort((a, b) => a.vencimiento.localeCompare(b.vencimiento) || b.aCobrar - a.aCobrar);
}
