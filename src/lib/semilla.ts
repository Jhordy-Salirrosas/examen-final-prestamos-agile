// Datos semilla para la demostración. Se generan RELATIVOS a la fecha `hoy` con las mismas
// reglas del sistema (cronograma, aplicación de pagos, redondeo en efectivo), de modo que siempre existan
// préstamos que vencen hoy, esta semana, morosos, pagados y extrajudiciales.
// Todo se calcula en memoria y se inserta en una sola transacción (rápido aunque la BD esté lejos).
import { finDeMes, sumarDias, type Fecha } from "./fechas";
import { efectivoRedondeado, evaluarPrestamo, generarCronograma, resumirCliente, validarSolicitud, verificarIdentidad, type MedioPago } from "./negocio";
import { calcularPago, type Q } from "./repositorio";
import { hashClave } from "./auth";
import { CUENTAS_DEMO } from "./cuentas";
import { remesaApertura } from "./caja";

type Persona = [dni: string, nombres: string, paterno: string, materno: string, nacimiento: string, caducidad: string | null, fallecido?: boolean];

// Réplica del padrón RENIEC (personas ficticias). Nombres exactos con tildes y Ñ.
const PADRON: Persona[] = [
  ["40523187", "JOSÉ ÁNGEL", "QUISPE", "MAMANI", "1985-03-14", "2031-03-14"],
  ["41876209", "MARÍA ELENA", "ÑIQUE", "CHÁVEZ", "1990-07-22", "2029-07-22"],
  ["42345678", "LUIS ALBERTO", "RODRÍGUEZ", "PEÑA", "1979-11-02", "2030-11-02"],
  ["43219876", "ROSA MARÍA", "ÁLVAREZ", "LÓPEZ", "1988-01-30", "2032-01-30"],
  ["44556677", "CARMEN ROSA", "FLORES", "QUISPE", "1975-05-18", "2030-05-18"],
  ["45612378", "ELENA BEATRIZ", "CASTRO", "ÑAUPARI", "1992-09-09", "2033-09-09"],
  ["46789012", "RICARDO MANUEL", "TORRES", "VEGA", "1983-12-12", "2031-12-12"],
  ["47890123", "SOFÍA ISABEL", "MENDOZA", "RÍOS", "1996-04-04", "2034-04-04"],
  ["48901234", "PEDRO PABLO", "GONZÁLEZ", "RAMÍREZ", "1981-06-25", "2030-06-25"],
  ["49012345", "WILMER", "CÓRDOVA", "SIANCAS", "1977-08-08", "2031-08-08"],
  ["70123456", "JUAN CARLOS", "PÉREZ", "GARCÍA", "1986-02-17", "2030-02-17"],
  ["71234567", "JORGE LUIS", "ZAPATA", "CRUZ", "1980-10-10", "2032-10-10"],
  ["72345678", "ANA LUCÍA", "VÁSQUEZ", "DÍAZ", "1994-03-03", "2033-03-03"],
  ["73456789", "MIGUEL ÁNGEL", "SALAZAR", "ÑAÑEZ", "1989-12-01", "2031-12-01"],
  ["74567890", "LUCÍA FERNANDA", "CHÉVEZ", "ARÉVALO", "1991-05-05", "2032-05-05"],
  ["75678901", "RAÚL ANTONIO", "SÁNCHEZ", "CÁCERES", "1984-08-19", "2030-08-19"],
  ["76789012", "GLORIA", "TÁVARA", "NÚÑEZ", "1970-01-21", "2030-01-21"],
  ["77890123", "HÉCTOR IVÁN", "MOGOLLÓN", "PAZ", "1982-11-11", "2031-11-11"],
  ["78901234", "PATRICIA", "ZAPATA", "LEÓN", "1987-07-07", "2032-07-07"],
  ["79012345", "ÓSCAR", "PURIZACA", "ÁVILA", "1978-04-28", "2030-04-28"],
  ["80123456", "DIANA CAROLINA", "OLAYA", "GUTIÉRREZ", "1993-02-02", "2033-02-02"],
  ["81234567", "ÉDGAR", "IZQUIERDO", "SEMINARIO", "1976-09-30", "2030-09-30"],
  ["82345678", "TERESA DE JESÚS", "ÁLAMO", "FERNÁNDEZ", "1972-06-06", "2031-06-06"],
  // Personas SIN préstamos para probar el registro de nuevos préstamos:
  ["45678912", "JOSÉ", "PEÑA", "ÑAUPARI", "1990-01-15", "2032-01-15"],
  ["70707070", "MARÍA JOSÉ", "SÁNCHEZ", "CÓRDOVA", "1995-10-20", "2035-10-20"],
  ["41414141", "CÉSAR AUGUSTO", "MUÑOZ", "ÁVILA", "1982-03-08", "2030-03-08"],
  ["72727272", "ÑUSTA IRENE", "QUISPE", "HUAMÁN", "1999-12-24", "2034-12-24"],
  ["06123456", "AURELIO", "INFANTE", "RÚA", "1950-05-01", null], // mayor de 60: DNI no caduca
  // Casos que el sistema debe RECHAZAR:
  ["40111222", "VÍCTOR RAÚL", "ESPINOZA", "LEÓN", "1980-04-12", "2024-05-10"], // DNI caducado
  ["09876543", "TEÓFILO ÁNGEL", "RAMOS", "CÁRDENAS", "1948-02-29", null, true], // fallecido
];

type Pago =
  | { dia: number; cuotas: number; medio?: MedioPago; agencia?: number } // paga N cuotas
  | { dia: number; mitadVencida: true; medio?: MedioPago; agencia?: number } // amortización parcial
  | { dia: number; monto: number; medio?: MedioPago; agencia?: number }; // monto fijo (soles)

interface Escenario {
  dni: string;
  agencia: number;
  fecha: Fecha;
  capital: number; // soles
  plazo: number;
  pagos?: Pago[]; // `dia` = días contados desde la fecha del préstamo
}

export function escenarios(H: Fecha): Escenario[] {
  const d = (n: number) => sumarDias(H, n);
  // Vence a fin de mes (dentro del mes actual pero no esta semana si es posible)
  const finMes = sumarDias(finDeMes(H), -1);
  // Vence en el mes siguiente (no aparece en la vista inicial)
  const mesSiguiente = sumarDias(sumarDias(finDeMes(H), 1), 6);
  const desde = (venc: Fecha) => (sumarDias(venc, -30) > H ? H : sumarDias(venc, -30));
  // Pago parcial dentro del mes actual (hace 3 días o el 1.° del mes) y con la cuota 2 ya vencida.
  const parcialSeguro = 75 - Math.min(Number(H.slice(8)) - 1, 3);
  // Cliente que pagó puntualmente las primeras n cuotas (el día de su vencimiento) y luego dejó de pagar.
  const puntual = (n: number, medio: MedioPago = "efectivo"): Pago[] =>
    Array.from({ length: n }, (_, k) => ({ dia: 30 * (k + 1), cuotas: 1, medio }));
  // Préstamo cuya cuota «ultima» (la primera impaga) venció hace «dias» días.
  const vencioHace = (dias: number, ultima: number) => d(-(dias + 30 * ultima));
  return [
    // ---------------- TRUJILLO (2) ----------------
    { dni: "40523187", agencia: 2, fecha: d(-30), capital: 3000, plazo: 6 }, // vence HOY (amarillo)
    { dni: "41876209", agencia: 2, fecha: d(-26), capital: 1500, plazo: 12 }, // vence en 4 días (verde)
    { dni: "42345678", agencia: 2, fecha: d(-45), capital: 2000, plazo: 6 }, // moroso 15 días (rojo)
    {
      dni: "43219876", agencia: 2, fecha: d(-75), capital: 4000, plazo: 10, // moroso con amortización parcial este mes
      pagos: [{ dia: 29, cuotas: 1, medio: "efectivo" }, { dia: parcialSeguro, mitadVencida: true, medio: "yape" }],
    },
    {
      dni: "44556677", agencia: 2, fecha: d(-100), capital: 1200, plazo: 3, // pagado (negro)
      pagos: [{ dia: 30, cuotas: 1 }, { dia: 58, cuotas: 1, medio: "transferencia" }, { dia: 90, cuotas: 1, medio: "yape" }],
    },
    // Extrajudicial: pagó 5 de 6 cuotas y lleva 380 días sin abonar la última (pasó a extrajudicial hace 15 días).
    { dni: "70123456", agencia: 2, fecha: vencioHace(380, 6), capital: 1500, plazo: 6, pagos: puntual(5) },
    // Moroso 360 días: pagó 11 de 12 cuotas, debe solo la última; en 5 días pasa SOLO a extrajudicial.
    { dni: "49012345", agencia: 2, fecha: vencioHace(360, 12), capital: 1800, plazo: 12, pagos: puntual(11, "yape") },
    { dni: "48901234", agencia: 2, fecha: desde(mesSiguiente), capital: 5000, plazo: 6 }, // vigente que vence el mes siguiente
    { dni: "45612378", agencia: 2, fecha: desde(finMes), capital: 5000, plazo: 12 }, // cliente con 9 500 de capital…
    { dni: "45612378", agencia: 2, fecha: desde(finMes), capital: 4500, plazo: 6 }, // …le quedan S/ 500 de cupo
    {
      dni: "46789012", agencia: 2, fecha: d(-40), capital: 3000, plazo: 12, // adelantó 3 cuotas pagando en CHIMBOTE
      pagos: [{ dia: 28, cuotas: 3, medio: "yape", agencia: 1 }],
    },
    { dni: "47890123", agencia: 2, fecha: desde(finMes), capital: 800, plazo: 3 }, // vigente del mes
    // ---------------- CHIMBOTE (1) ----------------
    { dni: "71234567", agencia: 1, fecha: d(-70), capital: 1000, plazo: 6 }, // moroso 40 días, dos cuotas vencidas
    { dni: "72345678", agencia: 1, fecha: d(-24), capital: 600, plazo: 2 }, // vence en 6 días (verde)
    {
      dni: "73456789", agencia: 1, fecha: d(-50), capital: 2000, plazo: 6, // canceló todo por adelantado
      pagos: [{ dia: 20, cuotas: 6, medio: "transferencia" }],
    },
    { dni: "74567890", agencia: 1, fecha: d(-30), capital: 900, plazo: 3 }, // vence hoy
    // ---------------- CHICLAYO (3) ----------------
    {
      dni: "75678901", agencia: 3, fecha: d(-120), capital: 3500, plazo: 6, // moroso con abono hace 2 meses
      pagos: [{ dia: 45, monto: 300, medio: "efectivo" }],
    },
    { dni: "76789012", agencia: 3, fecha: desde(finMes), capital: 1000, plazo: 2 }, // vigente del mes
    { dni: "77890123", agencia: 3, fecha: vencioHace(410, 12), capital: 3000, plazo: 12, pagos: puntual(11) }, // extrajudicial
    // ---------------- PIURA (4) ----------------
    { dni: "78901234", agencia: 4, fecha: d(-30), capital: 2200, plazo: 4 }, // vence hoy
    { dni: "79012345", agencia: 4, fecha: d(-38), capital: 1500, plazo: 6 }, // moroso 8 días
    {
      dni: "80123456", agencia: 4, fecha: d(-95), capital: 700, plazo: 3, // pagado
      pagos: [{ dia: 30, cuotas: 1 }, { dia: 60, cuotas: 1 }, { dia: 88, cuotas: 1, medio: "yape" }],
    },
    // ---------------- TUMBES (5) ----------------
    { dni: "81234567", agencia: 5, fecha: d(-27), capital: 1300, plazo: 6 }, // vence en 3 días
    { dni: "82345678", agencia: 5, fecha: vencioHace(370, 4), capital: 1000, plazo: 4, pagos: puntual(3, "transferencia") }, // extrajudicial
  ];
}

const usuarioDe = (agencia: number) => agencia; // usuarios 1..5 = asesores de cada agencia

/** Reparte un monto en billetes y monedas (para el arqueo de ejemplo). */
function denominar(centimos: number): Record<string, number> {
  const r: Record<string, number> = {};
  let resto = centimos;
  for (const v of [20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10]) {
    const n = Math.floor(resto / v);
    if (n) r[(v / 100).toFixed(2)] = n;
    resto -= n * v;
  }
  return r;
}
const SERIES = ["", "B001", "B002", "B003", "B004", "B005"];

export async function sembrar(sql: Q, hoy: Fecha) {
  const personas = PADRON.map(([dni, nombres, ap, am, nac, cad, fall]) => ({
    dni, nombres, apellido_paterno: ap, apellido_materno: am, fecha_nacimiento: nac,
    nacionalidad: "PERUANA", fecha_caducidad: cad, fallecido: !!fall,
  }));
  const lista = escenarios(hoy).filter((e) => e.fecha <= hoy);

  // Clientes (nombre copiado del padrón)
  const clientes: Record<string, unknown>[] = [];
  const clienteId = new Map<string, number>();
  for (const e of lista) {
    if (clienteId.has(e.dni)) continue;
    const p = personas.find((x) => x.dni === e.dni)!;
    if (verificarIdentidad(p, e.fecha).length) throw new Error(`Semilla inválida: DNI ${e.dni}`);
    clienteId.set(e.dni, clientes.length + 1);
    clientes.push({
      id: clientes.length + 1, dni: p.dni, nombres: p.nombres, apellido_paterno: p.apellido_paterno,
      apellido_materno: p.apellido_materno, telefono: "9" + p.dni.slice(0, 8), direccion: null,
    });
  }

  // Préstamos, cuotas y pagos calculados con las reglas reales.
  const prestamos: Record<string, unknown>[] = [];
  const cuotas: Record<string, unknown>[] = [];
  type PagoTmp = { prestamo_id: number; agencia_id: number; usuario_id: number; fecha: Fecha; medio: MedioPago; monto: number; redondeo: number; detalle: unknown; nro: string | null };
  const pagos: PagoTmp[] = [];
  const evaluados: { dni: string; capital: number; plan: ReturnType<typeof generarCronograma>; pagos: { id: number; fecha: Fecha; monto: number; redondeo?: number }[] }[] = [];
  lista.forEach((e, idx) => {
    const id = idx + 1;
    const capital = Math.round(e.capital * 100);
    // Validar como si se otorgara en su fecha (tope de capital y morosidad del cliente).
    const previos = evaluados.filter((x) => x.dni === e.dni).map((x) => ({
      capital: x.capital, ev: evaluarPrestamo(x.plan, x.pagos.filter((g) => g.fecha <= e.fecha), e.fecha),
    }));
    const errores = validarSolicitud({ monto: capital, plazo: e.plazo, fecha: e.fecha }, resumirCliente(previos), e.fecha);
    if (errores.length) throw new Error(`Semilla inválida (${e.dni}): ${errores.join(" ")}`);
    const plan = generarCronograma(capital, e.plazo, e.fecha);
    prestamos.push({
      id, cliente_id: clienteId.get(e.dni), agencia_id: e.agencia, usuario_id: usuarioDe(e.agencia),
      fecha: e.fecha, capital: capital / 100, plazo_meses: e.plazo, cuota_fija: plan[0].cuota / 100,
    });
    for (const c of plan) {
      cuotas.push({
        prestamo_id: id, numero: c.numero, vencimiento: c.vencimiento, cuota: c.cuota / 100,
        interes: c.interes / 100, amortizacion: c.amortizacion / 100, saldo: c.saldo / 100,
      });
    }
    const historico: { id: number; fecha: Fecha; monto: number; redondeo?: number }[] = [];
    for (const p of e.pagos ?? []) {
      const fecha = sumarDias(e.fecha, p.dia);
      if (fecha > hoy) continue;
      const ev = evaluarPrestamo(plan, historico, fecha);
      let monto: number;
      if ("cuotas" in p) {
        monto = ev.cuotas.filter((c) => c.pendiente > 0).slice(0, p.cuotas).reduce((s, c) => s + c.pendiente, 0);
      } else if ("mitadVencida" in p) {
        monto = Math.round(ev.deudaVencida / 2);
      } else monto = Math.round(p.monto * 100);
      const medio = p.medio ?? "efectivo";
      // En efectivo se cobra en múltiplos de S/ 0.10 (los céntimos sueltos de la cuota se redondean a favor del cliente).
      if (medio === "efectivo") monto = efectivoRedondeado(monto);
      const { ap, detalle } = calcularPago(plan, historico, fecha, monto, medio);
      historico.push({ id: historico.length + 1, fecha, monto, redondeo: ap.redondeo });
      const agencia = p.agencia ?? e.agencia;
      pagos.push({
        prestamo_id: id, agencia_id: agencia, usuario_id: usuarioDe(agencia), fecha, medio, monto, redondeo: ap.redondeo, detalle,
        nro: medio === "efectivo" ? null : String(10000000 + id * 97 + p.dia),
      });
    }
    evaluados.push({ dni: e.dni, capital, plan, pagos: historico });
  });
  // Comprobantes numerados en orden cronológico.
  pagos.sort((a, b) => (a.fecha === b.fecha ? a.prestamo_id - b.prestamo_id : a.fecha < b.fecha ? -1 : 1));
  const filasPagos = pagos.map((g, i) => ({
    id: i + 1, prestamo_id: g.prestamo_id, agencia_id: g.agencia_id, usuario_id: g.usuario_id, fecha: g.fecha,
    medio: g.medio, nro_operacion: g.nro, monto: g.monto / 100, redondeo: g.redondeo / 100,
    monto_cuotas: (g.monto + g.redondeo) / 100, comprobante: `${SERIES[g.agencia_id]}-${String(i + 1).padStart(8, "0")}`,
    detalle: g.detalle,
  }));

  // ---------- Cajas: últimos 6 días cerradas con arqueo; hoy, abierta solo si ya hubo movimientos ----------
  const cajas: Record<string, unknown>[] = [];
  const movs: Record<string, unknown>[] = [];
  const hora = (f: Fecha, h: string) => `${f}T${h}:00-05:00`;
  // Diferencias de arqueo de ejemplo (faltante / sobrante) para el reporte del gerente.
  const diferencias: Record<string, [number, string]> = {
    [`3|${sumarDias(hoy, -2)}`]: [-1000, "Faltante de S/ 10.00: vuelto entregado de más a un cliente; el asesor repone."],
    [`4|${sumarDias(hoy, -3)}`]: [50, "Sobrante de S/ 0.50 por redondeo de vuelto; se deposita en bóveda."],
  };
  for (let k = -6; k <= 0; k++) {
    const fecha = sumarDias(hoy, k);
    for (const agencia of [1, 2, 3, 4, 5]) {
      const desembolsos = prestamos.filter((p) => p.agencia_id === agencia && p.fecha === fecha);
      const cobros = filasPagos.filter((g) => g.agencia_id === agencia && g.fecha === fecha);
      if (k === 0 && !desembolsos.length && !cobros.length) continue; // hoy: la abre el asesor en la demo
      const id = cajas.length + 1;
      const rem = remesaApertura(agencia, SERIES[agencia], fecha);
      let caja = rem.monto;
      let t = 0;
      const mov = (tipo: string, monto: number, extra: Record<string, unknown> = {}) =>
        movs.push({ caja_id: id, tipo, medio: "efectivo", monto: monto / 100, referencia: null, prestamo_id: null, pago_id: null,
          creado_en: hora(fecha, `${String(8 + Math.floor(t / 4)).padStart(2, "0")}:${String((t++ % 4) * 15).padStart(2, "0")}`), ...extra });
      mov("apertura", rem.monto, { referencia: rem.codigo });
      for (const g of cobros) {
        const monto = Math.round(Number(g.monto) * 100);
        mov("cobro", monto, { medio: g.medio, referencia: g.comprobante, prestamo_id: g.prestamo_id, pago_id: g.id });
        if (g.medio === "efectivo") caja += monto;
      }
      for (const p of desembolsos) {
        const monto = Math.round(Number(p.capital) * 100);
        if (monto > caja) {
          const falta = Math.ceil((monto - caja) / 100000) * 100000;
          mov("remesa_ingreso", falta, { referencia: `REM-${SERIES[agencia]}-${fecha.slice(8)}${fecha.slice(5, 7)}${fecha.slice(2, 4)}-B` });
          caja += falta;
        }
        mov("desembolso", monto, { referencia: `P-${String(p.id).padStart(5, "0")}`, prestamo_id: p.id });
        caja -= monto;
      }
      const abierta = k === 0;
      const [dif, obs] = diferencias[`${agencia}|${fecha}`] ?? [0, null];
      cajas.push({
        id, agencia_id: agencia, usuario_id: usuarioDe(agencia), fecha, codigo_remesa: rem.codigo, saldo_inicial: rem.monto / 100,
        estado: abierta ? "abierta" : "cerrada", abierta_en: hora(fecha, "08:00"), cerrada_en: abierta ? null : hora(fecha, "18:30"),
        esperado: abierta ? null : caja / 100, declarado: abierta ? null : (caja + dif) / 100, diferencia: abierta ? null : dif / 100,
        denominaciones: abierta ? null : denominar(caja + dif), observacion: obs,
      });
    }
  }

  await sql.begin(async (tx) => {
    const q = tx as unknown as Q;
    await q`truncate caja_movimientos, cajas, pagos, cuotas, prestamos, clientes, padron_reniec restart identity cascade`;
    for (const c of CUENTAS_DEMO) await q`update usuarios set usuario = ${c.usuario}, clave_hash = ${hashClave(c.clave)} where id = ${c.id}`;
    await q`insert into padron_reniec ${q(personas)}`;
    await q`insert into clientes (id, dni, nombres, apellido_paterno, apellido_materno, telefono, direccion)
            overriding system value select * from jsonb_to_recordset(${q.json(clientes as never)})
            as t(id bigint, dni text, nombres text, apellido_paterno text, apellido_materno text, telefono text, direccion text)`;
    await q`insert into prestamos (id, cliente_id, agencia_id, usuario_id, fecha, capital, plazo_meses, cuota_fija)
            overriding system value
            select * from jsonb_to_recordset(${q.json(prestamos as never)})
            as t(id bigint, cliente_id bigint, agencia_id smallint, usuario_id smallint, fecha date, capital numeric, plazo_meses int, cuota_fija numeric)`;
    await q`insert into cuotas ${q(cuotas)}`;
    if (filasPagos.length) {
      await q`insert into pagos (id, prestamo_id, agencia_id, usuario_id, fecha, medio, nro_operacion, monto, redondeo, monto_cuotas, comprobante, detalle)
              overriding system value
              select * from jsonb_to_recordset(${q.json(filasPagos as never)})
              as t(id bigint, prestamo_id bigint, agencia_id smallint, usuario_id smallint, fecha date, medio text, nro_operacion text,
                   monto numeric, redondeo numeric, monto_cuotas numeric, comprobante text, detalle jsonb)`;
    }
    await q`select setval(pg_get_serial_sequence('clientes', 'id'), ${clientes.length})`;
    await q`select setval(pg_get_serial_sequence('prestamos', 'id'), ${prestamos.length})`;
    await q`select setval(pg_get_serial_sequence('pagos', 'id'), ${Math.max(1, filasPagos.length)}, ${filasPagos.length > 0})`;
    await q`select setval('comprobante_seq', ${Math.max(1, filasPagos.length)}, ${filasPagos.length > 0})`;
    await q`create sequence if not exists factura_seq start 1`;
    await q`select setval('factura_seq', 1, false)`;
    if (cajas.length) {
      await q`insert into cajas (id, agencia_id, usuario_id, fecha, codigo_remesa, saldo_inicial, estado, abierta_en, cerrada_en, esperado, declarado, diferencia, denominaciones, observacion)
              overriding system value select * from jsonb_to_recordset(${q.json(cajas as never)})
              as t(id bigint, agencia_id smallint, usuario_id smallint, fecha date, codigo_remesa text, saldo_inicial numeric, estado text,
                   abierta_en timestamptz, cerrada_en timestamptz, esperado numeric, declarado numeric, diferencia numeric, denominaciones jsonb, observacion text)`;
      await q`insert into caja_movimientos (caja_id, tipo, medio, monto, referencia, prestamo_id, pago_id, creado_en)
              select * from jsonb_to_recordset(${q.json(movs as never)})
              as t(caja_id bigint, tipo text, medio text, monto numeric, referencia text, prestamo_id bigint, pago_id bigint, creado_en timestamptz)`;
    }
    await q`select setval(pg_get_serial_sequence('cajas', 'id'), ${Math.max(1, cajas.length)}, ${cajas.length > 0})`;
  });
  return { personas: personas.length, prestamos: prestamos.length, pagos: filasPagos.length };
}
