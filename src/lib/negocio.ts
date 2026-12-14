// Reglas del negocio de préstamos (funciones puras, sin base de datos).
// Todos los montos se manejan en CÉNTIMOS (enteros) para evitar errores de redondeo.
// Mora: 1 % diario sobre la deuda atrasada; si se amortiza una parte, se detiene el resto de ese mes y vuelve a
// correr desde el 1.° del mes siguiente sobre el saldo. Un año moroso sin abonos pasa a extrajudicial.

import { diferenciaDias, finDeMes, mismoMes, semanaDe, sumarDias, type Fecha } from "./fechas";

export const TEA = 0.3; // 30 % tasa efectiva anual
export const MORA_DIARIA = 0.01; // 1 % diario sobre la deuda atrasada
export const DIAS_ENTRE_CUOTAS = 30; // vencimientos cada 30 días
/** Tasa efectiva de 30 días equivalente a la TEA (año comercial de 360 días). */
export const TASA_PERIODO = Math.pow(1 + TEA, DIAS_ENTRE_CUOTAS / 360) - 1;
export const PLAZO_MIN = 1; // meses
export const PLAZO_MAX = 60; // 5 años
export const MONTO_MIN = 100; // S/ 1.00 (sin monto mínimo real: se permiten pruebas con pocos soles)
export const TOPE_CAPITAL = 1_000_000; // S/ 10 000 de capital por cliente (evita reporte ROS a la SBS)
export const DIAS_PARA_EXTRAJUDICIAL = 365; // un año moroso sin ningún abono
/** "Vence esta semana" = en la semana calendario actual (lunes a domingo). */
export const EDAD_MIN = 18;
export const EDAD_DNI_NO_CADUCA = 60; // el DNI de los mayores de 60 años no caduca
/** En efectivo se cobra en múltiplos de S/ 0.10: los céntimos sueltos de una cuota (máx. S/ 0.09) se redondean a favor del cliente. */
export const MULTIPLO_EFECTIVO = 10;

export type Centimos = number;
export type EstadoPrestamo = "vigente" | "moroso" | "extrajudicial" | "pagado";
export type Color = "rojo" | "amarillo" | "verde" | "negro" | "morado" | "ninguno";
export type MedioPago = "efectivo" | "yape" | "transferencia" | "mercadopago";
export const MEDIOS_PAGO: MedioPago[] = ["efectivo", "yape", "transferencia"];
/** Medios de pago (los registra el asesor; el cliente no entra al sistema): efectivo; Yape al QR de la empresa y
 *  transferencia a la cuenta de la empresa, con el N.° de operación verificado. ("mercadopago" solo por compatibilidad del tipo.) */
export const MEDIOS_REGISTRO_DIRECTO: MedioPago[] = ["efectivo", "yape", "transferencia"];

/** Bancos de origen de una transferencia (para conciliar con el estado de cuenta). */
export const BANCOS_ORIGEN = ["BCP", "BBVA", "Interbank", "Scotiabank", "BanBif", "Banco de la Nación", "Caja municipal / rural", "Otro"] as const;

export function validarBancoOrigen(medio: MedioPago, banco: string): string[] {
  if (medio !== "transferencia") return [];
  return (BANCOS_ORIGEN as readonly string[]).includes(String(banco ?? "")) ? [] : ["Seleccione el banco desde el que transfirió el cliente."];
}

/** N.° de operación: Yape solo dígitos (6 a 12); transferencia letras, números y guiones (4 a 20, cada banco lo arma distinto). */
export function validarNroOperacion(medio: MedioPago, nro: string): string[] {
  if (medio === "efectivo") return [];
  const t = String(nro ?? "").trim();
  if (!t) return [`Ingrese el N.° de operación (${ETIQUETA_MEDIO[medio]}).`];
  if (medio === "yape" && !/^\d{6,12}$/.test(t))
    return ["El N.° de operación de Yape tiene solo números (de 6 a 12 dígitos): cópielo de la constancia del yapeo."];
  if (medio === "transferencia" && !/^[A-Za-z0-9-]{4,20}$/.test(t))
    return ["El N.° de operación de la transferencia tiene de 4 a 20 letras, números o guiones: cópielo de la constancia del banco."];
  return [];
}
export const ETIQUETA_MEDIO: Record<string, string> = {
  efectivo: "Efectivo",
  yape: "Yape",
  transferencia: "Transferencia",
  mercadopago: "Mercado Pago",
};

export interface CuotaPlan {
  numero: number;
  vencimiento: Fecha;
  cuota: Centimos; // capital + interés
  interes: Centimos;
  amortizacion: Centimos;
  saldo: Centimos; // saldo de capital después de pagar esta cuota
}

export interface PagoHistorico {
  id: number;
  fecha: Fecha;
  monto: Centimos; // dinero recibido
  redondeo?: Centimos; // céntimos condonados por redondeo en efectivo (se aplican a la cuota, no entran a caja)
}

export interface CuotaEstado extends CuotaPlan {
  pagado: Centimos;
  pendiente: Centimos;
  situacion: "pagada" | "parcial" | "pendiente" | "vencida";
  diasAtraso: number;
}

export interface AplicacionPago {
  monto: Centimos; // dinero recibido aplicado
  redondeo: Centimos;
  mora: Centimos; // parte del pago que cubrió mora
  cuotas: { numero: number; monto: Centimos; completa: boolean }[];
  moraDetenidaHasta: Fecha | null; // si amortizó solo una parte de la deuda atrasada
}

export interface Evaluacion {
  hoy: Fecha;
  cuotas: CuotaEstado[];
  estado: EstadoPrestamo;
  color: Color;
  totalPagado: Centimos; // dinero recibido
  totalRedondeo: Centimos; // céntimos condonados por redondeo en efectivo
  moraPendiente: Centimos;
  moraGenerada: Centimos;
  moraPagada: Centimos;
  deudaVencida: Centimos; // cuotas vencidas sin pagar (sin mora)
  saldoCuotas: Centimos; // todas las cuotas por pagar
  totalCancelar: Centimos; // saldoCuotas + moraPendiente
  capitalPendiente: Centimos; // parte de capital dentro de saldoCuotas
  interesPendiente: Centimos; // parte de interés compensatorio dentro de saldoCuotas
  diasParaExtrajudicial: number | null; // solo si está moroso: días que faltan para pasar a extrajudicial
  diasAtraso: number;
  proximaCuota: CuotaEstado | null;
  moraDetenidaHasta: Fecha | null; // la mora está detenida hasta esta fecha (fin del mes del abono parcial)
  extrajudicialDesde: Fecha | null;
  ultimoPago: Fecha | null;
  aplicaciones: Map<number, AplicacionPago>;
}

export const redondear = (n: number) => Math.round(n);

/** Cronograma de pagos: método francés (cuota fija), cuotas cada 30 días. */
export function generarCronograma(capital: Centimos, plazo: number, fecha: Fecha): CuotaPlan[] {
  const i = TASA_PERIODO;
  const cuotaFija = redondear((capital * i) / (1 - Math.pow(1 + i, -plazo)));
  const plan: CuotaPlan[] = [];
  let saldo = capital;
  for (let n = 1; n <= plazo; n++) {
    const interes = redondear(saldo * i);
    let amortizacion = Math.max(0, cuotaFija - interes);
    if (n === plazo || amortizacion > saldo) amortizacion = saldo;
    saldo -= amortizacion;
    plan.push({
      numero: n,
      vencimiento: sumarDias(fecha, DIAS_ENTRE_CUOTAS * n),
      cuota: amortizacion + interes,
      interes,
      amortizacion,
      saldo,
    });
  }
  return plan;
}

/**
 * Tasa de Costo Efectivo Anual (TCEA). Sin comisiones, seguros ni gastos el único costo es el interés compensatorio,
 * así que la TCEA ES la TEA (30 %): no se calcula por TIR porque el redondeo de las cuotas a céntimos la desviaría
 * (p. ej. 29.98 % o 26.82 % en montos pequeños). Con gastos por cuota se calcula por TIR periódica sobre el
 * cronograma real (cuotas cada 30 días, año comercial de 360 días).
 */
export function calcularTcea(capital: Centimos, plan: Pick<CuotaPlan, "cuota">[], gastosPorCuota = 0): number {
  if (capital <= 0 || plan.length === 0) return 0;
  if (gastosPorCuota === 0) return TEA;
  const flujos = plan.map((c) => c.cuota + gastosPorCuota);
  const npv = (r: number) => flujos.reduce((acc, cf, idx) => acc + cf / Math.pow(1 + r, idx + 1), -capital);
  let lo = 0;
  let hi = 1;
  while (npv(hi) > 0 && hi < 100) hi *= 2;
  for (let iter = 0; iter < 80; iter++) {
    const mid = (lo + hi) / 2;
    if (npv(mid) > 0) lo = mid;
    else hi = mid;
  }
  const tasaPeriodo = (lo + hi) / 2;
  return Math.pow(1 + tasaPeriodo, 360 / DIAS_ENTRE_CUOTAS) - 1;
}

/**
 * Reproduce la historia del préstamo hasta `hoy`:
 *  - Mora de 1 % diario sobre la deuda atrasada (cuotas vencidas impagas), día a día.
 *  - Cada pago se aplica primero a la mora y luego a la cuota más antigua (el excedente adelanta las siguientes).
 *  - Si un pago amortiza solo una parte de la deuda atrasada, la mora se detiene el resto de ese mes calendario
 *    y desde el 1.° del mes siguiente vuelve a correr sobre el saldo.
 *  - Un año moroso sin ningún abono convierte el préstamo en extrajudicial.
 * `pagoNuevo` permite simular (o registrar) un pago con fecha `hoy` (y su redondeo en efectivo).
 */
export function evaluarPrestamo(
  plan: CuotaPlan[],
  pagos: PagoHistorico[],
  hoy: Fecha,
  pagoNuevo?: Centimos,
  redondeoNuevo = 0,
): Evaluacion {
  const pagado = plan.map(() => 0);
  let totalPagado = 0;
  let totalRedondeo = 0;
  let mora = 0;
  let moraGenerada = 0;
  let moraPagada = 0;
  let moraDetenidaHasta = null as Fecha | null;
  let sePusoAlDia = null as Fecha | null; // último pago que dejó en cero la deuda atrasada
  let ultimoPago = null as Fecha | null;
  let extrajudicialDesde = null as Fecha | null;
  const aplicaciones = new Map<number, AplicacionPago>();

  const lista = pagos
    .filter((p) => p.fecha <= hoy)
    .sort((a, b) => (a.fecha === b.fecha ? a.id - b.id : a.fecha < b.fecha ? -1 : 1));
  if (pagoNuevo !== undefined) lista.push({ id: -1, fecha: hoy, monto: pagoNuevo, redondeo: redondeoNuevo });

  /** Deuda atrasada al día `d`: cuotas con vencimiento anterior a `d` sin pagar. */
  const deudaAtrasada = (d: Fecha) => {
    let s = 0;
    for (let k = 0; k < plan.length && plan[k].vencimiento < d; k++) s += plan[k].cuota - pagado[k];
    return s;
  };
  const cuotaMasAntiguaImpaga = (d: Fecha) => {
    for (let k = 0; k < plan.length && plan[k].vencimiento < d; k++) if (pagado[k] < plan[k].cuota) return plan[k];
    return null;
  };

  const aplicar = (p: PagoHistorico) => {
    const redondeo = p.redondeo ?? 0;
    const antes = deudaAtrasada(p.fecha);
    const aMora = Math.min(p.monto, mora);
    mora -= aMora;
    moraPagada += aMora;
    let resto = p.monto - aMora + redondeo;
    const detalle: AplicacionPago["cuotas"] = [];
    for (let k = 0; k < plan.length && resto > 0; k++) {
      const falta = plan[k].cuota - pagado[k];
      if (falta <= 0) continue;
      const abono = Math.min(resto, falta);
      pagado[k] += abono;
      resto -= abono;
      detalle.push({ numero: plan[k].numero, monto: abono, completa: pagado[k] >= plan[k].cuota });
    }
    const aplicadoRedondeo = Math.max(0, redondeo - resto);
    const aplicadoDinero = p.monto - Math.max(0, resto - redondeo);
    totalPagado += aplicadoDinero;
    totalRedondeo += aplicadoRedondeo;
    ultimoPago = p.fecha;
    let detenida: Fecha | null = null;
    if (antes > 0 && deudaAtrasada(p.fecha) === 0) sePusoAlDia = p.fecha;
    if (antes > 0 && deudaAtrasada(p.fecha) > 0) {
      detenida = finDeMes(p.fecha);
      moraDetenidaHasta = detenida;
    }
    aplicaciones.set(p.id, { monto: aplicadoDinero, redondeo: aplicadoRedondeo, mora: aMora, cuotas: detalle, moraDetenidaHasta: detenida });
  };

  let j = 0;
  // Pagos hechos hasta el primer vencimiento: todavía no puede haber atraso ni mora.
  const inicio = plan.length ? plan[0].vencimiento : hoy;
  while (j < lista.length && lista[j].fecha <= inicio) aplicar(lista[j++]);

  for (let d = sumarDias(inicio, 1); d <= hoy; d = sumarDias(d, 1)) {
    const atrasada = deudaAtrasada(d);
    if (atrasada > 0 && !(moraDetenidaHasta && d <= moraDetenidaHasta)) {
      const diaria = redondear(atrasada * MORA_DIARIA);
      mora += diaria;
      moraGenerada += diaria;
    }
    if (!extrajudicialDesde) {
      const antigua = cuotaMasAntiguaImpaga(d);
      if (antigua) {
        const referencia = ultimoPago && ultimoPago > antigua.vencimiento ? ultimoPago : antigua.vencimiento;
        if (diferenciaDias(referencia, d) >= DIAS_PARA_EXTRAJUDICIAL) extrajudicialDesde = d;
      }
    }
    while (j < lista.length && lista[j].fecha <= d) aplicar(lista[j++]);
  }
  while (j < lista.length) aplicar(lista[j++]); // (solo si hoy < primer vencimiento)

  const cuotas: CuotaEstado[] = plan.map((c, k) => {
    const pendiente = c.cuota - pagado[k];
    const vencida = pendiente > 0 && c.vencimiento < hoy;
    return {
      ...c,
      pagado: pagado[k],
      pendiente,
      situacion: pendiente <= 0 ? "pagada" : vencida ? "vencida" : pagado[k] > 0 ? "parcial" : "pendiente",
      diasAtraso: vencida ? diferenciaDias(c.vencimiento, hoy) : 0,
    };
  });
  const saldoCuotas = cuotas.reduce((s, c) => s + c.pendiente, 0);
  const deudaVencida = cuotas.filter((c) => c.situacion === "vencida").reduce((s, c) => s + c.pendiente, 0);
  const proximaCuota = cuotas.find((c) => c.pendiente > 0) ?? null;
  const diasAtraso = proximaCuota && proximaCuota.vencimiento < hoy ? diferenciaDias(proximaCuota.vencimiento, hoy) : 0;
  // Lo abonado a una cuota cubre primero su interés y luego su capital.
  const interesPendiente = cuotas.reduce((s, c) => s + Math.max(0, c.interes - c.pagado), 0);
  const capitalPendiente = saldoCuotas - interesPendiente;

  let estado: EstadoPrestamo;
  if (saldoCuotas === 0 && mora === 0) estado = "pagado";
  else if (extrajudicialDesde) estado = "extrajudicial";
  else if (deudaVencida > 0) estado = "moroso";
  else estado = "vigente";

  let diasParaExtrajudicial: number | null = null;
  if (estado === "moroso" && proximaCuota) {
    const up = ultimoPago as Fecha | null;
    const referencia = up && up > proximaCuota.vencimiento ? up : proximaCuota.vencimiento;
    diasParaExtrajudicial = Math.max(0, DIAS_PARA_EXTRAJUDICIAL - diferenciaDias(referencia, hoy));
  }
  const moraDetenidaActiva = Boolean(moraDetenidaHasta && (moraDetenidaHasta as Fecha) >= hoy && deudaVencida > 0);
  return {
    hoy,
    cuotas,
    estado,
    color: colorDe(estado, cuotas, hoy, sePusoAlDia, moraDetenidaActiva),
    totalPagado,
    totalRedondeo,
    moraPendiente: mora,
    moraGenerada,
    moraPagada,
    deudaVencida,
    saldoCuotas,
    totalCancelar: saldoCuotas + mora,
    capitalPendiente,
    interesPendiente,
    diasParaExtrajudicial,
    diasAtraso,
    proximaCuota,
    moraDetenidaHasta: moraDetenidaActiva ? moraDetenidaHasta : null,
    extrajudicialDesde,
    ultimoPago,
    aplicaciones,
  };
}

/** Monto en efectivo redondeado hacia abajo a múltiplos de S/ 0.10 (el cliente nunca paga de más). */
export const efectivoRedondeado = (c: Centimos) => Math.floor(c / MULTIPLO_EFECTIVO) * MULTIPLO_EFECTIVO;

/**
 * Redondeo a favor del cliente en efectivo: si tras el pago la última cuota tocada queda con
 * menos de S/ 0.10 pendiente, esos céntimos se condonan para que la cuota (o el préstamo) quede en S/ 0.00.
 */
export function redondeoEfectivo(plan: CuotaPlan[], pagos: PagoHistorico[], hoy: Fecha, monto: Centimos): Centimos {
  if (!Number.isInteger(monto) || monto <= 0) return 0;
  const ev = evaluarPrestamo(plan, pagos, hoy, monto);
  const ap = ev.aplicaciones.get(-1);
  const ultima = ap?.cuotas[ap.cuotas.length - 1];
  if (!ultima) return 0;
  const pendiente = ev.cuotas.find((c) => c.numero === ultima.numero)!.pendiente;
  return pendiente > 0 && pendiente < MULTIPLO_EFECTIVO ? pendiente : 0;
}

/**
 * Color del préstamo: rojo = moroso; amarillo = cuota que vence hoy; verde = cuota que vence en la semana actual
 * (lunes a domingo). El color cambia a negro cuando se paga o amortiza: cuota de hoy o de esta semana ya pagada,
 * moroso que se puso al día esta semana o amortizó parcialmente (mora detenida el resto del mes), o préstamo cancelado.
 * Morado = extrajudicial.
 */
export function colorDe(
  estado: EstadoPrestamo,
  cuotas: Pick<CuotaEstado, "vencimiento" | "pendiente">[],
  hoy: Fecha,
  sePusoAlDia: Fecha | null = null,
  moraDetenidaActiva = false,
): Color {
  if (estado === "pagado") return "negro";
  if (estado === "extrajudicial") return "morado";
  if (estado === "moroso") return moraDetenidaActiva ? "negro" : "rojo";
  const { lunes, domingo } = semanaDe(hoy);
  const hoyC = cuotas.find((c) => c.vencimiento === hoy);
  if (hoyC && hoyC.pendiente > 0) return "amarillo";
  const semana = cuotas.filter((c) => c.vencimiento >= hoy && c.vencimiento <= domingo);
  if (semana.some((c) => c.pendiente > 0)) return "verde";
  const pagadaEstaSemana = cuotas.some((c) => c.vencimiento >= lunes && c.vencimiento <= domingo && c.pendiente <= 0);
  if (pagadaEstaSemana || (sePusoAlDia && sePusoAlDia >= lunes && sePusoAlDia <= hoy)) return "negro";
  return "ninguno";
}

/** Préstamos que se muestran sin buscar: vigentes en el mes actual (con cuota este mes o que vencen/se pagaron esta
 *  semana) + morosos. Pagados y extrajudiciales solo al buscar. */
export function visibleEnVistaInicial(ev: Evaluacion): boolean {
  if (ev.estado === "moroso") return true;
  if (ev.estado !== "vigente") return false;
  if (ev.color === "amarillo" || ev.color === "verde" || ev.color === "negro") return true;
  return ev.cuotas.some((c) => mismoMes(c.vencimiento, ev.hoy));
}

// ---------- Validaciones para otorgar un préstamo ----------

export interface PersonaReniec {
  dni: string;
  nombres: string;
  apellido_paterno: string;
  apellido_materno: string;
  nacionalidad: string;
  fecha_caducidad: Fecha | null; // null = no caduca (mayores de 60)
  fecha_nacimiento?: Fecha | null;
  fallecido: boolean;
}

/** Edad cumplida a la fecha `hoy`. */
export function edad(nacimiento: Fecha, hoy: Fecha): number {
  const [a, m, d] = nacimiento.split("-").map(Number);
  const [ah, mh, dh] = hoy.split("-").map(Number);
  return ah - a - (mh < m || (mh === m && dh < d) ? 1 : 0);
}

export function nombreCompleto(p: Pick<PersonaReniec, "nombres" | "apellido_paterno" | "apellido_materno">) {
  return `${p.nombres} ${p.apellido_paterno} ${p.apellido_materno}`.replace(/\s+/g, " ").trim();
}

export const DNI_VALIDO = /^\d{8}$/;
export const RUC_VALIDO = /^\d{11}$/;

export type ResultadoValidarRuc =
  | { tipo: "10"; dni: string }
  | { tipo: "20" }
  | { error: string };

export interface RepresentanteLegal {
  nombre: string;
  cargo: string;
  desde?: string;
  dni?: string;
}

/** Normaliza un nombre para compararlo entre SUNAT ("APELLIDOS NOMBRES") y RENIEC ("NOMBRES APELLIDOS") sin depender de tildes ni orden. */
export function normalizarPalabrasNombre(texto: string): string[] {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)
    .sort();
}

/** Compara dos nombres de persona natural ignorando orden, tildes y signos (requiere al menos 2 palabras). */
export function mismoNombrePersona(a: string, b: string): boolean {
  const pa = normalizarPalabrasNombre(a);
  const pb = normalizarPalabrasNombre(b);
  return pa.length >= 2 && pa.length === pb.length && pa.every((p, i) => p === pb[i]);
}

/** Verifica si el DNI (y su nombre exacto en RENIEC) corresponde al propietario o representante legal registrado. */
export function coincideRepresentante(
  rep: Pick<RepresentanteLegal, "nombre" | "dni">,
  dni: string,
  nombreReniec: string,
): boolean {
  const repDni = rep.dni?.replace(/\D/g, "") ?? "";
  if (DNI_VALIDO.test(repDni)) return repDni === dni;
  return Boolean(rep.nombre) && mismoNombrePersona(rep.nombre, nombreReniec);
}

/** Verifica que un contribuyente (RUC 10 o RUC 20) figure ACTIVO y HABIDO en SUNAT (fail-closed). */
export function validarEstadoEmpresaSunat(estado?: string, condicion?: string): string[] {
  const errores: string[] = [];
  const e = (estado ?? "").trim().toUpperCase();
  const c = (condicion ?? "").trim().toUpperCase();
  if (!e) {
    errores.push("SUNAT no devolvió el estado del contribuyente (solo se atienden contribuyentes en estado ACTIVO).");
  } else if (e !== "ACTIVO") {
    errores.push(`El contribuyente figura con estado "${e}" en SUNAT (solo se atienden contribuyentes en estado ACTIVO).`);
  }
  if (!c) {
    errores.push("SUNAT no devolvió la condición del contribuyente (solo se atienden contribuyentes en condición HABIDO).");
  } else if (c !== "HABIDO") {
    errores.push(`El contribuyente figura con condición "${c}" en SUNAT (solo se atienden contribuyentes en condición HABIDO).`);
  }
  return errores;
}

/**
 * RUC de SUNAT: se atiende serie 10 (persona natural: 10 + DNI + dígito verificador) y serie 20 (empresa / persona
 * jurídica, validando a su propietario o representante legal con DNI). Otras series (15, 17) se rechazan.
 */
export function validarRuc(ruc: string): ResultadoValidarRuc {
  if (!RUC_VALIDO.test(ruc)) return { error: "El RUC debe tener exactamente 11 dígitos." };
  if (!ruc.startsWith("10") && !ruc.startsWith("20"))
    return { error: "Solo se acepta RUC de persona natural (serie 10) o empresa (serie 20). Otras series (15, 17) no se atienden." };
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((s, p, i) => s + p * Number(ruc[i]), 0);
  const r = 11 - (suma % 11);
  const verificador = r === 10 ? 0 : r === 11 ? 1 : r;
  if (verificador !== Number(ruc[10])) return { error: "RUC inválido: el dígito verificador no corresponde." };
  return ruc.startsWith("10") ? { tipo: "10", dni: ruc.slice(2, 10) } : { tipo: "20" };
}

/** Normaliza texto para búsqueda insensible a tildes y mayúsculas. */
export function normalizarTextoBusqueda(t: string): string {
  return t.toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Busca préstamos por código, titular (nombre o razón social), DNI, RUC 20 y también por nombre o DNI del
 * representante legal de una empresa (el titular sigue siendo la empresa).
 */
export function coincideBusquedaPrestamo(
  p: {
    codigo: string;
    cliente: {
      nombre: string;
      dni?: string | null;
      ruc?: string | null;
      representante?: { dni?: string | null; nombre?: string | null; cargo?: string | null } | null;
    };
  },
  consulta: string,
): boolean {
  const qn = normalizarTextoBusqueda(consulta.trim());
  if (!qn) return true;
  const texto = normalizarTextoBusqueda(
    [
      p.cliente.nombre,
      p.cliente.dni ?? "",
      p.cliente.ruc ?? "",
      p.cliente.representante?.nombre ?? "",
      p.cliente.representante?.dni ?? "",
      p.codigo,
    ].join(" "),
  );
  return qn.split(/\s+/).filter(Boolean).every((token) => texto.includes(token));
}

/** Verifica la identidad del cliente contra el padrón: nacional, DNI vigente y no fallecido. */
export function verificarIdentidad(persona: PersonaReniec | null, hoy: Fecha): string[] {
  if (!persona) return ["El DNI no existe en el padrón RENIEC: no se puede identificar al cliente."];
  const errores: string[] = [];
  if (persona.nacionalidad.toUpperCase() !== "PERUANA")
    errores.push("Solo se presta a ciudadanos peruanos (no carné de extranjería, pasaporte ni extranjeros).");
  if (persona.fallecido) errores.push("El titular del DNI figura como FALLECIDO en RENIEC.");
  if (persona.fecha_caducidad && persona.fecha_caducidad < hoy)
    errores.push(`El DNI está CADUCADO (venció el ${persona.fecha_caducidad.split("-").reverse().join("/")}).`);
  if (!persona.fecha_nacimiento) errores.push("Ingrese la fecha de nacimiento que figura en el DNI.");
  else if (persona.fecha_nacimiento > hoy) {
    errores.push("La fecha de nacimiento no puede ser posterior a la fecha actual.");
  } else {
    const e = edad(persona.fecha_nacimiento, hoy);
    if (e < EDAD_MIN) errores.push(`Menor de edad: ${e} años (se presta desde los ${EDAD_MIN} años).`);
    if (!persona.fecha_caducidad && e < EDAD_DNI_NO_CADUCA)
      errores.push("Ingrese la fecha de caducidad del DNI (solo el DNI de mayores de 60 años no caduca).");
  }
  return errores;
}

export interface ResumenCliente {
  estado: "nuevo" | "al_dia" | "moroso" | "extrajudicial";
  capitalVigente: Centimos; // capital de préstamos aún no cancelados
  cupoDisponible: Centimos;
}

export function resumirCliente(prestamos: { capital: Centimos; ev: Evaluacion }[]): ResumenCliente {
  const vivos = prestamos.filter((p) => p.ev.estado !== "pagado");
  const capitalVigente = vivos.reduce((s, p) => s + p.capital, 0);
  const estado = prestamos.length === 0
    ? "nuevo"
    : vivos.some((p) => p.ev.estado === "extrajudicial")
      ? "extrajudicial"
      : vivos.some((p) => p.ev.estado === "moroso")
        ? "moroso"
        : "al_dia";
  return { estado, capitalVigente, cupoDisponible: Math.max(0, TOPE_CAPITAL - capitalVigente) };
}

export interface SolicitudPrestamo {
  monto: Centimos;
  plazo: number;
  fecha: Fecha;
}

export function validarSolicitud(s: SolicitudPrestamo, cliente: ResumenCliente, hoy: Fecha): string[] {
  const errores: string[] = [];
  if (!Number.isInteger(s.monto) || s.monto < MONTO_MIN) errores.push("El monto debe ser de al menos S/ 1.00.");
  if (s.monto > TOPE_CAPITAL) errores.push("El monto máximo por préstamo es S/ 10 000.00.");
  if (!Number.isInteger(s.plazo) || s.plazo < PLAZO_MIN || s.plazo > PLAZO_MAX)
    errores.push("El plazo debe ser de 1 a 60 meses (mínimo un mes, máximo cinco años).");
  if (s.fecha > hoy) errores.push("La fecha del préstamo no puede ser posterior a la fecha actual.");
  if (cliente.estado === "moroso") errores.push("El cliente es MOROSO: no puede recibir otro préstamo hasta ponerse al día.");
  if (cliente.estado === "extrajudicial") errores.push("El cliente está en cobranza EXTRAJUDICIAL: no puede recibir otro préstamo.");
  if (s.monto <= TOPE_CAPITAL && cliente.capitalVigente + s.monto > TOPE_CAPITAL)
    errores.push(
      `Supera el tope de S/ 10 000 de capital por cliente: ya tiene ${soles(cliente.capitalVigente)} vigentes; ` +
        `como máximo se le puede prestar ${soles(cliente.cupoDisponible)}.`,
    );
  return errores;
}

/** Decimales escritos en un monto ("12.50" → 2). */
export function decimalesDe(valor: string): number {
  const m = String(valor).trim().replace(",", ".").match(/\.(\d*)$/);
  return m ? m[1].length : 0;
}

/** Valida el texto del monto antes de convertirlo: vacío y decimales permitidos por medio de pago. */
export function validarTextoMonto(valor: string, medio?: MedioPago): string[] {
  const t = String(valor ?? "").trim();
  if (t === "") return ["Ingrese el monto a pagar."];
  if (!/^\d+([.,]\d*)?$/.test(t)) return ["Ingrese un monto válido (solo números)."];
  const max = medio === "efectivo" ? 1 : 2;
  if (decimalesDe(t) > max)
    return [medio === "efectivo"
      ? "En efectivo solo se permite 1 decimal (múltiplos de S/ 0.10): los céntimos sueltos de la cuota se redondean a favor del cliente."
      : "El monto admite como máximo 2 decimales."];
  return [];
}

/** Texto de cuotas: si la última difiere por redondeo, se indica (el total es siempre la suma exacta de las cuotas). */
export function describirCuotas(plan: Pick<CuotaPlan, "cuota">[]): string {
  if (plan.length === 0) return "sin cuotas";
  const primera = plan[0].cuota;
  const ultima = plan[plan.length - 1].cuota;
  if (plan.length === 1) return `1 cuota de ${soles(primera)}`;
  if (ultima === primera) return `${plan.length} cuotas de ${soles(primera)}`;
  return `${plan.length - 1} cuota(s) de ${soles(primera)} y la última de ${soles(ultima)}`;
}

export function validarPago(ev: Evaluacion, monto: Centimos, medio?: MedioPago): string[] {
  const errores: string[] = [];
  if (ev.estado === "pagado") errores.push("El préstamo ya está cancelado.");
  if (ev.estado === "extrajudicial")
    errores.push("El préstamo está en cobranza extrajudicial: la cobranza la realiza la firma de abogados, no la agencia.");
  if (Number.isNaN(monto)) errores.push("Monto no válido: use un número positivo con máximo 2 decimales (S/ 0.01).");
  else if (!Number.isInteger(monto) || monto <= 0) errores.push("Ingrese monto mayor a cero.");
  if (Number.isInteger(monto) && monto > 0 && medio === "efectivo" && monto % 10 !== 0)
    errores.push("En efectivo solo se permite 1 decimal (múltiplos de S/ 0.10): los céntimos sueltos de la cuota se redondean a favor del cliente.");
  if (monto > ev.totalCancelar)
    errores.push(`El monto excede la deuda total del préstamo (${soles(ev.totalCancelar)}). No hay pagos en exceso.`);
  if (ev.ultimoPago && ev.ultimoPago > ev.hoy)
    errores.push("Existe un pago registrado con fecha posterior a la fecha actual simulada.");
  return errores;
}

// ---------- Formato ----------

export function soles(c: Centimos): string {
  const s = (Math.abs(c) / 100).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${c < 0 ? "-" : ""}S/ ${s}`;
}

export function aCentimos(valor: string | number): Centimos {
  const n = typeof valor === "number" ? valor : Number(String(valor).replace(",", ".").trim());
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

export const ETIQUETA_ESTADO: Record<EstadoPrestamo, string> = {
  vigente: "Vigente",
  moroso: "Moroso",
  extrajudicial: "Extrajudicial",
  pagado: "Pagado",
};

// ---------- Caja (arqueo) ----------

/** Denominaciones válidas del arqueo en efectivo (soles, múltiplos de S/ 0.10; sin céntimos de 0.01). */
export const DENOMINACIONES_EFECTIVO = [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1];

/** Reparte un monto en céntimos usando las denominaciones de caja (de mayor a menor) para cuadrar en un clic. */
export function desglosarDenominaciones(centimos: Centimos, denominaciones: readonly number[] = DENOMINACIONES_EFECTIVO): Record<string, number> {
  const r: Record<string, number> = {};
  let resto = Math.max(0, Math.round(centimos));
  for (const v of denominaciones) {
    const valor = Math.round(v * 100);
    const n = Math.floor(resto / valor);
    if (n > 0) {
      r[String(v)] = n;
      resto -= n * valor;
    }
  }
  return r;
}

export type TipoMovimiento = "apertura" | "remesa_ingreso" | "remesa_salida" | "desembolso" | "cobro";
export interface MovimientoCaja { tipo: TipoMovimiento; monto: Centimos; medio: MedioPago }

export interface Arqueo {
  saldoInicial: Centimos;
  remesasIngreso: Centimos;
  remesasSalida: Centimos;
  desembolsos: Centimos;
  cobrosEfectivo: Centimos;
  cobrosDigitales: Centimos; // Mercado Pago (y Yape/transferencia antiguos): no entran al efectivo de la caja
  esperado: Centimos; // efectivo que debe haber en caja
}

/** Efectivo esperado = saldo inicial + remesas recibidas + cobros en efectivo − remesas enviadas − desembolsos. */
export function arqueoCaja(movs: MovimientoCaja[]): Arqueo {
  const sum = (f: (m: MovimientoCaja) => boolean) => movs.filter(f).reduce((t, m) => t + m.monto, 0);
  const a = {
    saldoInicial: sum((m) => m.tipo === "apertura"),
    remesasIngreso: sum((m) => m.tipo === "remesa_ingreso"),
    remesasSalida: sum((m) => m.tipo === "remesa_salida"),
    desembolsos: sum((m) => m.tipo === "desembolso"),
    cobrosEfectivo: sum((m) => m.tipo === "cobro" && m.medio === "efectivo"),
    cobrosDigitales: sum((m) => m.tipo === "cobro" && m.medio !== "efectivo"),
  };
  return { ...a, esperado: a.saldoInicial + a.remesasIngreso + a.cobrosEfectivo - a.remesasSalida - a.desembolsos };
}
