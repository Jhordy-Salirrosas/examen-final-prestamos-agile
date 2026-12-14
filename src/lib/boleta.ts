// Boleta (03) y factura (01) electrónicas SUNAT.
// Los importes del sistema ya incluyen IGV y se manejan en céntimos;
// aquí se separan la operación gravada y el IGV (18 %) sin cambiar el total.
// Los datos del emisor (prestamista) y de sus agencias se configuran por variables de entorno (Vercel):
//   EMISOR_RUC, EMISOR_RAZON_SOCIAL, EMISOR_NOMBRE_COMERCIAL, EMISOR_DOMICILIO_FISCAL y
//   AGENCIA_<NOMBRE>_DIRECCION (p. ej. AGENCIA_TRUJILLO_DIRECCION).
// Si falta alguno se usan los datos de DEMOSTRACIÓN del examen (DATOS_DEMO) y el emisor queda marcado con
// demo = true: la boleta, la factura y el contrato lo avisan en pantalla y en el papel.

export interface Emisor {
  ruc: string;
  razonSocial: string;
  nombreComercial: string;
  domicilioFiscal: string;
  /** true si falta alguna variable EMISOR_*: se están usando datos de demostración. */
  demo: boolean;
}

/** Únicos valores de demostración (solo se usan si faltan las variables de entorno). */
export const DATOS_DEMO = {
  ruc: "20612345679",
  razonSocial: "PRÉSTAMOS COSTA NORTE S.A.C.",
  nombreComercial: "Préstamos Costa Norte",
  domicilioFiscal: "Av. José Pardo N.° 123, Chimbote, Santa, Áncash",
  agencias: {
    CHIMBOTE: "Av. José Pardo N.° 123, Chimbote, Santa, Áncash",
    TRUJILLO: "Jr. Pizarro N.° 456, Trujillo, Trujillo, La Libertad",
    CHICLAYO: "Av. Balta N.° 789, Chiclayo, Chiclayo, Lambayeque",
    PIURA: "Av. Sánchez Cerro N.° 321, Piura, Piura, Piura",
    TUMBES: "Jr. Bolívar N.° 654, Tumbes, Tumbes, Tumbes",
  } as Record<string, string>,
} as const;

const env = (k: string) => (process.env[k] ?? "").trim();

export function emisor(): Emisor {
  const ruc = env("EMISOR_RUC");
  const razonSocial = env("EMISOR_RAZON_SOCIAL");
  const domicilioFiscal = env("EMISOR_DOMICILIO_FISCAL");
  return {
    ruc: ruc || DATOS_DEMO.ruc,
    razonSocial: razonSocial || DATOS_DEMO.razonSocial,
    nombreComercial: env("EMISOR_NOMBRE_COMERCIAL") || DATOS_DEMO.nombreComercial,
    domicilioFiscal: domicilioFiscal || DATOS_DEMO.domicilioFiscal,
    demo: !ruc || !razonSocial || !domicilioFiscal,
  };
}

/** Clave de la variable de entorno con la dirección de una agencia: AGENCIA_TRUJILLO_DIRECCION. */
export function variableAgencia(agencia: string): string {
  const k = agencia.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]+/g, "_");
  return `AGENCIA_${k}_DIRECCION`;
}

/** Dirección del establecimiento (agencia) donde se emite el comprobante o se firma el contrato. */
export function establecimiento(agencia: string): { direccion: string; demo: boolean } {
  const propia = env(variableAgencia(agencia));
  if (propia) return { direccion: propia, demo: false };
  return { direccion: DATOS_DEMO.agencias[agencia.trim().toUpperCase()] ?? emisor().domicilioFiscal, demo: true };
}

export function domicilioEstablecimiento(agencia: string): string {
  return establecimiento(agencia).direccion;
}

export const TASA_IGV = 0.18;

/** Separa un total (céntimos, IGV incluido) en gravada + IGV. */
export function separarIgv(totalCentimos: number): { gravada: number; igv: number; total: number } {
  const gravada = Math.round(totalCentimos / (1 + TASA_IGV));
  return { gravada, igv: totalCentimos - gravada, total: totalCentimos };
}

export type TipoComprobanteSunat = "boleta" | "factura";

/** Serie (B + 3 dígitos para boleta; F + 3 dígitos para factura) y correlativo (8 dígitos). */
export function serieCorrelativo(comprobante: string): {
  tipo: TipoComprobanteSunat;
  codigoTipo: "03" | "01";
  serie: string;
  correlativo: string;
} {
  const m = /^([BF]\d{3})-(\d{1,8})$/.exec(comprobante.trim().toUpperCase());
  if (m === null) throw new Error("Comprobante sin serie B o F válida: " + comprobante);
  const serie = m[1];
  const esFactura = serie.startsWith("F");
  return {
    tipo: esFactura ? "factura" : "boleta",
    codigoTipo: esFactura ? "01" : "03",
    serie,
    correlativo: m[2].padStart(8, "0"),
  };
}

const UNIDADES = ["", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE", "DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISÉIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE", "VEINTE", "VEINTIUNO", "VEINTIDÓS", "VEINTITRÉS", "VEINTICUATRO", "VEINTICINCO", "VEINTISÉIS", "VEINTISIETE", "VEINTIOCHO", "VEINTINUEVE"];
const DECENAS = ["", "", "", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
const CENTENAS = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"];

function menorQueMil(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "CIEN";
  const partes: string[] = [];
  const c = Math.floor(n / 100);
  const resto = n % 100;
  if (c > 0) partes.push(CENTENAS[c]);
  if (resto > 0) {
    if (resto < 30) partes.push(UNIDADES[resto]);
    else {
      const d = Math.floor(resto / 10);
      const u = resto % 10;
      partes.push(u === 0 ? DECENAS[d] : DECENAS[d] + " Y " + UNIDADES[u]);
    }
  }
  return partes.join(" ");
}

function enteroEnLetras(n: number): string {
  if (n === 0) return "CERO";
  const millones = Math.floor(n / 1000000);
  const miles = Math.floor((n % 1000000) / 1000);
  const resto = n % 1000;
  const partes: string[] = [];
  if (millones > 0) partes.push(millones === 1 ? "UN MILLÓN" : menorQueMil(millones) + " MILLONES");
  if (miles > 0) partes.push(miles === 1 ? "MIL" : menorQueMil(miles) + " MIL");
  if (resto > 0) partes.push(menorQueMil(resto));
  return partes.join(" ");
}

/** SON: CIENTO DIECIOCHO Y 00/100 SOLES, a partir de céntimos. */
export function montoEnLetras(totalCentimos: number): string {
  const signo = totalCentimos < 0 ? "MENOS " : "";
  const abs = Math.abs(Math.round(totalCentimos));
  const solesEnteros = Math.floor(abs / 100);
  const centimos = String(abs % 100).padStart(2, "0");
  return "SON: " + signo + enteroEnLetras(solesEnteros) + " Y " + centimos + "/100 SOLES";
}

/** Fecha y hora de emisión en America/Lima a partir de creado_en. */
export function fechaHoraEmision(creadoEn: string): { fecha: string; hora: string; fechaIso: string } {
  const instante = new Date(creadoEn);
  if (Number.isNaN(instante.getTime())) {
    const fechaIso = creadoEn.slice(0, 10);
    const p = fechaIso.split("-");
    return { fecha: p[2] + "/" + p[1] + "/" + p[0], hora: "00:00:00", fechaIso };
  }
  const partes = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(instante);
  const v = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "00";
  const hora = v("hour") === "24" ? "00" : v("hour");
  return {
    fecha: v("day") + "/" + v("month") + "/" + v("year"),
    hora: hora + ":" + v("minute") + ":" + v("second"),
    fechaIso: v("year") + "-" + v("month") + "-" + v("day"),
  };
}

const conDosDecimales = (centimos: number) => (centimos / 100).toFixed(2);

/**
 * Cadena del código QR según el formato SUNAT para comprobantes electrónicos:
 * RUC|tipo (01 factura / 03 boleta)|serie|correlativo|IGV|total|fecha|tipo doc. adquirente (6 RUC / 1 DNI)|n.° doc.|hash|
 */
export function cadenaQrSunat(datos: {
  ruc: string;
  tipoComprobante?: "01" | "03";
  serie: string;
  correlativo: string;
  igvCentimos: number;
  totalCentimos: number;
  fechaIso: string;
  tipoDocCliente?: "1" | "6";
  docCliente?: string;
  dniCliente?: string;
  hash: string;
}): string {
  const tipo = datos.tipoComprobante ?? (datos.serie.startsWith("F") ? "01" : "03");
  const tipoDoc = datos.tipoDocCliente ?? (tipo === "01" ? "6" : "1");
  const doc = datos.docCliente ?? datos.dniCliente ?? "";
  return [
    datos.ruc, tipo, datos.serie, datos.correlativo,
    conDosDecimales(datos.igvCentimos), conDosDecimales(datos.totalCentimos),
    datos.fechaIso, tipoDoc, doc, datos.hash, "",
  ].join("|");
}

/**
 * Exoneración de IGV de los intereses: solo para empresas supervisadas por la SBS (Apéndice II de la Ley del IGV).
 * Una S.A.C. que presta con recursos propios no lo está: sus intereses van gravados (EMISOR_SUPERVISADO_SBS=true lo cambia).
 */
export function interesesExonerados(): boolean {
  return process.env.EMISOR_SUPERVISADO_SBS === "true";
}

export interface LineaPagoCuota {
  numero: number;
  interes: number; // céntimos (IGV incluido si es gravado)
  capital: number; // céntimos: amortización, no es venta → no afecta a IGV
}

/**
 * Desglose tributario de un pago de cuotas (SUNAT): la devolución del capital no es una venta y no lleva IGV;
 * solo el interés es el servicio. Dentro de cada cuota el pago cubre primero el interés y luego el capital.
 * `pagadoAntes` = lo ya aplicado a cada cuota por pagos anteriores. El redondeo en efectivo (descuento) se descuenta
 * primero del capital. La mora pagada va aparte (no afecta). El total del desglose es exactamente lo cobrado.
 */
export function desglosarPago(
  cuotas: { numero: number; monto: number }[],
  interesPorCuota: Map<number, number>,
  pagadoAntes: Map<number, number>,
  redondeo: number,
  exonerado = interesesExonerados(),
  mora = 0,
) {
  const lineas: LineaPagoCuota[] = cuotas.map((c) => {
    const interesPendiente = Math.max(0, (interesPorCuota.get(c.numero) ?? 0) - (pagadoAntes.get(c.numero) ?? 0));
    const interes = Math.min(c.monto, interesPendiente);
    return { numero: c.numero, interes, capital: c.monto - interes };
  });
  let capital = lineas.reduce((s, l) => s + l.capital, 0);
  let interes = lineas.reduce((s, l) => s + l.interes, 0);
  const desdeCapital = Math.min(capital, redondeo);
  capital -= desdeCapital;
  interes -= Math.min(interes, redondeo - desdeCapital);
  const { gravada, igv } = exonerado ? { gravada: 0, igv: 0 } : separarIgv(interes);
  // Mora (interés moratorio): es indemnizatoria, no retribuye un servicio → no afecta a IGV.
  return { lineas, capital, interes, mora, inafecta: capital + mora, gravada, exonerada: exonerado ? interes : 0, igv, total: capital + interes + mora };
}
