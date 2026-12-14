// Contrato de préstamo (mutuo dinerario) con hoja resumen y cronograma.
// Funciones puras: el mismo armado sirve para la vista previa ANTES de registrar (datos del formulario)
// y para el contrato del préstamo registrado (datos guardados en la base).

import { montoEnLetras, type Emisor } from "./boleta";
import { formatoFecha, formatoFechaLarga, type Fecha } from "./fechas";
import {
  calcularTcea,
  DIAS_ENTRE_CUOTAS,
  DIAS_PARA_EXTRAJUDICIAL,
  MORA_DIARIA,
  soles,
  TASA_PERIODO,
  TEA,
  TOPE_CAPITAL,
  type Centimos,
  type CuotaPlan,
} from "./negocio";

export interface ParteCliente {
  tipo: "natural" | "empresa";
  /** Persona natural: nombre completo. Empresa: razón social. */
  nombre: string;
  /** DNI de la persona natural (también si se identificó con RUC 10). */
  dni: string | null;
  /** RUC 10 (persona natural con negocio) o RUC 20 (empresa). */
  ruc: string | null;
  /** Domicilio (persona natural) o domicilio fiscal (empresa). */
  domicilio: string | null;
  /** Solo empresa: quien firma en su representación. */
  representante: { nombre: string; dni: string; cargo: string | null } | null;
}

export interface DatosContrato {
  /** Código del préstamo (P-00025); null en la vista previa antes de registrar. */
  codigo: string | null;
  fecha: Fecha;
  agencia: string;
  direccionAgencia: string;
  asesor: string;
  emisor: Emisor;
  cliente: ParteCliente;
  capital: Centimos;
  plazo: number;
  plan: CuotaPlan[];
}

export interface Clausula {
  numero: number;
  ordinal: string;
  titulo: string;
  parrafos: string[];
}

export interface ContratoArmado {
  borrador: boolean;
  numero: string;
  titulo: string;
  lugarFecha: string;
  datos: DatosContrato;
  partes: { prestamista: string; cliente: string };
  resumen: {
    capital: string;
    capitalLetras: string;
    cuota: string;
    cuotaLetras: string;
    totalIntereses: string;
    totalPagar: string;
    totalPagarLetras: string;
    tea: string;
    tasaPeriodo: string;
    tcea: string;
    moraDiaria: string;
    primeraCuota: string;
    ultimaCuota: string;
    numeroCuotas: number;
  };
  clausulas: Clausula[];
  comprobante: "boleta" | "factura";
}

const ORDINALES = [
  "PRIMERA", "SEGUNDA", "TERCERA", "CUARTA", "QUINTA", "SEXTA", "SÉPTIMA", "OCTAVA", "NOVENA", "DÉCIMA",
  "UNDÉCIMA", "DUODÉCIMA", "DECIMOTERCERA", "DECIMOCUARTA", "DECIMOQUINTA",
];

const pct = (x: number, dec = 2) => `${(x * 100).toFixed(dec)} %`;

/** "TRES MIL QUINIENTOS Y 00/100 SOLES" (sin el "SON:" de la boleta). */
export function letrasSoles(c: Centimos): string {
  return montoEnLetras(c).replace(/^SON:\s*/, "");
}

/** Monto en números y letras: "S/ 3,500.00 (TRES MIL QUINIENTOS Y 00/100 SOLES)". */
export function solesConLetras(c: Centimos): string {
  return `${soles(c)} (${letrasSoles(c)})`;
}

export const numeroContrato = (codigo: string | null) => (codigo ? `CT-${codigo}` : "BORRADOR (se numera al registrar)");

/** Comprobante de cada pago: empresa RUC 20 → Factura (serie F); DNI o RUC 10 → Boleta (serie B). */
export function comprobanteDe(c: Pick<ParteCliente, "tipo" | "ruc">): "boleta" | "factura" {
  return c.tipo === "empresa" && Boolean(c.ruc?.startsWith("20")) ? "factura" : "boleta";
}

function describirCliente(c: ParteCliente): string {
  const dom = c.domicilio?.trim() || "______________________________ (completar a mano)";
  if (c.tipo === "empresa") {
    const r = c.representante;
    const rep = r
      ? `debidamente representada por ${r.nombre}, identificado(a) con DNI N.° ${r.dni}${r.cargo ? `, en su calidad de ${r.cargo}` : ""}, ` +
        `según poderes inscritos y vigentes, quien actúa en nombre y representación de la empresa y no a título personal`
      : "representada por su representante legal con poderes vigentes (identificar al firmar)";
    return `${c.nombre}, con RUC N.° ${c.ruc ?? "—"} y domicilio fiscal en ${dom}, ${rep}; ` +
      `en adelante, EL CLIENTE. La empresa es la titular del préstamo y la única deudora.`;
  }
  const ruc = c.ruc ? ` y RUC N.° ${c.ruc}` : "";
  return `${c.nombre}, identificado(a) con DNI N.° ${c.dni ?? "—"}${ruc}, con domicilio en ${dom}; en adelante, EL CLIENTE.`;
}

/** Arma el contrato completo (partes, hoja resumen y cláusulas numeradas) a partir de los datos del préstamo. */
export function armarContrato(d: DatosContrato): ContratoArmado {
  const plan = d.plan;
  const totalPagar = plan.reduce((a, c) => a + c.cuota, 0);
  const totalIntereses = plan.reduce((a, c) => a + c.interes, 0);
  const cuotaFija = plan[0]?.cuota ?? 0;
  const ultima = plan[plan.length - 1];
  const distintaUltima = ultima && ultima.cuota !== cuotaFija;
  const cuotaTexto = distintaUltima
    ? `${soles(cuotaFija)} (la última, de ajuste, ${soles(ultima.cuota)})`
    : soles(cuotaFija);
  const tcea = calcularTcea(d.capital, plan);
  const comprobante = comprobanteDe(d.cliente);
  const ciudad = d.agencia;
  const e = d.emisor;
  const esEmpresa = d.cliente.tipo === "empresa";

  const prestamista =
    `${e.razonSocial}, con RUC N.° ${e.ruc}, domicilio fiscal en ${e.domicilioFiscal}, que actúa a través de su ` +
    `Agencia ${d.agencia} (${d.direccionAgencia}), representada en este acto por su asesor(a) de créditos ${d.asesor}; en adelante, LA EMPRESA.`;

  const textos: [string, string[]][] = [
    ["OBJETO", [
      `Por el presente contrato de mutuo dinerario (artículos 1648 y siguientes del Código Civil), LA EMPRESA entrega en préstamo a EL CLIENTE ` +
        `la suma indicada en la cláusula segunda y EL CLIENTE se obliga a devolverla, con sus intereses, en las cuotas y fechas del cronograma.`,
      esEmpresa
        ? "El préstamo es de la empresa: el representante legal firma en su nombre y no asume la deuda a título personal (Ley General de Sociedades, arts. 12 y 13)."
        : "Es un préstamo personal a sola firma: no requiere aval ni garantía.",
    ]],
    ["MONTO Y DESEMBOLSO", [
      `Monto del préstamo: ${solesConLetras(d.capital)}, en moneda nacional (PEN).`,
      `Forma de desembolso: en efectivo, en la ventanilla de la Agencia ${d.agencia}, con cargo a la caja de la agencia, el ${formatoFecha(d.fecha)}, ` +
        `contra la firma de este contrato. EL CLIENTE declara recibir el monto completo a su satisfacción.`,
    ]],
    ["PLAZO Y CUOTAS", [
      `Plazo: ${d.plazo} ${d.plazo === 1 ? "cuota" : "cuotas"} con periodicidad de ${DIAS_ENTRE_CUOTAS} días, contadas desde la fecha del desembolso.`,
      plan.length
        ? `Primera cuota: ${formatoFecha(plan[0].vencimiento)}. Última cuota: ${formatoFecha(ultima!.vencimiento)}. Cuota: ${cuotaTexto}.`
        : "Las fechas de las cuotas figuran en el cronograma adjunto.",
    ]],
    ["TASAS DE INTERÉS Y COSTO EFECTIVO", [
      `Tasa Efectiva Anual (TEA) compensatoria: ${pct(TEA)} fija (año de 360 días). Tasa efectiva por periodo de ${DIAS_ENTRE_CUOTAS} días: ${pct(TASA_PERIODO, 4)}.`,
      `Tasa de Costo Efectivo Anual (TCEA): ${pct(tcea)}. Es igual a la TEA porque el préstamo no tiene comisiones, seguros ni gastos adicionales.`,
      "Sistema de amortización francés: cuota fija que incluye interés sobre el saldo de capital y amortización del capital.",
    ]],
    ["HOJA RESUMEN Y CRONOGRAMA", [
      `Monto: ${soles(d.capital)} · Cuota: ${cuotaTexto} · Total de intereses: ${soles(totalIntereses)} · Total a pagar: ${solesConLetras(totalPagar)}.`,
      "La hoja resumen y el cronograma de pagos (vencimiento, capital, interés, cuota y saldo) forman parte integrante de este contrato y se entregan a EL CLIENTE al firmarlo.",
    ]],
    ["MORA", [
      `Si una cuota no se paga en su fecha, desde el día siguiente al vencimiento se genera una mora de ${pct(MORA_DIARIA, 0)} diario simple sobre la cuota vencida impaga.`,
      "Si en un mes EL CLIENTE amortiza una parte de lo atrasado, la mora se detiene desde ese día hasta el fin de ese mes y se reanuda el primer día del mes siguiente sobre el saldo atrasado.",
      "Mientras tenga cuotas vencidas impagas, EL CLIENTE figura como moroso.",
    ]],
    ["PAGO ANTICIPADO E IMPUTACIÓN DE PAGOS", [
      "EL CLIENTE puede adelantar cuotas o cancelar el préstamo en cualquier momento, sin penalidad ni comisión. No hay refinanciamiento.",
      "Cada pago se aplica primero a la mora y luego a la cuota más antigua pendiente; el excedente adelanta las cuotas siguientes.",
    ]],
    ["MEDIOS DE PAGO Y COMPROBANTE", [
      "Los pagos se hacen en ventanilla de cualquier agencia de LA EMPRESA, ante el asesor, en efectivo, por Yape al QR de LA EMPRESA o por transferencia a su cuenta. " +
        "En Yape y transferencia se registra el número de operación de la constancia.",
      `Por cada pago se entrega ${comprobante === "factura"
        ? "Factura Electrónica (serie F) a nombre de la empresa"
        : "Boleta de Venta Electrónica (serie B) a nombre de EL CLIENTE"}. En efectivo se cobra en múltiplos de S/ 0.10 y los céntimos sueltos se redondean a favor de EL CLIENTE.`,
    ]],
    ["INCUMPLIMIENTO", [
      "Mientras EL CLIENTE esté moroso no podrá acceder a nuevos préstamos en ninguna agencia de LA EMPRESA.",
      `Con un año (${DIAS_PARA_EXTRAJUDICIAL} días) de morosidad sin ningún pago, la deuda pasa a cobranza extrajudicial y, de ser el caso, judicial, a cargo de la firma de abogados de LA EMPRESA. Cualquier pago reinicia ese plazo.`,
    ]],
    ["TOPE DE CAPITAL Y REPORTE A LA SBS", [
      `El capital prestado vigente de un mismo cliente, sumando todas las agencias, no puede superar ${solesConLetras(TOPE_CAPITAL)}.`,
      "Superar ese tope obligaría a reportar la operación como sospechosa (ROS) a la Unidad de Inteligencia Financiera de la SBS; por eso el sistema no permite exceder el tope.",
    ]],
    ["DECLARACIONES DEL CLIENTE", [
      esEmpresa
        ? "EL CLIENTE declara que la empresa está activa y habida ante SUNAT, que los datos proporcionados son veraces y que su representante tiene poderes vigentes y DNI vigente."
        : "EL CLIENTE declara que sus datos son veraces, que su DNI está vigente y que es mayor de edad.",
      "Declara además que el dinero tiene un fin lícito y que conoce y acepta la hoja resumen y el cronograma.",
    ]],
    ["PROTECCIÓN DE DATOS PERSONALES", [
      "De acuerdo con la Ley N.° 29733 y su reglamento, EL CLIENTE autoriza a LA EMPRESA a tratar sus datos personales solo para evaluar, otorgar, administrar y cobrar este préstamo, " +
        "incluida su validación en RENIEC y SUNAT. Los datos no se ceden a terceros salvo obligación legal o cobranza de la deuda, y EL CLIENTE puede ejercer sus derechos de acceso, rectificación, cancelación y oposición en cualquier agencia.",
    ]],
    ["DOMICILIO Y JURISDICCIÓN", [
      `Las partes señalan como domicilios los indicados en este contrato y se someten a los jueces y tribunales de ${ciudad}.`,
    ]],
  ];

  const clausulas = textos.map(([titulo, parrafos], i) => ({ numero: i + 1, ordinal: ORDINALES[i], titulo, parrafos }));

  return {
    borrador: d.codigo === null,
    numero: numeroContrato(d.codigo),
    titulo: "CONTRATO DE PRÉSTAMO DE DINERO (MUTUO)",
    lugarFecha: `${ciudad}, ${formatoFechaLarga(d.fecha)}`,
    datos: d,
    partes: { prestamista, cliente: describirCliente(d.cliente) },
    resumen: {
      capital: soles(d.capital),
      capitalLetras: letrasSoles(d.capital),
      cuota: cuotaTexto,
      cuotaLetras: letrasSoles(cuotaFija),
      totalIntereses: soles(totalIntereses),
      totalPagar: soles(totalPagar),
      totalPagarLetras: letrasSoles(totalPagar),
      tea: pct(TEA),
      tasaPeriodo: pct(TASA_PERIODO, 4),
      tcea: pct(tcea),
      moraDiaria: pct(MORA_DIARIA, 0),
      primeraCuota: plan.length ? formatoFecha(plan[0].vencimiento) : "—",
      ultimaCuota: ultima ? formatoFecha(ultima.vencimiento) : "—",
      numeroCuotas: plan.length,
    },
    clausulas,
    comprobante,
  };
}
