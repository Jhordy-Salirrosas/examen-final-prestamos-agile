import { describe, expect, it } from "vitest";
import {
  cadenaQrSunat,
  domicilioEstablecimiento,
  emisor,
  fechaHoraEmision,
  montoEnLetras,
  separarIgv,
  serieCorrelativo,
} from "@/lib/boleta";
import { validarRuc } from "@/lib/negocio";

describe("boleta de venta electrónica SUNAT", () => {
  it("emisor con RUC válido, razón social y domicilio fiscal", () => {
    const e = emisor();
    expect(e.ruc).toMatch(/^20[0-9]{9}$/);
    expect(e.razonSocial.length).toBeGreaterThan(3);
    expect(e.domicilioFiscal).toContain("Chimbote");
    expect(domicilioEstablecimiento("TRUJILLO")).toContain("Trujillo");
  });

  it("serie B (boleta tipo 03) y serie F (factura tipo 01) con correlativo de 8 dígitos", () => {
    expect(serieCorrelativo("B001-00000001")).toEqual({ tipo: "boleta", codigoTipo: "03", serie: "B001", correlativo: "00000001" });
    expect(serieCorrelativo("B005-123")).toEqual({ tipo: "boleta", codigoTipo: "03", serie: "B005", correlativo: "00000123" });
    expect(serieCorrelativo("F002-00000001")).toEqual({ tipo: "factura", codigoTipo: "01", serie: "F002", correlativo: "00000001" });
    expect(serieCorrelativo("F001-42")).toEqual({ tipo: "factura", codigoTipo: "01", serie: "F001", correlativo: "00000042" });
    expect(() => serieCorrelativo("X001-00000001")).toThrow();
  });

  it("separa gravada e IGV 18 % sin cambiar el total", () => {
    expect(separarIgv(11800)).toEqual({ gravada: 10000, igv: 1800, total: 11800 });
    const r = separarIgv(12345);
    expect(r.gravada + r.igv).toBe(12345);
    expect(r.gravada).toBe(10462);
    expect(r.igv).toBe(1883);
  });

  it("monto total en letras y moneda PEN", () => {
    expect(montoEnLetras(11800)).toBe("SON: CIENTO DIECIOCHO Y 00/100 SOLES");
    expect(montoEnLetras(123456)).toBe("SON: MIL DOSCIENTOS TREINTA Y CUATRO Y 56/100 SOLES");
    expect(montoEnLetras(100)).toBe("SON: UNO Y 00/100 SOLES");
    expect(montoEnLetras(0)).toBe("SON: CERO Y 00/100 SOLES");
  });

  it("fecha y hora de emisión en America/Lima", () => {
    expect(fechaHoraEmision("2026-12-14T17:30:45.000Z")).toEqual({
      fecha: "14/12/2026", hora: "12:30:45", fechaIso: "2026-12-14",
    });
  });

  it("cadena QR SUNAT: Boleta tipo 03 con DNI (1) y Factura tipo 01 con RUC 20 (6)", () => {
    const boleta = cadenaQrSunat({
      ruc: "20612345679", serie: "B001", correlativo: "00000001",
      igvCentimos: 1800, totalCentimos: 11800,
      fechaIso: "2026-12-14", dniCliente: "45678912", hash: "abc123=",
    });
    expect(boleta).toBe("20612345679|03|B001|00000001|18.00|118.00|2026-12-14|1|45678912|abc123=|");

    const factura = cadenaQrSunat({
      ruc: "20612345679", tipoComprobante: "01", serie: "F002", correlativo: "00000001",
      igvCentimos: 1800, totalCentimos: 11800,
      fechaIso: "2026-12-14", tipoDocCliente: "6", docCliente: "20141878477", hash: "xyz789=",
    });
    expect(factura).toBe("20612345679|01|F002|00000001|18.00|118.00|2026-12-14|6|20141878477|xyz789=|");
  });
});

describe("boleta: IGV solo sobre el interés (el capital no es venta)", () => {
  it("cuota completa: interés gravado con IGV incluido, capital no afecto, total = lo cobrado", async () => {
    const { desglosarPago } = await import("@/lib/boleta");
    const d = desglosarPago([{ numero: 1, monto: 50000 }], new Map([[1, 11800]]), new Map(), 0, false);
    expect(d.lineas).toEqual([{ numero: 1, interes: 11800, capital: 38200 }]);
    expect(d.inafecta).toBe(38200);
    expect(d.gravada).toBe(10000);
    expect(d.igv).toBe(1800);
    expect(d.total).toBe(50000);
  });
  it("pagos parciales: el primero cubre el interés; el segundo ya es solo capital", async () => {
    const { desglosarPago } = await import("@/lib/boleta");
    const i = new Map([[1, 11800]]);
    expect(desglosarPago([{ numero: 1, monto: 10000 }], i, new Map(), 0, false).lineas[0]).toEqual({ numero: 1, interes: 10000, capital: 0 });
    expect(desglosarPago([{ numero: 1, monto: 20000 }], i, new Map([[1, 10000]]), 0, false).lineas[0]).toEqual({ numero: 1, interes: 1800, capital: 18200 });
  });
  it("redondeo en efectivo se descuenta del capital; empresa supervisada por la SBS: interés exonerado", async () => {
    const { desglosarPago } = await import("@/lib/boleta");
    const r = desglosarPago([{ numero: 1, monto: 50005 }], new Map([[1, 11800]]), new Map(), 5, false);
    expect(r.total).toBe(50000);
    expect(r.inafecta).toBe(38200);
    const ex = desglosarPago([{ numero: 1, monto: 50000 }], new Map([[1, 11800]]), new Map(), 0, true);
    expect([ex.exonerada, ex.gravada, ex.igv, ex.total]).toEqual([11800, 0, 0, 50000]);
  });
});

describe("boleta: la mora va aparte y no afecta a IGV", () => {
  it("mora + cuota: no afecta = capital + mora; IGV solo del interés; total = lo cobrado", async () => {
    const { desglosarPago } = await import("@/lib/boleta");
    const d = desglosarPago([{ numero: 1, monto: 50000 }], new Map([[1, 11800]]), new Map(), 0, false, 1500);
    expect(d.mora).toBe(1500);
    expect(d.inafecta).toBe(38200 + 1500);
    expect(d.igv).toBe(1800);
    expect(d.total).toBe(51500);
  });
});
