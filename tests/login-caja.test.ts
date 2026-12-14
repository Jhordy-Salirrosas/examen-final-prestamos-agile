import { describe, expect, it } from "vitest";
import { arqueoCaja, describirCuotas, desglosarDenominaciones, edad, resumirCliente, validarRuc, validarSolicitud, validarTextoMonto, evaluarPrestamo, generarCronograma, validarPago, verificarIdentidad } from "@/lib/negocio";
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

describe("identidad: mayor de 18 (sin edad máxima), DNI vigente, fallecido y discrepancia Decolecta vs padrón", () => {
  const hoy = "2026-12-13";
  const p = { dni: "12345678", nombres: "ANA", apellido_paterno: "PÉREZ", apellido_materno: "RÍOS", nacionalidad: "PERUANA", fecha_caducidad: "2030-01-01", fallecido: false };
  it("calcula la edad cumplida", () => {
    expect(edad("2008-12-13", hoy)).toBe(18);
    expect(edad("2008-12-14", hoy)).toBe(17);
    expect(edad("1946-12-13", hoy)).toBe(80);
  });
  it("rechaza menores de 18 y no tiene tope de edad máxima", () => {
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "2008-12-13" }, hoy)).toEqual([]);
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "2008-12-14" }, hoy)[0]).toMatch(/Menor de edad: 17/);
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "1946-12-13", fecha_caducidad: null }, hoy)).toEqual([]);
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "1945-12-13", fecha_caducidad: null }, hoy)).toEqual([]);
    expect(verificarIdentidad({ ...p, fecha_nacimiento: "1930-01-01", fecha_caducidad: null }, hoy)).toEqual([]);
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

describe("sin mora", () => {
  it("el atraso no genera recargos: la deuda total sigue siendo capital + interés", () => {
    const plan = generarCronograma(S(1000), 1, "2025-01-01");
    for (const dias of [1, 100, 300]) {
      const ev = evaluarPrestamo(plan, [], sumarDias(plan[0].vencimiento, dias));
      expect(ev.totalCancelar).toBe(plan[0].cuota);
      expect(ev.estado).not.toBe("vigente");
    }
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

describe("RUC: 10 aceptado (extrae DNI), 20 rechazado", () => {
  it("RUC 10 válido devuelve el DNI de 8 dígitos centrales", () => {
    expect(validarRuc("10460278975")).toEqual({ dni: "46027897" });
  });
  it("RUC 20 (persona jurídica) se rechaza", () => {
    expect(validarRuc("20100070970")).toMatchObject({ error: expect.stringMatching(/RUC 20/) });
  });
  it("dígito verificador incorrecto, otras series y largo inválido se rechazan", () => {
    expect(validarRuc("10460278970")).toMatchObject({ error: expect.stringMatching(/verificador/) });
    expect(validarRuc("15460278975")).toMatchObject({ error: expect.stringMatching(/serie 10/) });
    expect(validarRuc("1046027897")).toMatchObject({ error: expect.stringMatching(/11 dígitos/) });
  });
  it("DNI y RUC 10 comparten el cupo de S/ 10 000 (mismo cliente por DNI)", () => {
    // Préstamo previo de S/ 7 000 registrado con el DNI: el RUC 10 del mismo DNI solo tiene S/ 3 000 de cupo.
    const plan = generarCronograma(S(7000), 6, "2026-12-01");
    const ev = evaluarPrestamo(plan, [], "2026-12-13");
    const cliente = resumirCliente([{ capital: S(7000), ev }]);
    expect(cliente.cupoDisponible).toBe(S(3000));
    expect(validarSolicitud({ monto: S(3500), plazo: 6, fecha: "2026-12-13" }, cliente, "2026-12-13").join(" ")).toMatch(/tope de S\/ 10 000/);
    expect(validarSolicitud({ monto: S(3000), plazo: 6, fecha: "2026-12-13" }, cliente, "2026-12-13")).toEqual([]);
  });
});

describe("nuevo préstamo: monto mínimo S/ 1 y bloqueos por estado", () => {
  const nuevo = resumirCliente([]);
  it("acepta S/ 1 y rechaza menos", () => {
    expect(validarSolicitud({ monto: S(1), plazo: 1, fecha: "2026-12-13" }, nuevo, "2026-12-13")).toEqual([]);
    expect(validarSolicitud({ monto: S(0.5), plazo: 1, fecha: "2026-12-13" }, nuevo, "2026-12-13")[0]).toMatch(/al menos S\/ 1/);
  });
  it("moroso y judicial no reciben otro préstamo aunque tengan cupo", () => {
    const plan = generarCronograma(S(500), 3, "2025-06-01");
    const moroso = resumirCliente([{ capital: S(500), ev: evaluarPrestamo(plan, [], "2025-08-15") }]);
    expect(moroso.estado).toBe("moroso");
    expect(validarSolicitud({ monto: S(100), plazo: 1, fecha: "2025-08-15" }, moroso, "2025-08-15").join(" ")).toMatch(/MOROSO/);
    const judicial = resumirCliente([{ capital: S(500), ev: evaluarPrestamo(plan, [], "2026-08-15") }]);
    expect(judicial.estado).toBe("extrajudicial");
    expect(validarSolicitud({ monto: S(100), plazo: 1, fecha: "2026-08-15" }, judicial, "2026-08-15").join(" ")).toMatch(/EXTRAJUDICIAL/);
  });
});

describe("cronograma: el total es la suma exacta de las cuotas (ajuste en la última)", () => {
  it("S/ 5 000 a 2 meses: la última cuota absorbe el redondeo", () => {
    const plan = generarCronograma(S(5000), 2, "2026-12-13");
    const total = plan.reduce((t, c) => t + c.cuota, 0);
    expect(plan.reduce((t, c) => t + c.amortizacion, 0)).toBe(S(5000));
    expect(total).toBe(plan[0].cuota + plan[1].cuota);
    const texto = describirCuotas(plan);
    if (plan[0].cuota === plan[1].cuota) expect(texto).toMatch(/^2 cuotas de/);
    else expect(texto).toMatch(/y la última de/);
  });
  it("describe la última cuota distinta", () => {
    expect(describirCuotas([{ cuota: 258319 }, { cuota: 258320 }])).toBe("1 cuota(s) de S/ 2,583.19 y la última de S/ 2,583.20");
    expect(describirCuotas([{ cuota: 100 }, { cuota: 100 }])).toBe("2 cuotas de S/ 1.00");
  });
});

describe("pagos: monto vacío, 1 decimal en efectivo y cuota más antigua primero", () => {
  it("mensajes de monto", () => {
    expect(validarTextoMonto("", "efectivo")).toEqual(["Ingrese el monto a pagar."]);
    expect(validarTextoMonto("10.55", "efectivo")[0]).toMatch(/1 decimal/);
    expect(validarTextoMonto("10.501", "efectivo")[0]).toMatch(/1 decimal/);
    expect(validarTextoMonto("10.5", "efectivo")).toEqual([]);
    expect(validarTextoMonto("10.55", "yape")).toEqual([]);
    expect(validarTextoMonto("10.555", "yape")[0]).toMatch(/2 decimales/);
  });
  it("con dos cuotas vencidas, el pago cubre la cuota 1 antes que la 2", () => {
    const plan = generarCronograma(S(1000), 3, "2026-06-01");
    const antes = evaluarPrestamo(plan, [], "2026-08-20");
    expect(antes.cuotas.filter((c) => c.situacion === "vencida").length).toBe(2);
    const ev = evaluarPrestamo(plan, [], "2026-08-20", S(50));
    const ap = ev.aplicaciones.get(-1)!;
    expect(ap.cuotas).toEqual([{ numero: 1, monto: S(50), completa: false }]);
  });
});

describe("judicial automático: un año moroso sin abonos", () => {
  it("pasa a judicial al cumplirse 365 días desde la cuota impaga, sin ningún pago", () => {
    const plan = generarCronograma(S(1000), 1, "2025-01-01");
    const venc = plan[0].vencimiento;
    expect(evaluarPrestamo(plan, [], sumarDias(venc, 364)).estado).toBe("moroso");
    const unAnio = evaluarPrestamo(plan, [], sumarDias(venc, 365));
    expect(unAnio.estado).toBe("extrajudicial");
    expect(unAnio.color).toBe("morado");
  });
  it("un abono reinicia el plazo del año", () => {
    const plan = generarCronograma(S(1000), 2, "2025-01-01");
    const abono = sumarDias(plan[0].vencimiento, 100);
    const ev = evaluarPrestamo(plan, [{ id: 1, fecha: abono, monto: S(10) }], sumarDias(plan[0].vencimiento, 400));
    expect(ev.estado).toBe("moroso");
  });
});

describe("fechas fuera de rango (origen de la caja con año 0272)", () => {
  it("rechaza años fuera de 2000–2100 en cualquier formato", async () => {
    const { esFechaValida, leerFecha } = await import("@/lib/fechas");
    expect(esFechaValida("0272-02-16")).toBe(false);
    expect(leerFecha("16/02/0272")).toBeNull();
    expect(leerFecha("16/02/1999")).toBeNull();
    expect(leerFecha("31/02/2026")).toBeNull();
    expect(leerFecha("16/02/2027")).toBe("2027-02-16");
  });
});

describe("Mercado Pago: referencia del pago", () => {
  it("ida y vuelta de la referencia, y rechaza textos ajenos", async () => {
    const { aReferencia, deReferencia } = await import("@/lib/mercadopago");
    const r = { prestamoId: 12, agenciaId: 2, usuarioId: 5, monto: 17250 };
    expect(aReferencia(r)).toBe("PCN-P12-A2-U5-M17250");
    expect(deReferencia(aReferencia(r))).toEqual(r);
    expect(deReferencia("LIBRE-123")).toBeNull();
    expect(deReferencia("PCN-P12-A2-U5-M17250; drop")).toBeNull();
  });

  it("la cuenta decide el modo: una cuenta real nunca usa Sandbox", async () => {
    const { decidirModo } = await import("@/lib/mercadopago");
    const real = { id: 1, prueba: false, alertas: [] }, prueba = { id: 2, prueba: true, alertas: [] };
    expect(decidirModo("APP_USR-x", real, null).sandbox).toBe(false);
    expect(decidirModo("APP_USR-x", real, true)).toMatchObject({ sandbox: false, motivo: "cuenta real (se ignora MP_SANDBOX=true)" });
    expect(decidirModo("APP_USR-x", prueba, null).sandbox).toBe(true);
    expect(decidirModo("APP_USR-x", prueba, false).sandbox).toBe(true);
    expect(decidirModo("TEST-x", null, null).sandbox).toBe(true);
    // Solo sin poder consultar la cuenta se usa MP_SANDBOX; por defecto, producción.
    expect(decidirModo("APP_USR-x", null, true).sandbox).toBe(true);
    expect(decidirModo("APP_USR-x", null, null).sandbox).toBe(false);
  });

  it("firma del webhook: sin secreto se acepta; con secreto exige x-signature válida", async () => {
    const { firmaWebhookValida } = await import("@/lib/mercadopago");
    const { createHmac } = await import("node:crypto");
    const antes = process.env.MP_WEBHOOK_SECRET;
    try {
      delete process.env.MP_WEBHOOK_SECRET;
      expect(await firmaWebhookValida(new Headers(), "123")).toBe(true);
      process.env.MP_WEBHOOK_SECRET = "secreto-de-prueba";
      const v1 = createHmac("sha256", "secreto-de-prueba").update("id:123;request-id:req-1;ts:1700;").digest("hex");
      expect(await firmaWebhookValida(new Headers({ "x-signature": `ts=1700,v1=${v1}`, "x-request-id": "req-1" }), "123")).toBe(true);
      expect(await firmaWebhookValida(new Headers({ "x-signature": `ts=1700,v1=${v1}`, "x-request-id": "otro" }), "123")).toBe(false);
      expect(await firmaWebhookValida(new Headers(), "123")).toBe(false);
    } finally {
      if (antes === undefined) delete process.env.MP_WEBHOOK_SECRET; else process.env.MP_WEBHOOK_SECRET = antes;
    }
  });

  it("alertas de la cuenta cobradora: domicilio pendiente y e-mail sin confirmar", async () => {
    const { alertasDeCuenta } = await import("@/lib/mercadopago");
    const a = alertasDeCuenta({ status: { billing: { allow: false, codes: ["address_pending"] }, sell: { allow: true, codes: [] }, confirmed_email: false, required_action: "" } });
    expect(a).toHaveLength(2);
    expect(a[0]).toContain("pendiente: domicilio");
    expect(alertasDeCuenta({ status: { billing: { allow: true, codes: [] }, sell: { allow: true, codes: [] }, confirmed_email: true } })).toEqual([]);
  });

  it("MP_SANDBOX se interpreta como true/false o vacío", async () => {
    const { modoSandboxExplicito } = await import("@/lib/mercadopago");
    expect(modoSandboxExplicito("true")).toBe(true);
    expect(modoSandboxExplicito(" 1 ")).toBe(true);
    expect(modoSandboxExplicito("false")).toBe(false);
    expect(modoSandboxExplicito("0")).toBe(false);
    expect(modoSandboxExplicito("")).toBeNull();
    expect(modoSandboxExplicito(undefined)).toBeNull();
  });
});

describe("Yape con QR: N.° de operación", () => {
  it("efectivo no lo pide; Yape lo exige solo con dígitos (6 a 12)", async () => {
    const { validarNroOperacion, MEDIOS_REGISTRO_DIRECTO } = await import("@/lib/negocio");
    expect(MEDIOS_REGISTRO_DIRECTO).toEqual(["efectivo", "yape", "transferencia"]);
    expect(validarNroOperacion("efectivo", "")).toEqual([]);
    expect(validarNroOperacion("yape", "")[0]).toMatch(/Ingrese el N.° de operación \(Yape\)/);
    expect(validarNroOperacion("yape", "12AB56")[0]).toMatch(/solo números/);
    expect(validarNroOperacion("yape", "12345")[0]).toMatch(/de 6 a 12/);
    expect(validarNroOperacion("yape", "12345678")).toEqual([]);
  });
});

describe("Transferencia: N.° de operación y banco de origen", () => {
  it("exige operación alfanumérica (4 a 20) y un banco de la lista", async () => {
    const { validarNroOperacion, validarBancoOrigen } = await import("@/lib/negocio");
    expect(validarNroOperacion("transferencia", "")[0]).toMatch(/Transferencia/);
    expect(validarNroOperacion("transferencia", "AB1")[0]).toMatch(/4 a 20/);
    expect(validarNroOperacion("transferencia", "OP 123")[0]).toMatch(/4 a 20/);
    expect(validarNroOperacion("transferencia", "BCP-0012345")).toEqual([]);
    expect(validarBancoOrigen("transferencia", "")[0]).toMatch(/banco/);
    expect(validarBancoOrigen("transferencia", "BCP")).toEqual([]);
    expect(validarBancoOrigen("yape", "")).toEqual([]);
  });
});
