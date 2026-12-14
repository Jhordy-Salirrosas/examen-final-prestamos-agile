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

  it("serie B y correlativo de 8 dígitos", () => {
    expect(serieCorrelativo("B001-00000001")).toEqual({ serie: "B001", correlativo: "00000001" });
    expect(serieCorrelativo("B005-123")).toEqual({ serie: "B005", correlativo: "00000123" });
    expect(() => serieCorrelativo("F001-00000001")).toThrow();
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

  it("cadena QR con formato SUNAT tipo 03 y hash", () => {
    const cadena = cadenaQrSunat({
      ruc: "20612345679", serie: "B001", correlativo: "00000001",
      igvCentimos: 1800, totalCentimos: 11800,
      fechaIso: "2026-12-14", dniCliente: "45678912", hash: "abc123=",
    });
    expect(cadena).toBe("20612345679|03|B001|00000001|18.00|118.00|2026-12-14|1|45678912|abc123=|");
  });
});
