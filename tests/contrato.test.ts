import { describe, expect, it } from "vitest";
import { armarContrato, comprobanteDe, letrasSoles, MARCA_BORRADOR, numeroContrato, POR_COMPLETAR, solesConLetras, type DatosContrato } from "@/lib/contrato";
import { emisor, establecimiento, variableAgencia } from "@/lib/boleta";
import { calcularTcea, DIAS_PARA_EXTRAJUDICIAL, evaluarPrestamo, generarCronograma, TEA } from "@/lib/negocio";
import { sumarDias } from "@/lib/fechas";

const S = (soles: number) => Math.round(soles * 100);
const EMISOR = { ruc: "20612345679", razonSocial: "PRÉSTAMOS COSTA NORTE S.A.C.", nombreComercial: "Préstamos Costa Norte", domicilioFiscal: "Av. José Pardo N.° 123, Chimbote", demo: false };

function base(over: Partial<DatosContrato> = {}): DatosContrato {
  const capital = over.capital ?? S(3500);
  const plazo = over.plazo ?? 6;
  const fecha = over.fecha ?? "2026-12-14";
  return {
    codigo: "P-00031",
    fecha,
    agencia: "Chimbote",
    direccionAgencia: "Av. José Pardo N.° 123, Chimbote",
    asesor: "Asesora Demo",
    emisor: EMISOR,
    cliente: { tipo: "natural", nombre: "JUAN PÉREZ QUISPE", dni: "12345678", ruc: null, domicilio: "Jr. Los Pinos 123, Chimbote", representante: null },
    capital,
    plazo,
    plan: generarCronograma(capital, plazo, fecha),
    ...over,
  };
}

const texto = (c: ReturnType<typeof armarContrato>) =>
  [c.partes.prestamista, c.partes.cliente, ...c.clausulas.flatMap((x) => [x.titulo, ...x.parrafos])].join("\n");

describe("Contrato de préstamo", () => {
  it("persona natural: nombre, DNI y domicilio; boleta serie B", () => {
    const c = armarContrato(base());
    expect(c.partes.cliente).toContain("JUAN PÉREZ QUISPE");
    expect(c.partes.cliente).toContain("DNI N.° 12345678");
    expect(c.partes.cliente).toContain("Jr. Los Pinos 123, Chimbote");
    expect(c.comprobante).toBe("boleta");
    expect(texto(c)).toContain("Boleta de Venta Electrónica (serie B)");
    expect(c.partes.prestamista).toContain("RUC N.° 20612345679");
    expect(c.partes.prestamista).toContain("Agencia Chimbote");
    expect(c.numero).toBe("CT-P-00031");
    expect(c.lugarFecha).toMatch(/^Chimbote, .*14 de diciembre de 2026$/);
  });

  it("RUC 10: persona natural con DNI y RUC, sigue con boleta", () => {
    const c = armarContrato(base({ cliente: { tipo: "natural", nombre: "ANA RUIZ", dni: "45678912", ruc: "10456789121", domicilio: null, representante: null } }));
    expect(c.partes.cliente).toContain("DNI N.° 45678912 y RUC N.° 10456789121");
    expect(c.comprobante).toBe("boleta");
    expect(c.partes.cliente).toContain(POR_COMPLETAR); // sin domicilio en el sistema
    expect(c.domicilioPorCompletar).toBe(true);
  });

  it("empresa RUC 20: titular/deudora con domicilio fiscal y representante legal con DNI; factura serie F", () => {
    const c = armarContrato(base({
      cliente: {
        tipo: "empresa", nombre: "INVERSIONES DEL NORTE S.A.C.", dni: null, ruc: "20601234567", domicilio: "Av. Industrial 450, Trujillo",
        representante: { nombre: "MARÍA LÓPEZ DÍAZ", dni: "40123456", cargo: "GERENTE GENERAL" },
      },
    }));
    const cli = c.partes.cliente;
    expect(cli).toContain("INVERSIONES DEL NORTE S.A.C., con RUC N.° 20601234567");
    expect(cli).toContain("domicilio fiscal en Av. Industrial 450, Trujillo");
    expect(cli).toContain("MARÍA LÓPEZ DÍAZ, identificado(a) con DNI N.° 40123456 (identidad validada con RENIEC), en su calidad de GERENTE GENERAL");
    expect(cli).toContain("firma únicamente en nombre y representación de la empresa");
    expect(cli).toContain("La empresa es la titular del préstamo y la única deudora");
    expect(c.comprobante).toBe("factura");
    expect(texto(c)).toContain("Factura Electrónica (serie F) a nombre de la empresa");
    expect(texto(c)).toContain("su representante tiene poderes vigentes y DNI vigente");
  });

  it("montos en números y letras (PEN)", () => {
    expect(letrasSoles(S(3500))).toBe("TRES MIL QUINIENTOS Y 00/100 SOLES");
    expect(solesConLetras(S(1250.5))).toBe("S/ 1,250.50 (MIL DOSCIENTOS CINCUENTA Y 50/100 SOLES)");
    expect(letrasSoles(S(10000))).toBe("DIEZ MIL Y 00/100 SOLES");
    const c = armarContrato(base());
    expect(c.resumen.capitalLetras).toBe("TRES MIL QUINIENTOS Y 00/100 SOLES");
    expect(texto(c)).toContain("Monto del préstamo: S/ 3,500.00 (TRES MIL QUINIENTOS Y 00/100 SOLES), en moneda nacional: soles (PEN).");
    const total = c.datos.plan.reduce((a, x) => a + x.cuota, 0);
    expect(c.resumen.totalPagarLetras).toBe(letrasSoles(total));
  });

  it("plazo, periodicidad de 30 días, primera y última cuota", () => {
    const c = armarContrato(base({ plazo: 12 }));
    expect(c.resumen.numeroCuotas).toBe(12);
    expect(c.resumen.primeraCuota).toBe("13/01/2027"); // 14/12/2026 + 30 días
    expect(c.resumen.ultimaCuota).toBe("09/12/2027"); // + 360 días
    expect(texto(c)).toContain("12 meses, en 12 cuotas con periodicidad de 30 días");
  });

  it("TEA 30 %, tasa de 30 días 2.2104 %, TCEA igual a la TEA (sin comisiones ni seguros), sistema francés", () => {
    const c = armarContrato(base());
    expect(c.resumen.tea).toBe("30.00 %");
    expect(c.resumen.tasaPeriodo).toBe("2.2104 %");
    expect(c.resumen.tcea).toBe("30.00 %");
    expect(texto(c)).toContain("Es igual a la TEA porque el préstamo no tiene comisiones, seguros ni gastos (S/ 0.00)");
    expect(texto(c)).toContain("Sistema de amortización francés");
    // Antes el redondeo de céntimos daba 29.98 % o 26.82 %: ahora la TCEA es exactamente la TEA en cualquier monto y plazo.
    for (const [m, n] of [[1, 1], [10, 12], [100, 12], [10000, 60]] as const)
      expect(calcularTcea(S(m), generarCronograma(S(m), n, "2026-12-14"))).toBe(TEA);
    // Con gastos por cuota sí se calcula por TIR y supera a la TEA.
    expect(calcularTcea(S(1000), generarCronograma(S(1000), 6, "2026-12-14"), S(5))).toBeGreaterThan(TEA);
  });

  it("mora 1 % diario desde el día siguiente, detenida el resto del mes al amortizar y reanudada al mes siguiente", () => {
    const t = texto(armarContrato(base()));
    expect(t).toContain("desde el día siguiente al vencimiento se genera una mora de 1 % diario simple (365 % anual simple, sin capitalización) sobre la cuota vencida");
    expect(t).toContain("la mora se detiene desde ese día hasta el fin de ese mes y se reanuda el primer día del mes siguiente sobre el saldo");
    // El motor cumple lo que dice el contrato.
    const plan = generarCronograma(S(1000), 3, "2026-09-01"); // cuota 1 vence 01/10/2026
    expect(evaluarPrestamo(plan, [], "2026-10-01").moraPendiente).toBe(0);
    expect(evaluarPrestamo(plan, [], "2026-10-02").moraPendiente).toBeGreaterThan(0);
  });

  it("pago anticipado sin penalidad, imputación (mora primero y cuota más antigua) y medios de pago", () => {
    const t = texto(armarContrato(base()));
    expect(t).toContain("sin penalidad, comisión ni gasto alguno");
    expect(t).toContain("primero a la mora y luego a la cuota vencida más antigua");
    expect(t).toMatch(/en efectivo, por Yape .* o por transferencia/);
    expect(t).toContain("número de operación");
  });

  it("incumplimiento: bloqueo si moroso y extrajudicial/judicial tras UN AÑO sin pago (no 90 días)", () => {
    const t = texto(armarContrato(base()));
    expect(t).toContain("no podrá acceder a nuevos préstamos");
    expect(t).toContain(`Con un año (${DIAS_PARA_EXTRAJUDICIAL} días) de morosidad sin ningún pago, la deuda pasa a cobranza extrajudicial y, de ser el caso, judicial`);
    expect(t).not.toMatch(/\b90 días\b/);
    expect(DIAS_PARA_EXTRAJUDICIAL).toBe(365);
    const plan = generarCronograma(S(1000), 1, "2025-01-01");
    const venc = plan[0].vencimiento;
    expect(evaluarPrestamo(plan, [], sumarDias(venc, 90)).estado).toBe("moroso");
    expect(evaluarPrestamo(plan, [], sumarDias(venc, 365)).estado).toBe("extrajudicial");
  });

  it("tope de S/ 10,000 con ROS a la SBS, declaraciones y Ley 29733", () => {
    const t = texto(armarContrato(base()));
    expect(t).toContain("S/ 10,000.00 (DIEZ MIL Y 00/100 SOLES)");
    expect(t).toContain("(ROS)");
    expect(t).toContain("SBS");
    expect(t).toContain("su DNI está vigente");
    expect(t).toContain("Ley N.° 29733");
    expect(t).toContain("RENIEC y SUNAT");
  });

  it("cláusulas numeradas en orden y vista previa marcada como borrador", () => {
    const c = armarContrato(base({ codigo: null }));
    expect(c.borrador).toBe(true);
    expect(c.numero).toBeNull();
    expect(numeroContrato(null)).toBeNull();
    expect(c.clausulas.map((x) => x.numero)).toEqual(c.clausulas.map((_, i) => i + 1));
    expect(c.clausulas[0].ordinal).toBe("PRIMERA");
    expect(c.clausulas.map((x) => x.titulo)).toEqual([
      "PARTES", "OBJETO: MUTUO DINERARIO", "MONTO Y DESEMBOLSO", "PLAZO Y CUOTAS", "TASAS DE INTERÉS Y COSTO EFECTIVO",
      "HOJA RESUMEN Y CRONOGRAMA ANEXO", "MORA", "PAGO ANTICIPADO SIN PENALIDAD", "IMPUTACIÓN DE PAGOS", "MEDIOS DE PAGO Y COMPROBANTE",
      "INCUMPLIMIENTO Y COBRANZA", "TOPE DE CAPITAL Y REPORTE A LA SBS", "DECLARACIONES DEL CLIENTE", "PROTECCIÓN DE DATOS PERSONALES", "DOMICILIO Y JURISDICCIÓN",
    ]);
    expect(c.clausulas[14].ordinal).toBe("DECIMOQUINTA");
    expect(MARCA_BORRADOR).toBe("BORRADOR / VISTA PREVIA sin valor hasta registrar y firmar");
    expect(comprobanteDe({ tipo: "natural", ruc: "10456789121" })).toBe("boleta");
    expect(comprobanteDe({ tipo: "empresa", ruc: "20601234567" })).toBe("factura");
  });

  it("hoja resumen estilo SBS (Res. SBS 3274-2017 art. 25): TCEA, TEA y moratoria destacadas al inicio y datos completos", () => {
    const c = armarContrato(base({ plazo: 12 }));
    const f = Object.fromEntries(c.resumen.filas.map((x) => [x.concepto, x]));
    expect(c.resumen.filas.slice(0, 3).map((x) => x.concepto)).toEqual(["TCEA", "TEA compensatoria (fija)", "Tasa moratoria"]);
    expect(c.resumen.filas.slice(0, 3).every((x) => x.destacada)).toBe(true);
    expect(f["TCEA"].valor).toBe("30.00 %");
    expect(f["TEA compensatoria (fija)"].valor).toBe("30.00 %");
    expect(f["TEA compensatoria (fija)"].detalle).toContain("2.2104 %");
    expect(f["Tasa moratoria"].valor).toBe("1 % diario simple");
    expect(f["Tasa moratoria"].detalle).toContain("365 % anual simple");
    expect(f["Tasa moratoria"].detalle).toContain("se detiene desde ese día hasta el fin de ese mes");
    expect(f["Moneda"].valor).toBe("Soles (PEN)");
    expect(f["Plazo"].valor).toBe("12 meses");
    expect(f["Número de cuotas"].valor).toBe("12");
    expect(f["Periodicidad"].valor).toBe("Cada 30 días");
    expect(f["Comisiones, gastos y seguros"].valor).toBe("S/ 0.00");
    expect(f["Fecha de desembolso"].valor).toBe("14/12/2026");
    const total = c.datos.plan.reduce((a, x) => a + x.cuota, 0);
    const intereses = c.datos.plan.reduce((a, x) => a + x.interes, 0);
    expect(total).toBe(c.datos.capital + intereses); // total = capital + intereses (sin comisiones)
    expect(f["Total a pagar"].valor).toBe(c.resumen.totalPagar);
    expect(f["Total de intereses"].valor).toBe(c.resumen.totalIntereses);
  });

  it("borrador vs registrado: sin número antes de registrar; con número y fecha de desembolso después", () => {
    const b = armarContrato(base({ codigo: null }));
    expect(b.borrador).toBe(true);
    expect(b.numero).toBeNull();
    const r = armarContrato(base({ codigo: "P-00040", fecha: "2026-12-10" }));
    expect(r.borrador).toBe(false);
    expect(r.numero).toBe("CT-P-00040");
    expect(r.fechaDesembolso).toBe("10/12/2026");
    expect(texto(r)).toContain("el 10/12/2026, contra la firma de este contrato");
  });

  it("domicilio del sistema: si existe se imprime; si falta queda marcado para completar antes de firmar", () => {
    const con = armarContrato(base());
    expect(con.domicilioPorCompletar).toBe(false);
    expect(con.partes.cliente).toContain("con domicilio en Jr. Los Pinos 123, Chimbote");
    expect(con.partes.cliente).not.toContain("COMPLETAR");
    const sin = armarContrato(base({ cliente: { ...base().cliente, domicilio: "  " } }));
    expect(sin.domicilioPorCompletar).toBe(true);
    expect(sin.partes.cliente).toContain("[COMPLETAR ANTES DE FIRMAR");
  });

  it("RUC 20: el representante nunca es deudor ni adquirente de la factura", () => {
    const c = armarContrato(base({
      cliente: { tipo: "empresa", nombre: "INVERSIONES DEL NORTE S.A.C.", dni: null, ruc: "20601234567", domicilio: "Av. Industrial 450", representante: { nombre: "MARÍA LÓPEZ DÍAZ", dni: "40123456", cargo: null } },
    }));
    const t = texto(c);
    expect(t).toContain("no asume la deuda a título personal");
    expect(t).toContain("el representante legal solo firma en su nombre y no es deudor personal");
    expect(t).toContain("Factura Electrónica (serie F) a nombre de la empresa (RUC 20), nunca a nombre de su representante");
    expect(t).toContain("identidad validada con RENIEC");
  });

  it("prestamista configurable por variables de entorno; sin ellas queda marcado como demostración", () => {
    const antes = { ...process.env };
    try {
      for (const k of ["EMISOR_RUC", "EMISOR_RAZON_SOCIAL", "EMISOR_DOMICILIO_FISCAL", "AGENCIA_TRUJILLO_DIRECCION"]) delete process.env[k];
      expect(emisor().demo).toBe(true);
      expect(establecimiento("Trujillo").demo).toBe(true);
      expect(armarContrato(base({ emisor: emisor() })).datosDemo).toBe(true);
      process.env.EMISOR_RUC = "20999999991";
      process.env.EMISOR_RAZON_SOCIAL = "FINANCIERA REAL S.A.C.";
      process.env.EMISOR_DOMICILIO_FISCAL = "Calle Real 1, Lima";
      process.env[variableAgencia("Trujillo")] = "Av. España 100, Trujillo";
      const e = emisor();
      expect(e).toMatchObject({ ruc: "20999999991", razonSocial: "FINANCIERA REAL S.A.C.", domicilioFiscal: "Calle Real 1, Lima", demo: false });
      expect(establecimiento("Trujillo")).toEqual({ direccion: "Av. España 100, Trujillo", demo: false });
      const c = armarContrato(base({ emisor: e, agencia: "Trujillo", direccionAgencia: "Av. España 100, Trujillo", agenciaDemo: false }));
      expect(c.datosDemo).toBe(false);
      expect(c.partes.prestamista).toContain("FINANCIERA REAL S.A.C., con RUC N.° 20999999991");
    } finally {
      process.env = antes;
    }
  });

  it("firmas: lugar y fecha al cierre y datos de quien firma", () => {
    const c = armarContrato(base());
    expect(c.lugarFecha).toBe("Chimbote, lunes 14 de diciembre de 2026");
    expect(c.datos.asesor).toBe("Asesora Demo");
    expect(c.datos.cliente.dni).toBe("12345678");
  });
});
