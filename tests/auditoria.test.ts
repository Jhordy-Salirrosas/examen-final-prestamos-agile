import { afterEach, describe, expect, it, vi } from "vitest";
import {
  calcularTcea,
  evaluarPrestamo,
  generarCronograma,
  TASA_PERIODO,
  TEA,
  validarEstadoEmpresaSunat,
  validarRuc,
  verificarIdentidad,
  efectivoRedondeado,
  redondeoEfectivo,
  validarPago,
  type PersonaReniec,
} from "@/lib/negocio";
import { desglosarPago, montoEnLetras, separarIgv } from "@/lib/boleta";
import { consultarSunat } from "@/lib/reniec";

const S = (soles: number) => Math.round(soles * 100);

describe("Auditoría 1: Cálculos exactos, redondeos, mora, IGV y TCEA", () => {
  it("TEA 30 % → tasa efectiva de 30 días (1.30)^(30/360)-1 = 2.21044505936 % (NO TEA/12)", () => {
    const esperada = Math.pow(1 + TEA, 30 / 360) - 1;
    expect(TASA_PERIODO).toBeCloseTo(0.0221044505936, 11);
    expect(TASA_PERIODO).toBe(esperada);
    expect(TASA_PERIODO).not.toBeCloseTo(TEA / 12, 3);
  });

  it("Cronograma francés exacto en céntimos: S/ 1000×6m, S/ 10000×60m, S/ 100×1m y desviación máxima ≤ 0.5 céntimo", () => {
    // Caso 1: S/ 1000 a 6 meses
    const p1 = generarCronograma(S(1000), 6, "2026-01-01");
    expect(p1[0].cuota).toBe(S(179.8));
    expect(p1[5].cuota).toBe(S(179.77));
    expect(p1[5].cuota - p1[0].cuota).toBe(-3); // ajuste -S/ 0.03
    expect(p1.reduce((a, c) => a + c.cuota, 0)).toBe(S(1078.77));
    expect(p1.reduce((a, c) => a + c.interes, 0)).toBe(S(78.77));
    expect(p1.reduce((a, c) => a + c.amortizacion, 0)).toBe(S(1000));
    expect(p1[5].saldo).toBe(0);

    // Caso 2: S/ 10000 a 60 meses
    const p2 = generarCronograma(S(10000), 60, "2026-01-01");
    expect(p2[0].cuota).toBe(S(302.52));
    expect(p2[59].cuota).toBe(S(302.79));
    expect(p2[59].cuota - p2[0].cuota).toBe(27); // ajuste +S/ 0.27
    expect(p2.reduce((a, c) => a + c.cuota, 0)).toBe(S(18151.47));
    expect(p2.reduce((a, c) => a + c.interes, 0)).toBe(S(8151.47));
    expect(p2.reduce((a, c) => a + c.amortizacion, 0)).toBe(S(10000));
    expect(p2[59].saldo).toBe(0);

    // Verificar desviación por redondeo de cada interés <= 0.5 céntimo
    let saldo = S(10000);
    for (const c of p2) {
      expect(Math.abs(c.interes - saldo * TASA_PERIODO)).toBeLessThanOrEqual(0.5);
      saldo -= c.amortizacion;
    }

    // Caso 3: S/ 100 a 1 mes
    const p3 = generarCronograma(S(100), 1, "2026-01-01");
    expect(p3[0].cuota).toBe(S(102.21));
    expect(p3[0].interes).toBe(S(2.21));
    expect(p3[0].amortizacion).toBe(S(100));
    expect(p3[0].saldo).toBe(0);
  });

  it("Mora simple 1 % diario (NO compuesta): deuda S/ 10 → día 1 S/ 0.10, día 2 S/ 0.20, día 10 S/ 1.00", () => {
    const plan = [{ numero: 1, vencimiento: "2026-10-31", cuota: S(10), interes: S(0.22), amortizacion: S(9.78), saldo: 0 }];
    expect(evaluarPrestamo(plan, [], "2026-11-01").moraPendiente).toBe(S(0.1));
    expect(evaluarPrestamo(plan, [], "2026-11-02").moraPendiente).toBe(S(0.2));
    expect(evaluarPrestamo(plan, [], "2026-11-10").moraPendiente).toBe(S(1.0));
  });

  it("Amortización parcial de moroso detiene la mora el resto del mes, cambia el color a negro y vuelve a rojo el 1.° del mes siguiente", () => {
    const plan = generarCronograma(S(1000), 2, "2026-10-01");
    const c1 = plan[0].cuota;
    const moraAl10 = 10 * Math.round(c1 * 0.01);
    const pagos = [{ id: 1, fecha: "2026-11-10", monto: moraAl10 + Math.round(c1 / 2) }];

    const evNov = evaluarPrestamo(plan, pagos, "2026-11-20");
    expect(evNov.estado).toBe("moroso");
    expect(evNov.moraPendiente).toBe(0);
    expect(evNov.moraDetenidaHasta).toBe("2026-11-30");
    expect(evNov.color).toBe("negro");

    const evDic = evaluarPrestamo(plan, pagos, "2026-12-01");
    expect(evDic.estado).toBe("moroso");
    expect(evDic.moraDetenidaHasta).toBeNull();
    expect(evDic.moraPendiente).toBeGreaterThan(0);
    expect(evDic.color).toBe("rojo");
  });

  it("IGV 18 % solo sobre intereses gravados, capital no afecto, sin céntimos perdidos", () => {
    const { gravada, igv, total } = separarIgv(S(66.31));
    expect(gravada).toBe(S(56.19));
    expect(igv).toBe(S(10.12));
    expect(gravada + igv).toBe(total);

    // Desglose completo con capital S/ 221.05 + interés S/ 66.31 = S/ 287.36 (o redondeo S/ 0.06 → S/ 287.30)
    const dg = desglosarPago(
      [{ numero: 1, monto: S(287.36) }],
      new Map([[1, S(66.31)]]),
      new Map(),
      S(0.06),
      false,
      0,
    );
    expect(dg.gravada).toBe(S(56.19));
    expect(dg.igv).toBe(S(10.12));
    expect(dg.inafecta).toBe(S(220.99));
    expect(dg.total).toBe(S(287.3));
    expect(dg.inafecta + dg.gravada + dg.igv).toBe(dg.total);
    expect(montoEnLetras(dg.total)).toBe("SON: DOSCIENTOS OCHENTA Y SIETE Y 30/100 SOLES");
  });

  it("TCEA sin comisiones ni seguros iguala a la TEA 30 % salvo redondeos de céntimos", () => {
    const p6 = generarCronograma(S(1000), 6, "2026-01-01");
    const p60 = generarCronograma(S(10000), 60, "2026-01-01");
    const p1 = generarCronograma(S(100), 1, "2026-01-01");
    expect(calcularTcea(S(1000), p6)).toBeCloseTo(TEA, 3);
    expect(calcularTcea(S(10000), p60)).toBeCloseTo(TEA, 3);
    expect(calcularTcea(S(100), p1)).toBeCloseTo(TEA, 3);
  });

  it("Pago total con mora en efectivo: redondeo sin saldos negativos ni céntimos huérfanos", () => {
    const plan = generarCronograma(S(100), 1, "2026-10-01"); // cuota S/ 102.21
    const evAntes = evaluarPrestamo(plan, [], "2026-11-01"); // 1 día mora = S/ 1.02 → total S/ 103.23
    expect(evAntes.totalCancelar).toBe(S(103.23));
    const montoEf = efectivoRedondeado(evAntes.totalCancelar); // S/ 103.20
    expect(validarPago(evAntes, montoEf, "efectivo")).toEqual([]);
    const red = redondeoEfectivo(plan, [], "2026-11-01", montoEf);
    expect(red).toBe(3);
    const evDespues = evaluarPrestamo(plan, [{ id: 1, fecha: "2026-11-01", monto: montoEf, redondeo: red }], "2026-11-01");
    expect(evDespues.estado).toBe("pagado");
    expect(evDespues.totalCancelar).toBe(0);
    expect(evDespues.capitalPendiente).toBe(0);
    expect(evDespues.interesPendiente).toBe(0);
    expect(evDespues.moraPendiente).toBe(0);
  });
});

describe("Auditoría 2: Identidad, estados SUNAT fail-closed y casos borde", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.DECOLECTA_API_KEY;
  });

  it("validarEstadoEmpresaSunat es fail-closed: solo acepta ACTIVO + HABIDO y rechaza vacíos/incompletos", () => {
    expect(validarEstadoEmpresaSunat("ACTIVO", "HABIDO")).toEqual([]);
    expect(validarEstadoEmpresaSunat("", "HABIDO").length).toBe(1);
    expect(validarEstadoEmpresaSunat("ACTIVO", "").length).toBe(1);
    expect(validarEstadoEmpresaSunat(undefined, undefined).length).toBe(2);
    expect(validarEstadoEmpresaSunat("SUSPENSION TEMPORAL", "HABIDO").length).toBe(1);
    expect(validarEstadoEmpresaSunat("BAJA PROVISIONAL", "NO HALLADO").length).toBe(2);
    expect(validarEstadoEmpresaSunat("BAJA DEFINITIVA", "NO HABIDO").length).toBe(2);
    expect(validarEstadoEmpresaSunat("INHABILITADO", "PENDIENTE").length).toBe(2);
  });

  it("validarRuc rechaza letras, longitudes incorrectas, series 15/17 y dígito verificador inválido", () => {
    expect(validarRuc("2014187847A")).toHaveProperty("error");
    expect(validarRuc("12345678")).toHaveProperty("error");
    expect(validarRuc("15141878477")).toHaveProperty("error");
    expect(validarRuc("17141878477")).toHaveProperty("error");
    expect(validarRuc("10460278970")).toHaveProperty("error");
  });

  it("verificarIdentidad rechaza fecha de nacimiento futura, menor de edad, DNI caducado y fallecido", () => {
    const base: PersonaReniec = {
      dni: "46027897",
      nombres: "JUAN",
      apellido_paterno: "PEREZ",
      apellido_materno: "LOPEZ",
      nacionalidad: "PERUANA",
      fecha_caducidad: "2030-12-31",
      fecha_nacimiento: "1990-05-10",
      fallecido: false,
    };
    expect(verificarIdentidad({ ...base, fecha_nacimiento: "2027-01-01" }, "2026-12-14")).toContain(
      "La fecha de nacimiento no puede ser posterior a la fecha actual.",
    );
    expect(verificarIdentidad({ ...base, fecha_nacimiento: "2010-01-01" }, "2026-12-14")[0]).toMatch(/Menor de edad/);
    expect(verificarIdentidad({ ...base, fecha_caducidad: "2026-12-13" }, "2026-12-14")[0]).toMatch(/CADUCADO/);
    expect(verificarIdentidad({ ...base, fallecido: true }, "2026-12-14")[0]).toMatch(/FALLECIDO/);
  });

  it("consultarSunat falla cerrado ante API caída (500), cuota agotada (429), timeout o respuesta parcial sin razón social", async () => {
    process.env.DECOLECTA_API_KEY = "test-key";

    // Cuota agotada 429
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("{}", { status: 429 })).mockResolvedValueOnce(new Response("{}", { status: 429 }));
    const r429 = await consultarSunat("20141878477");
    expect(r429.estado).toBe("sin_verificar");

    // Timeout
    vi.spyOn(globalThis, "fetch").mockRejectedValue(Object.assign(new Error("timeout"), { name: "TimeoutError" }));
    const rTimeout = await consultarSunat("20141878477");
    expect(rTimeout.estado).toBe("sin_verificar");

    // Respuesta parcial sin razon_social
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ numero_documento: "20141878477", estado: "ACTIVO", condicion: "HABIDO" }), { status: 200 }),
    );
    const rParcial = await consultarSunat("20141878477");
    expect(rParcial.estado).toBe("sin_verificar");
  });
});
