import { describe, expect, it } from "vitest";
import { evaluarPrestamo, generarCronograma, type PagoHistorico } from "@/lib/negocio";
import { calcularKpis, carteraPorAgencia, distribucionPorEstado, listaCobranza, vencimientosProximos } from "@/lib/indicadores";

const S = (soles: number) => Math.round(soles * 100);
const HOY = "2026-12-13";
let id = 0;
const prestamo = (agenciaId: number, capital: number, plazo: number, fecha: string, pagos: PagoHistorico[] = []) => {
  const plan = generarCronograma(S(capital), plazo, fecha);
  return { id: ++id, agenciaId, capital: S(capital), ev: evaluarPrestamo(plan, pagos, HOY) };
};

// Trujillo (2): vence hoy, moroso 15 días, pagado. Chimbote (1): vence en 4 días (17/12). HOY es domingo:
// la semana actual (lunes 07 a domingo 13) ya termina, así que el 17/12 es de la semana siguiente (al día, sin verde).
const venceHoy = prestamo(2, 3000, 6, "2026-11-13");
const moroso = prestamo(2, 2000, 6, "2026-10-29");
const pagado = prestamo(2, 1000, 1, "2026-10-01", [{ id: 1, fecha: "2026-10-31", monto: S(1022.10) }]);
const semana = prestamo(1, 1500, 12, "2026-11-17");
const todos = [venceHoy, moroso, pagado, semana];

describe("indicadores del dashboard", () => {
  it("KPI por agencia: cartera, morosos, vence hoy y recaudado del mes", () => {
    const pagos = [
      { fecha: "2026-12-02", monto: S(100), agencia_id: 2 },
      { fecha: "2026-11-30", monto: S(999), agencia_id: 2 }, // otro mes
      { fecha: "2026-12-05", monto: S(50), agencia_id: 1 }, // otra agencia
    ];
    const k = calcularKpis(todos, pagos, HOY, 2);
    expect(k.activos).toBe(2);
    expect(k.carteraVigente).toBe(S(5000));
    expect(k.morosos).toBe(1);
    expect(k.montoMoroso).toBe(moroso.ev.deudaVencida + moroso.ev.moraPendiente);
    expect(moroso.ev.moraPendiente).toBeGreaterThan(0);
    expect(k.venceHoy).toBe(1);
    expect(k.montoVenceHoy).toBe(venceHoy.ev.cuotas[0].cuota);
    expect(k.recaudadoMes).toBe(S(100));
    const g = calcularKpis(todos, pagos, HOY, null);
    expect(g.activos).toBe(3);
    expect(g.venceSemana).toBe(0);
    expect(g.recaudadoMes).toBe(S(150));
  });

  it("distribución por estado usa las categorías de la leyenda", () => {
    expect(distribucionPorEstado(todos)).toEqual({ al_dia: 1, verde: 0, amarillo: 1, moroso: 1, extrajudicial: 0, pagado: 1 });
  });

  it("vencimientos de los próximos 30 días: hoy en la posición 0", () => {
    const v = vencimientosProximos(todos, HOY, 30);
    expect(v).toHaveLength(30);
    expect(v[0].monto).toBe(venceHoy.ev.cuotas[0].cuota);
    expect(v[4].cuotas).toBe(1); // Chimbote vence el 17/12
    expect(v.reduce((t, d) => t + d.cuotas, 0)).toBe(3); // hoy + 17/12 + cuota 2 del moroso (28/12); el 12/01 ya es el día 30
  });

  it("cartera por agencia separa al día y morosos", () => {
    const c = carteraPorAgencia(todos, [1, 2]);
    expect(c[0]).toMatchObject({ agenciaId: 1, alDia: S(1500), enMora: 0 });
    expect(c[1]).toMatchObject({ agenciaId: 2, alDia: S(3000), enMora: S(2000) });
  });

  it("lista de cobranza: morosos y vence hoy, del vencimiento más antiguo al más reciente", () => {
    const l = listaCobranza(todos);
    expect(l.map((f) => f.p.id)).toEqual([moroso.id, venceHoy.id]);
    expect(l[0].aCobrar).toBe(moroso.ev.deudaVencida + moroso.ev.moraPendiente);
    expect(l[1].aCobrar).toBe(venceHoy.ev.cuotas[0].cuota);
  });
});
