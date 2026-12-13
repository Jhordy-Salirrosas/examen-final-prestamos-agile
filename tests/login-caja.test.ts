import { describe, expect, it } from "vitest";
import { arqueoCaja, desglosarDenominaciones, edad, evaluarPrestamo, generarCronograma, validarPago, verificarIdentidad } from "@/lib/negocio";
import { crearToken, firmarDatos, hashClave, leerDatos, leerToken, verificarClave } from "@/lib/auth";
import { leerFecha, formatoFecha, sumarDias } from "@/lib/fechas";
import { DENOMINACIONES, precintoHermes, remesaApertura, separarCierres } from "@/lib/caja";
import { detectarDiscrepanciaPadron } from "@/lib/reniec";

process.env.SESSION_SECRET = "secreto-de-prueba-para-vitest-123";
const S = (soles: number) => Math.round(soles * 100);

describe("login: claves y sesión firmada", () => {
  it("la clave se guarda con hash scrypt y se verifica", () => {
    const h = hashClave("trujillo2026");
    expect(h).not.toContain("trujillo2026");
    expect(verificarClave("trujillo2026", h)).toBe(true);
    expect(verificarClave("otra", h)).toBe(false);
    expect(verificarClave("x", null)).toBe(false);
  });
  it("el token de sesión no se puede alterar y expira", () => {
    const t = crearToken(2);
    expect(leerToken(t)).toBe(2);
    expect(leerToken(t.replace(/^2\./, "6."))).toBeNull(); // cambiar de asesor a gerente invalida la firma
    expect(leerToken(t, Date.now() + 13 * 3600 * 1000)).toBeNull(); // 12 h de duración
    expect(leerToken(undefined)).toBeNull();
  });
  it("datos firmados (identidad RENIEC) no se pueden falsificar", () => {
    const t = firmarDatos({ dni: "12345678" }, 60);
    expect(leerDatos<{ dni: string }>(t)?.dni).toBe("12345678");
    const [c, f] = t.split(".");
    const falso = Buffer.from(JSON.stringify({ d: { dni: "99999999" }, e: 9e9 })).toString("base64url");
    expect(leerDatos(`${falso}.${f}`)).toBeNull();
    expect(leerDatos(`${c}.x${f}`)).toBeNull();
  });
});

describe("identidad: edad 18–80, DNI vigente, fallecido y discrepancia Decolecta vs padrón", () => {
  const hoy = "2026-12-13";
  const p = { dni: "12345678", nombres: "ANA", apellido_paterno: "PÉREZ", apellido_materno: "RÍOS", nacionalidad: "PERUANA", fecha_caducidad: "2030-01-01", fallecido: false };
  it("calcula la edad cumplida", () => {
    expect(edad("2008-12-13", hoy)).toBe(18);
    expect(edad("2008-12-14", hoy)).toBe(17);
    expect(edad("1946-12-13", hoy)).toBe(80);
  });
  it("rechaza menores de 18 y mayores de 80", () => {
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "2008-12-13" }, hoy)).toEqual([]);
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "2008-12-14" }, hoy)[0]).toMatch(/Edad fuera de rango: 17/);
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "1946-12-13", fecha_caducidad: null }, hoy)).toEqual([]);
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "1945-12-13", fecha_caducidad: null }, hoy)[0]).toMatch(/81 años/);
  });
  it("DNI sin caducidad solo para mayores de 60; caducado y fallecido se rechazan", () => {
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "1990-01-01", fecha_caducidad: null }, hoy)).toHaveLength(1);
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "1990-01-01", fecha_caducidad: "2026-12-12" }, hoy)[0]).toMatch(/CADUCADO/);
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "1990-01-01", fallecido: true }, hoy).join()).toMatch(/FALLECID/i);
  });
  it("detecta discrepancia cuando Decolecta devuelve un nombre distinto al padrón", () => {
    const padron = { nombres: "JOSÉ", apellido_paterno: "PEÑA", apellido_materno: "ÑAUPARI" };
    expect(detectarDiscrepanciaPadron(padron, null)).toBeNull();
    expect(detectarDiscrepanciaPadron({ nombres: "josé", apellido_paterno: "peña", apellido_materno: "ñaupari" }, padron)).toBeNull();
    expect(
      detectarDiscrepanciaPadron({ nombres: "CARLOS", apellido_paterno: "RAMÍREZ", apellido_materno: "SOTO" }, padron),
    ).toEqual({
      reniec: "CARLOS RAMÍREZ SOTO",
      padron: "JOSÉ PEÑA ÑAUPARI",
    });
  });
});

describe("tope de mora", () => {
  it("la mora acumulada nunca supera el capital pendiente", () => {
    const plan = generarCronograma(S(1000), 1, "2025-01-01");
    for (const dias of [100, 200, 400]) {
      const ev = evaluarPrestamo(plan, [], sumarDias(plan[0].vencimiento, dias));
      expect(ev.moraPendiente).toBeLessThanOrEqual(ev.capitalPendiente);
    }
    const lejos = evaluarPrestamo(plan, [], sumarDias(plan[0].vencimiento, 300));
    expect(lejos.moraPendiente).toBe(lejos.capitalPendiente);
    expect(lejos.moraTopada).toBe(true);
    const cerca = evaluarPrestamo(plan, [], sumarDias(plan[0].vencimiento, 10));
    expect(cerca.moraTopada).toBe(false);
    expect(cerca.moraPendiente).toBeLessThan(cerca.capitalPendiente);
  });
});

describe("caja: arqueo esperado vs declarado, Hermes y separación de cierres", () => {
  it("efectivo esperado = inicial + remesas + cobros en efectivo − envíos − desembolsos", () => {
    const a = arqueoCaja([
      { tipo: "apertura", monto: S(5000), medio: "efectivo" },
      { tipo: "remesa_ingreso", monto: S(2000), medio: "efectivo" },
      { tipo: "cobro", monto: S(300.5), medio: "efectivo" },
      { tipo: "cobro", monto: S(150), medio: "yape" },
      { tipo: "desembolso", monto: S(3000), medio: "efectivo" },
      { tipo: "remesa_salida", monto: S(1000), medio: "efectivo" },
    ]);
    expect(a.esperado).toBe(S(3300.5));
    expect(a.cobrosDigitales).toBe(S(150));
  });
  it("código de remesa y precinto Hermes de apertura por agencia y fecha", () => {
    expect(remesaApertura(2, "B002", "2026-12-13")).toEqual({
      codigo: "REM-B002-131226",
      precinto: "HER-B002-131226",
      monto: S(8000),
    });
    expect(precintoHermes("REM-B001-010526")).toBe("HER-B001-010526");
  });
  it("separa cajas cerradas de cajas abiertas hoy sin mezclarlas en cierres", () => {
    const { cerradas, abiertas } = separarCierres([
      { id: 1, estado: "abierta" as const },
      { id: 2, estado: "cerrada" as const },
      { id: 3, estado: "cerrada" as const },
    ]);
    expect(cerradas.map((c) => c.id)).toEqual([2, 3]);
    expect(abiertas.map((c) => c.id)).toEqual([1]);
  });
  it("arqueo automático cuadra S/ 7,680 en un clic y excluye céntimos de 0.01", () => {
    expect(DENOMINACIONES).not.toContain(0.01);
    const desglose = desglosarDenominaciones(S(7680), DENOMINACIONES);
    expect(desglose).toEqual({ "200": 38, "50": 1, "20": 1, "10": 1 });
    const total = Object.entries(desglose).reduce((t, [v, n]) => t + Math.round(Number(v) * 100) * n, 0);
    expect(total).toBe(S(7680));
  });
});

describe("precisión de pago y validación de monto vacío", () => {
  const plan = generarCronograma(S(1000), 3, "2026-12-01");
  const ev = evaluarPrestamo(plan, [], "2026-12-10");
  it("muestra 'Ingrese monto mayor a cero.' cuando el monto está vacío o es 0", () => {
    expect(validarPago(ev, 0, "efectivo")).toContain("Ingrese monto mayor a cero.");
  });
  it("exige 1 decimal (múltiplos de S/ 0.10) en efectivo y permite 2 decimales en Yape y transferencia", () => {
    expect(validarPago(ev, S(100.05), "efectivo")[0]).toMatch(/1 decimal \(múltiplos de S\/ 0\.10\)/);
    expect(validarPago(ev, S(100.1), "efectivo")).toEqual([]);
    expect(validarPago(ev, S(100.05), "yape")).toEqual([]);
    expect(validarPago(ev, S(100.05), "transferencia")).toEqual([]);
  });
});

describe("fechas en formato dd/mm/aaaa y retroceso de fechas", () => {
  it("lee dd/mm/aaaa, retrocede días y rechaza fechas inválidas", () => {
    expect(leerFecha("05/03/2027")).toBe("2027-03-05");
    expect(leerFecha("5/3/2027")).toBe("2027-03-05");
    expect(leerFecha("2027-03-05")).toBe("2027-03-05");
    expect(leerFecha("31/02/2027")).toBeNull();
    expect(leerFecha("03/05")).toBeNull();
    expect(formatoFecha("2027-03-05")).toBe("05/03/2027");
    expect(sumarDias("2026-12-13", -1)).toBe("2026-12-12");
    expect(sumarDias("2026-12-13", -7)).toBe("2026-12-06");
    expect(sumarDias("2026-12-13", -30)).toBe("2026-11-13");
  });
});
