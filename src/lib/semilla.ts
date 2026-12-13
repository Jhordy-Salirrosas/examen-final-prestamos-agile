// Datos semilla para la demostración. Se generan RELATIVOS a la fecha `hoy` usando las
// mismas operaciones reales del sistema (otorgar préstamo y registrar pago), de modo que
// siempre existan préstamos que vencen hoy, esta semana, morosos, pagados y extrajudiciales.
import { finDeMes, sumarDias, type Fecha } from "./fechas";
import { evaluarPrestamo, type MedioPago } from "./negocio";
import { cargarPrestamos, otorgarPrestamo, registrarPago, type Q } from "./repositorio";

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
  | { dia: number; cuotas: number; medio?: MedioPago; agencia?: number } // paga mora + N cuotas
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
    { dni: "70123456", agencia: 2, fecha: d(-430), capital: 2500, plazo: 4 }, // extrajudicial (más de 1 año sin abono)
    { dni: "49012345", agencia: 2, fecha: d(-390), capital: 1800, plazo: 3 }, // moroso 360 días: en 5 días pasa a extrajudicial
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
    { dni: "77890123", agencia: 3, fecha: d(-500), capital: 6000, plazo: 12 }, // extrajudicial
    // ---------------- PIURA (4) ----------------
    { dni: "78901234", agencia: 4, fecha: d(-30), capital: 2200, plazo: 4 }, // vence hoy
    { dni: "79012345", agencia: 4, fecha: d(-38), capital: 1500, plazo: 6 }, // moroso 8 días
    {
      dni: "80123456", agencia: 4, fecha: d(-95), capital: 700, plazo: 3, // pagado
      pagos: [{ dia: 30, cuotas: 1 }, { dia: 60, cuotas: 1 }, { dia: 88, cuotas: 1, medio: "yape" }],
    },
    // ---------------- TUMBES (5) ----------------
    { dni: "81234567", agencia: 5, fecha: d(-27), capital: 1300, plazo: 6 }, // vence en 3 días
    { dni: "82345678", agencia: 5, fecha: d(-450), capital: 3000, plazo: 6 }, // extrajudicial
  ];
}

const usuarioDe = (agencia: number) => agencia; // usuarios 1..5 = asesores de cada agencia

export async function sembrar(sql: Q, hoy: Fecha) {
  await sql`truncate pagos, cuotas, prestamos, clientes, padron_reniec restart identity cascade`;
  await sql`alter sequence comprobante_seq restart with 1`;
  const filas = PADRON.map(([dni, nombres, ap, am, nac, cad, fall]) => ({
    dni, nombres, apellido_paterno: ap, apellido_materno: am, fecha_nacimiento: nac,
    nacionalidad: "PERUANA", fecha_caducidad: cad, fallecido: !!fall,
  }));
  await sql`insert into padron_reniec ${sql(filas)}`;

  // Eventos en orden cronológico global (préstamos y pagos).
  type Ev = { fecha: Fecha; orden: number; run: () => Promise<void> };
  const eventos: Ev[] = [];
  const ids = new Map<number, number>();
  escenarios(hoy).forEach((e, idx) => {
    eventos.push({
      fecha: e.fecha, orden: idx,
      run: async () => {
        ids.set(idx, await otorgarPrestamo(sql, {
          dni: e.dni, monto: Math.round(e.capital * 100), plazo: e.plazo, fecha: e.fecha,
          usuarioId: usuarioDe(e.agencia), agenciaId: e.agencia,
          telefono: "9" + e.dni.slice(0, 8),
        }, e.fecha));
      },
    });
    for (const p of e.pagos ?? []) {
      const fecha = sumarDias(e.fecha, p.dia);
      eventos.push({
        fecha, orden: 1000 + idx,
        run: async () => {
          const id = ids.get(idx)!;
          const [pr] = await cargarPrestamos(sql, fecha, { prestamoId: id });
          const ev = evaluarPrestamo(pr.plan, pr.pagos, fecha);
          let monto: number;
          if ("cuotas" in p) {
            monto = ev.moraPendiente + ev.cuotas.filter((c) => c.pendiente > 0).slice(0, p.cuotas).reduce((s, c) => s + c.pendiente, 0);
          } else if ("mitadVencida" in p) {
            monto = ev.moraPendiente + Math.round(ev.deudaVencida / 2);
          } else monto = Math.round(p.monto * 100);
          const agencia = p.agencia ?? e.agencia;
          const medio = p.medio ?? "efectivo";
          await registrarPago(sql, {
            prestamoId: id, monto, medio, nroOperacion: medio === "efectivo" ? undefined : String(10000000 + id * 97 + p.dia),
            usuarioId: usuarioDe(agencia), agenciaId: agencia,
          }, fecha);
        },
      });
    }
  });
  eventos.sort((a, b) => (a.fecha === b.fecha ? a.orden - b.orden : a.fecha < b.fecha ? -1 : 1));
  for (const ev of eventos) {
    if (ev.fecha > hoy) continue;
    await ev.run();
  }
  return { personas: PADRON.length, prestamos: ids.size };
}
