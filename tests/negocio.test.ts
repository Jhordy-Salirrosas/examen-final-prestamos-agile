import { describe, expect, it } from "vitest";
import {
  efectivoRedondeado,
  evaluarPrestamo,
  redondeoEfectivo,
  generarCronograma,
  resumirCliente,
  TASA_PERIODO,
  validarPago,
  validarSolicitud,
  verificarIdentidad,
  visibleEnVistaInicial,
  type PagoHistorico,
} from "@/lib/negocio";

const S = (soles: number) => Math.round(soles * 100);

describe("cronograma (TEA 30 %, cuotas cada 30 días)", () => {
  const plan = generarCronograma(S(5000), 6, "2026-12-09");
  it("tasa de 30 días equivalente a la TEA", () => {
    expect(TASA_PERIODO).toBeCloseTo(0.022104, 6);
  });
  it("6 cuotas con vencimiento cada 30 días", () => {
    expect(plan).toHaveLength(6);
    expect(plan[0].vencimiento).toBe("2027-01-08");
    expect(plan[1].vencimiento).toBe("2027-02-07");
    expect(plan[5].vencimiento).toBe("2027-06-07");
  });
  it("cuota fija ≈ S/ 898.98 y la amortización suma el capital", () => {
    expect(plan[0].cuota).toBe(S(898.98));
    expect(plan.reduce((s, c) => s + c.amortizacion, 0)).toBe(S(5000));
    expect(plan[5].saldo).toBe(0);
  });
  it("plazo de 60 meses también cuadra", () => {
    const p = generarCronograma(S(10000), 60, "2026-01-01");
    expect(p.reduce((s, c) => s + c.amortizacion, 0)).toBe(S(10000));
  });
});

describe("mora 1 % diario sobre la deuda atrasada", () => {
  // Préstamo S/ 1000 a 2 meses del 2026-10-01: cuota 1 vence 2026-10-31, cuota 2 vence 2026-11-30.
  const plan = generarCronograma(S(1000), 2, "2026-10-01");
  const c1 = plan[0].cuota;

  it("pagar el mismo día del vencimiento: sin mora, vigente y amarillo", () => {
    const ev = evaluarPrestamo(plan, [], "2026-10-31");
    expect(ev.moraPendiente).toBe(0);
    expect(ev.estado).toBe("vigente");
    expect(ev.color).toBe("amarillo");
  });
  it("un día después es moroso con 1 % de mora", () => {
    const ev = evaluarPrestamo(plan, [], "2026-11-01");
    expect(ev.estado).toBe("moroso");
    expect(ev.color).toBe("rojo");
    expect(ev.moraPendiente).toBe(Math.round(c1 * 0.01));
    expect(ev.totalCancelar).toBe(c1 + plan[1].cuota + ev.moraPendiente);
  });
  it("10 días de atraso = 10 % de la cuota", () => {
    const ev = evaluarPrestamo(plan, [], "2026-11-10");
    expect(ev.diasAtraso).toBe(10);
    expect(ev.moraPendiente).toBe(10 * Math.round(c1 * 0.01));
  });
  it("amortización parcial: la mora se detiene el resto del mes y se reanuda al mes siguiente sobre el saldo", () => {
    const moraAl10 = 10 * Math.round(c1 * 0.01);
    const abono = moraAl10 + Math.round(c1 / 2);
    const pagos = [{ id: 1, fecha: "2026-11-10", monto: abono }];
    const ev20 = evaluarPrestamo(plan, pagos, "2026-11-20");
    expect(ev20.moraPendiente).toBe(0); // detenida del 11 al 30 de noviembre
    expect(ev20.moraDetenidaHasta).toBe("2026-11-30");
    expect(ev20.estado).toBe("moroso");
    const saldo = c1 - Math.round(c1 / 2);
    // 1 de diciembre: se reanuda sobre el saldo de la cuota 1 + cuota 2 (vencida el 30/11)
    const ev1dic = evaluarPrestamo(plan, pagos, "2026-12-01");
    expect(ev1dic.moraPendiente).toBe(Math.round((saldo + plan[1].cuota) * 0.01));
  });
  it("el pago se aplica primero a la mora y luego a la cuota más antigua", () => {
    const ev = evaluarPrestamo(plan, [], "2026-12-05", S(50));
    const ap = ev.aplicaciones.get(-1)!;
    expect(ap.mora).toBe(S(50)); // toda la plata se va a la mora acumulada
    expect(ap.cuotas).toHaveLength(0);
  });
  it("ponerse al día (vencido + mora) deja al cliente vigente y en negro esa semana", () => {
    const ev = evaluarPrestamo(plan, [], "2026-11-05");
    const pago = ev.deudaVencida + ev.moraPendiente;
    const despues = evaluarPrestamo(plan, [{ id: 1, fecha: "2026-11-05", monto: pago }], "2026-11-05");
    expect(despues.estado).toBe("vigente");
    expect(despues.moraPendiente).toBe(0);
    expect(despues.color).toBe("negro");
  });
});

describe("efectivo: redondeo a favor del cliente", () => {
  const plan = generarCronograma(S(5000), 6, "2026-12-13"); // cuotas de S/ 898.98 y la última S/ 898.96
  it("los atajos en efectivo bajan a múltiplos de S/ 0.10", () => {
    expect(plan[0].cuota).toBe(89898);
    expect(efectivoRedondeado(89898)).toBe(89890);
  });
  it("pagar S/ 898.90 en efectivo cancela la cuota 1 (S/ 0.08 condonados)", () => {
    expect(redondeoEfectivo(plan, [], "2026-12-20", 89890)).toBe(8);
    const ev = evaluarPrestamo(plan, [], "2026-12-20", 89890, 8);
    expect(ev.cuotas[0].situacion).toBe("pagada");
    expect(ev.totalPagado).toBe(89890);
    expect(ev.totalRedondeo).toBe(8);
    expect(ev.aplicaciones.get(-1)!.redondeo).toBe(8);
  });
  it("un abono parcial no se redondea (queda más de S/ 0.09)", () => {
    expect(redondeoEfectivo(plan, [], "2026-12-20", 89750)).toBe(0);
    // luego paga S/ 1.40 y quedan S/ 0.08: se condonan
    const pagos: PagoHistorico[] = [{ id: 1, fecha: "2026-12-20", monto: 89750 }];
    expect(redondeoEfectivo(plan, pagos, "2026-12-21", 140)).toBe(8);
  });
  it("cancelar todo en efectivo deja el préstamo en S/ 0.00 (pagado)", () => {
    const total = plan.reduce((s, c) => s + c.cuota, 0);
    const monto = efectivoRedondeado(total);
    const r = redondeoEfectivo(plan, [], "2026-12-20", monto);
    expect(monto + r).toBe(total);
    const ev = evaluarPrestamo(plan, [{ id: 1, fecha: "2026-12-20", monto, redondeo: r }], "2026-12-21");
    expect(ev.estado).toBe("pagado");
    expect(ev.totalCancelar).toBe(0);
  });
  it("adelantar 2 cuotas en efectivo: la 1 completa y la 2 con S/ 0.06 condonados", () => {
    const dos = plan[0].cuota + plan[1].cuota;
    const monto = efectivoRedondeado(dos);
    const r = redondeoEfectivo(plan, [], "2026-12-20", monto);
    const ev = evaluarPrestamo(plan, [], "2026-12-20", monto, r);
    expect(ev.cuotas[1].situacion).toBe("pagada");
    expect(ev.proximaCuota?.numero).toBe(3);
  });
});

describe("pagos: orden, adelanto y cancelación", () => {
  const plan = generarCronograma(S(3000), 6, "2026-12-01");
  it("adelanto de cuotas: cubre cuotas 1, 2 y 3 en orden sin reducir intereses", () => {
    const ev = evaluarPrestamo(plan, [], "2026-12-05", plan[0].cuota * 3);
    const ap = ev.aplicaciones.get(-1)!;
    expect(ap.cuotas.map((c) => c.numero)).toEqual([1, 2, 3]);
    expect(ap.cuotas.every((c) => c.completa)).toBe(true);
    expect(ev.proximaCuota?.numero).toBe(4);
    expect(ev.saldoCuotas).toBe(plan.slice(3).reduce((s, c) => s + c.cuota, 0));
  });
  it("cancelar todo deja el préstamo pagado (negro)", () => {
    const total = plan.reduce((s, c) => s + c.cuota, 0);
    const ev = evaluarPrestamo(plan, [{ id: 1, fecha: "2026-12-05", monto: total }], "2026-12-06");
    expect(ev.estado).toBe("pagado");
    expect(ev.color).toBe("negro");
  });
  it("no acepta pagos mayores a la deuda", () => {
    const ev = evaluarPrestamo(plan, [], "2026-12-05");
    expect(validarPago(ev, ev.totalCancelar + 1)).not.toHaveLength(0);
    expect(validarPago(ev, ev.totalCancelar)).toHaveLength(0);
  });
  it("rechaza montos cero, negativos o no válidos (más de 2 decimales llega como NaN)", () => {
    const ev = evaluarPrestamo(plan, [], "2026-12-05");
    expect(validarPago(ev, 0)).toContain("Ingrese monto mayor a cero.");
    expect(validarPago(ev, -500)).toContain("Ingrese monto mayor a cero.");
    expect(validarPago(ev, NaN)[0]).toMatch(/máximo 2 decimales/);
  });
});

describe("extrajudicial: un año moroso sin ningún abono", () => {
  const plan = generarCronograma(S(2000), 3, "2025-01-01"); // cuota 1 vence 2025-01-31
  it("a los 364 días sigue moroso; a los 365 pasa a extrajudicial", () => {
    const previo = evaluarPrestamo(plan, [], "2026-01-30");
    expect(previo.estado).toBe("moroso");
    expect(previo.diasParaExtrajudicial).toBe(1);
    expect(evaluarPrestamo(plan, [], "2026-01-25").diasParaExtrajudicial).toBe(6);
    const ev = evaluarPrestamo(plan, [], "2026-01-31");
    expect(ev.estado).toBe("extrajudicial");
    expect(ev.color).toBe("morado");
    expect(validarPago(ev, 100)).not.toHaveLength(0);
  });
  it("un abono reinicia el conteo del año", () => {
    const pagos = [{ id: 1, fecha: "2025-06-01", monto: S(100) }];
    expect(evaluarPrestamo(plan, pagos, "2026-01-31").estado).toBe("moroso");
    expect(evaluarPrestamo(plan, pagos, "2026-06-01").estado).toBe("extrajudicial");
  });
});

describe("deuda total desglosada", () => {
  it("capital pendiente + interés pendiente = deuda total", () => {
    const plan = generarCronograma(S(5000), 6, "2026-01-01");
    const nuevo = evaluarPrestamo(plan, [], "2026-01-01");
    expect(nuevo.capitalPendiente).toBe(S(5000));
    expect(nuevo.interesPendiente).toBe(plan.reduce((t, c) => t + c.interes, 0));
    // Abono parcial a la cuota 1 (S/ 50): cubre primero su interés (S/ 110.52).
    const ev = evaluarPrestamo(plan, [{ id: 1, fecha: "2026-01-10", monto: S(50) }], "2026-02-15");
    expect(ev.capitalPendiente).toBe(S(5000));
    expect(ev.capitalPendiente + ev.interesPendiente + ev.moraPendiente).toBe(ev.totalCancelar);
    expect(ev.diasParaExtrajudicial).toBe(365 - 15);
  });
});

describe("colores y vista inicial", () => {
  const hoy = "2026-12-13";
  it("vence hoy = amarillo; vence en la semana actual (lunes a domingo) = verde; pagada = negro", () => {
    const miercoles = "2026-12-09"; // semana del lunes 07 al domingo 13
    expect(evaluarPrestamo(generarCronograma(S(500), 3, "2026-11-09"), [], miercoles).color).toBe("amarillo"); // vence 09/12
    expect(evaluarPrestamo(generarCronograma(S(500), 3, "2026-11-13"), [], miercoles).color).toBe("verde"); // vence 13/12 (domingo)
    expect(evaluarPrestamo(generarCronograma(S(500), 3, "2026-11-14"), [], miercoles).color).toBe("ninguno"); // vence 14/12: otra semana
    const plan = generarCronograma(S(500), 3, "2026-11-13");
    const pagada = evaluarPrestamo(plan, [{ id: 1, fecha: miercoles, monto: plan[0].cuota }], miercoles);
    expect(pagada.color).toBe("negro"); // la cuota de esta semana ya se pagó
    expect(visibleEnVistaInicial(pagada)).toBe(true);
  });
  it("vista inicial: vigentes con cuota en el mes actual y morosos; no pagados/extrajudiciales", () => {
    const delMes = evaluarPrestamo(generarCronograma(S(500), 3, "2026-11-28"), [], hoy); // vence 28/12
    const otroMes = evaluarPrestamo(generarCronograma(S(500), 3, "2026-12-10"), [], hoy); // vence 09/01
    const moroso = evaluarPrestamo(generarCronograma(S(500), 3, "2026-11-01"), [], hoy);
    const plan = generarCronograma(S(500), 1, "2026-11-01");
    const pagado = evaluarPrestamo(plan, [{ id: 1, fecha: "2026-11-05", monto: plan[0].cuota }], hoy);
    const extra = evaluarPrestamo(generarCronograma(S(500), 3, "2025-01-01"), [], hoy);
    expect(visibleEnVistaInicial(delMes)).toBe(true);
    expect(visibleEnVistaInicial(otroMes)).toBe(false);
    expect(visibleEnVistaInicial(moroso)).toBe(true);
    expect(visibleEnVistaInicial(pagado)).toBe(false);
    expect(visibleEnVistaInicial(extra)).toBe(false);
  });
});

describe("otorgamiento: identidad, tope de S/ 10 000 y morosidad", () => {
  const hoy = "2026-12-13";
  const persona = {
    dni: "12345678", nombres: "JOSÉ", apellido_paterno: "PÉREZ", apellido_materno: "GARCÍA",
    nacionalidad: "PERUANA", fecha_caducidad: "2030-01-01", fecha_nacimiento: "1985-06-15", fallecido: false,
  };
  it("DNI vigente, nacional y no fallecido", () => {
    expect(verificarIdentidad(persona, hoy)).toEqual([]);
    expect(verificarIdentidad({ ...persona, fecha_caducidad: "2026-01-01" }, hoy)).toHaveLength(1);
    expect(verificarIdentidad({ ...persona, fallecido: true }, hoy)).toHaveLength(1);
    expect(verificarIdentidad({ ...persona, nacionalidad: "VENEZOLANA" }, hoy)).toHaveLength(1);
    expect(verificarIdentidad(null, hoy)).toHaveLength(1);
  });
  const sol = { monto: S(5000), plazo: 6, fecha: hoy };
  const vigente = (capital: number, desde: string) => ({
    capital: S(capital), ev: evaluarPrestamo(generarCronograma(S(capital), 6, desde), [], hoy),
  });
  it("plazo de 1 a 60 meses y monto hasta S/ 10 000", () => {
    const nuevo = resumirCliente([]);
    expect(validarSolicitud({ ...sol, plazo: 0 }, nuevo, hoy)).toHaveLength(1);
    expect(validarSolicitud({ ...sol, plazo: 61 }, nuevo, hoy)).toHaveLength(1);
    expect(validarSolicitud({ ...sol, plazo: 60 }, nuevo, hoy)).toHaveLength(0);
    expect(validarSolicitud({ ...sol, monto: S(10000) }, nuevo, hoy)).toHaveLength(0);
    expect(validarSolicitud({ ...sol, monto: S(10000.01) }, nuevo, hoy).length).toBeGreaterThan(0);
  });
  it("varios préstamos mientras el capital vigente no pase de S/ 10 000", () => {
    const cliente = resumirCliente([vigente(5000, "2026-12-01"), vigente(3000, "2026-12-01")]);
    expect(cliente.cupoDisponible).toBe(S(2000));
    expect(validarSolicitud({ ...sol, monto: S(2000) }, cliente, hoy)).toHaveLength(0);
    expect(validarSolicitud({ ...sol, monto: S(2000.01) }, cliente, hoy)).toHaveLength(1);
  });
  it("un préstamo cancelado libera el cupo", () => {
    const plan = generarCronograma(S(9000), 1, "2026-11-01");
    const pagado = { capital: S(9000), ev: evaluarPrestamo(plan, [{ id: 1, fecha: "2026-11-20", monto: plan[0].cuota }], hoy) };
    expect(resumirCliente([pagado]).cupoDisponible).toBe(S(10000));
  });
  it("moroso o extrajudicial no recibe otro préstamo", () => {
    const moroso = resumirCliente([vigente(1000, "2026-10-01")]);
    expect(moroso.estado).toBe("moroso");
    expect(validarSolicitud({ ...sol, monto: S(100) }, moroso, hoy)).toHaveLength(1);
    const extra = resumirCliente([vigente(1000, "2025-01-01")]);
    expect(extra.estado).toBe("extrajudicial");
    expect(validarSolicitud({ ...sol, monto: S(100) }, extra, hoy)).toHaveLength(1);
  });
});
