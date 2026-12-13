# Backlog, historias de usuario y producto mínimo viable

**Producto:** sistema web de préstamos personales para las 5 agencias de Préstamos Costa Norte
(Chimbote, Trujillo, Chiclayo, Piura y Tumbes). Lo usan los trabajadores en la agencia; el cliente no entra al sistema.

**Problema que resuelve:** los préstamos se llevaban en una hoja de cálculo. Un nombre mal escrito
(«Jose» en lugar de «José») hace perder el proceso extrajudicial, y los cálculos de cuotas y mora se hacían a mano.

**Roles del equipo (Scrum):** Product Owner = dueño del negocio (el profesor). El equipo de desarrollo es el grupo,
con roles rotativos de Scrum Master. Hay un solo sprint de entrega con revisión el día de la exposición.

## Usuarios del sistema

| Usuario | Qué necesita |
|---|---|
| Asesor de venta (uno por agencia) | Registrar préstamos con los datos exactos del cliente, entregar el cronograma, cobrar cuotas y dar comprobante, y ver los préstamos de su agencia. |
| Gerente | Ver por agencia los activos, ingresos, morosos y extrajudiciales (con nombres) para la firma de abogados. |

## Product backlog

Prioridad MoSCoW (M = imprescindible, S = debería, C = podría). Los puntos son de esfuerzo relativo (Fibonacci).

| ID | Historia de usuario | Criterios de aceptación | Prior. | Pts | Sprint |
|---|---|---|---|---|---|
| HU-01 | Como **asesor**, quiero identificar al cliente por su DNI y obtener su nombre exacto del padrón, para que el nombre sea válido en un proceso extrajudicial. | Solo DNI peruano de 8 dígitos. Se rechaza carné de extranjería, pasaporte, DNI caducado y fallecido. El nombre no se escribe: se copia con tildes y Ñ. | M | 5 | 1 |
| HU-02 | Como **asesor**, quiero registrar un préstamo con fecha, monto y plazo, para atender al cliente en la agencia a sola firma. | Plazo de 1 a 60 meses. TEA 30 %. Sin Infocorp. Queda registrado en Supabase con la agencia y el asesor. | M | 5 | 1 |
| HU-03 | Como **asesor**, quiero generar e imprimir el cronograma de pagos, para entregárselo al cliente. | Cuota fija con vencimientos cada 30 días. Interés, capital y saldo por cuota. Versión imprimible. | M | 3 | 1 |
| HU-04 | Como **dueño**, quiero que ningún cliente supere S/ 10 000 de capital, para no tener que reportar un ROS a la SBS. | Suma el capital de todos sus préstamos no cancelados. Indica cuánto se le puede prestar como máximo. Un préstamo pagado libera el cupo. | M | 3 | 1 |
| HU-05 | Como **dueño**, quiero que un cliente moroso o extrajudicial no reciba otro préstamo. | El sistema bloquea el registro e indica el motivo. | M | 2 | 1 |
| HU-06 | Como **asesor**, quiero ver al ingresar los préstamos de mi agencia vigentes del mes y los morosos, con colores, para saber a quién cobrar. | Moroso rojo, vence hoy amarillo, vence esta semana verde, pagado negro, con leyenda. Pagados, extrajudiciales y otras agencias solo aparecen al buscar. | M | 3 | 1 |
| HU-07 | Como **asesor**, quiero registrar el pago de una cuota en efectivo, Yape o transferencia y dar un comprobante. | Se paga primero la mora y luego la cuota más antigua. Se permite adelantar cuotas, sin refinanciamiento. Yape y transferencia exigen N.° de operación. Comprobante numerado por agencia. | M | 8 | 1 |
| HU-08 | Como **dueño**, quiero cobrar mora de 1 % diario sobre la deuda vencida. | Si el cliente amortiza parte de lo atrasado, la mora se detiene el resto del mes y se reanuda el mes siguiente sobre el saldo. | M | 5 | 1 |
| HU-09 | Como **cliente**, quiero pagar en cualquier agencia aunque el préstamo sea de otra. | El pago queda registrado como ingreso de la agencia donde se pagó. | S | 2 | 1 |
| HU-10 | Como **dueño**, quiero que tras un año moroso sin ningún abono el préstamo pase a extrajudicial. | Cambio automático y aviso de los días que faltan. La agencia ya no recibe pagos. Aparece en la lista para la firma de abogados. | M | 3 | 1 |
| HU-11 | Como **gerente**, quiero un panel por agencia con activos, morosos, extrajudiciales (con nombres) e ingresos, que los asesores no vean. | Comparativo de las 5 agencias con gráficos. Acceso restringido a los asesores. | M | 5 | 1 |
| HU-12 | Como **equipo**, queremos simular la fecha actual, para probar vencimientos, mora y extrajudicial sin esperar días reales. | Selector de fecha y botones +1, +7 y +30 días. Todos los estados se recalculan con esa fecha. | M | 2 | 1 |
| HU-13 | Como **asesor**, quiero un resumen con indicadores y gráficos de mi agencia. | Cartera vigente, morosos, vence hoy y esta semana, recaudado del mes, mora acumulada, distribución por estado y vencimientos de los próximos 30 días. | S | 5 | 1 |
| HU-14 | Como **asesor**, quiero una lista de cobranza del día imprimible. | Cuotas vencidas y que vencen hoy, ordenadas por vencimiento, con el monto a cobrar y teléfono. | S | 3 | 1 |
| HU-15 | Como **cliente**, quiero pagar en línea con una pasarela (tarjeta o Yape integrado). | Cobro en línea con confirmación automática. | C | 13 | 2 |
| HU-16 | Como **dueño**, quiero consultar RENIEC en línea en lugar del padrón local. | Integración con el servicio oficial (de pago). | C | 8 | 2 |
| HU-17 | Como **dueño**, quiero que cada trabajador ingrese con usuario y contraseña. | Inicio de sesión con roles. En la demo se elige el usuario para que el profesor pruebe sin restricciones. | S | 5 | 2 |
| HU-18 | Como **gerente**, quiero exportar la lista de extrajudiciales para la firma de abogados. | Archivo con datos del cliente y la deuda desglosada. | C | 3 | 2 |

**Velocidad del sprint 1:** 62 puntos (HU-01 a HU-14).

## Producto mínimo viable (sprint 1)

El MVP es lo que el negocio puede **poner a trabajar desde el primer día** en sus 5 agencias:

1. Registrar préstamos con identidad asegurada (HU-01 a HU-05). Es el problema principal del negocio.
2. Entregar el cronograma (HU-03) y ver la cartera de la agencia con colores (HU-06).
3. Cobrar cuotas en ventanilla con comprobante, con mora y paso a extrajudicial (HU-07 a HU-10).
4. Dar información al gerente (HU-11) y a la agencia (HU-13, HU-14).

**Por qué incluimos los pagos:** el profesor sugirió dejarlos fuera del MVP por complejos. Sin embargo, el
enunciado del examen pide mora, colores de morosidad y comprobante, y eso solo es real si los pagos funcionan
completos. Por eso el pago se registra **en ventanilla**: efectivo, o Yape y transferencia con su número de operación.
La pasarela de pago en línea (HU-15) queda para el sprint 2.

**Fuera del MVP (sprint 2):** pasarela en línea, RENIEC en línea, inicio de sesión con contraseña y exportación para abogados.

## Definición de terminado (DoD)

- La regla está implementada en el servidor. No basta con la pantalla: si se fuerza el envío, el servidor también la rechaza.
- Tiene una prueba automática cuando es una regla de negocio (`npm test`: 27 pruebas).
- Los datos se guardan en Supabase Postgres; no hay datos de prueba en el navegador.
- Está desplegado en Vercel desde la rama `main` y se probó en la URL pública.
- Está documentado en el README o en `docs/PRUEBAS-Y-GUION.md`.

## Decisiones de diseño

- **Estados calculados, no guardados:** vigente, moroso, extrajudicial, pagado, la mora y los colores se calculan con el
  cronograma, los pagos y la fecha. Nunca quedan desactualizados, y la fecha simulada funciona sin tocar la base.
- **Montos en céntimos:** se trabaja con números enteros para evitar errores de redondeo.
- **Mora simple:** 1 % diario sobre las cuotas vencidas. La mora no genera mora.
- **Lo abonado a una cuota cubre primero su interés y luego su capital.** Así se muestra la deuda total desglosada en capital, interés y mora.
