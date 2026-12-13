# Préstamos Costa Norte — Examen final Agile

Sistema real para registrar préstamos personales en las 5 agencias (Chimbote, Trujillo, Chiclayo,
Piura y Tumbes), generar el cronograma de pagos, cobrar cuotas con mora y dar al gerente la visión
por agencia.

- **Stack:** Next.js 16 (App Router, TypeScript) · Supabase Postgres · Vercel (despliegue automático en cada push a `main`).
- **Sin login con contraseña** para que el docente pruebe sin restricciones: arriba a la derecha se elige
  «Ingresar como» (asesor de cada agencia o gerente) y la **fecha actual simulada**.

## Reglas del negocio implementadas

| Regla | Dónde |
|---|---|
| Préstamo presencial a sola firma, sin Infocorp; datos mínimos: cliente, fecha, monto, plazo | Nuevo préstamo |
| Solo peruanos con **DNI vigente y no fallecido**; el **nombre se toma exacto del padrón RENIEC** (no se digita) | Nuevo préstamo, Padrón RENIEC |
| TEA 30 % → tasa de 30 días 2.2104 %, cuota fija, **vencimientos cada 30 días**; cronograma imprimible para el cliente | `generarCronograma`, Cronograma |
| Plazo de **1 a 60 meses**; sin monto mínimo real (desde S/ 1) | `validarSolicitud` |
| **Tope de S/ 10 000 de capital por cliente** sumando sus préstamos no cancelados (varios préstamos permitidos) | `validarSolicitud`, transacción con bloqueo |
| **Moroso o extrajudicial no recibe otro préstamo** | `validarSolicitud` |
| Vista inicial: **préstamos de mi agencia vigentes del mes + morosos**; pagados, extrajudiciales y otras agencias solo al buscar | Préstamos |
| Colores con leyenda: **moroso rojo, vence hoy amarillo, vence esta semana (7 días) verde, pagado negro** (extrajudicial morado) | Préstamos |
| **Mora 1 % diario** sobre la deuda atrasada; si amortiza una parte, la mora se **detiene el resto de ese mes** y desde el 1.° del mes siguiente vuelve a correr sobre el saldo | `evaluarPrestamo` |
| Pago en **efectivo, Yape o transferencia**, en **cualquier agencia**; se aplica a la mora y luego a la **cuota más antigua**; **adelanto de cuotas** sin refinanciamiento; **comprobante** imprimible | Detalle del préstamo, Comprobante |
| **Un año de morosidad sin ningún abono → extrajudicial** (la cobranza pasa a la firma de abogados) | `evaluarPrestamo` |
| **Gerente**: panel por agencia con activos, morosos, extrajudiciales (con nombres) e ingresos; los asesores no lo ven | Panel gerencial |
| Dashboard con KPI (cartera vigente, morosos, vence hoy, vence esta semana, recaudado del mes, mora acumulada) y gráficos SVG propios | Inicio, `src/lib/indicadores.ts` |
| Lista de cobranza del día ordenada por vencimiento, imprimible | Cobranza del día |
| Deuda total desglosada en capital pendiente + interés pendiente + mora; aviso de días que faltan para extrajudicial | Préstamos, detalle |

Los estados (vigente, moroso, extrajudicial, pagado), la mora y los colores **no se guardan**: se calculan
con el cronograma, los pagos y la fecha actual (real o simulada), por eso nunca quedan desactualizados.

## Ejecutar en local

```bash
npm install
# .env.local con DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-sa-east-1.pooler.supabase.com:6543/postgres
npm run db:schema   # crea las tablas (schema.sql)
npm run db:seed     # carga datos de demostración relativos a hoy (o: npm run db:seed 2026-12-13)
npm run dev
npm test            # 27 pruebas de las reglas del negocio y de los indicadores
```

En la aplicación, **Padrón RENIEC → Reiniciar datos** vuelve a cargar la semilla relativa a la fecha actual.

## Datos de demostración (para probar)

| DNI | Caso |
|---|---|
| 45678912 · 70707070 · 41414141 · 72727272 | Personas sin préstamos: registrar uno nuevo (nombres con tildes y Ñ) |
| 06123456 | Adulto mayor, DNI sin caducidad |
| 40111222 | DNI **caducado** → rechazado |
| 09876543 | **Fallecido** → rechazado |
| 45612378 | Ya tiene S/ 9 500 de capital → solo puede recibir S/ 500 |
| 42345678 | Moroso → no puede recibir otro préstamo |
| 70123456 | Extrajudicial: pagó 5 de 6 cuotas y lleva 380 días sin abonar |
| 49012345 | Moroso 360 días: pagó 11 de 12 cuotas, debe solo la última (mora ≈ S/ 623). Aviso «Extrajudicial en 5 d»; al avanzar la fecha 5 días pasa solo a **extrajudicial** |
| 43219876 | Amortizó parte de lo atrasado este mes → etiqueta «Mora detenida» hasta fin de mes (frente a 42345678, moroso con los mismos días que sí acumula mora) |
| 46789012 | Préstamo de Trujillo con 3 cuotas adelantadas pagadas en **Chimbote** por Yape |

Organización ágil (backlog, historias de usuario y producto mínimo viable): [docs/BACKLOG-MVP.md](docs/BACKLOG-MVP.md).
