# Sistema de Préstamos por Agencia — Examen Final

## Cómo abrirlo
Doble clic en **`index.html`** (se abre en el navegador, sin servidor ni internet).
Todo está en ese único archivo: interfaz, datos semilla y lógica.
Los cambios se guardan en el navegador (localStorage); el botón **«↺ Restablecer datos»** vuelve a los datos semilla para repetir la demostración.

## El negocio (según el docente)
Préstamos personales de libre disponibilidad, **a sola firma, sin evaluación en Infocorp**,
presenciales en agencia (el sistema es para los trabajadores, no para el cliente por web).
**5 agencias** en la costa norte: **Chimbote, Trujillo, Chiclayo, Piura y Tumbes**.
Interés **30% TEA** (tasa mensual equivalente). Solo clientes **nacionales con DNI vigente
y no fallecidos**; el nombre debe registrarse **exacto como en el DNI** (con tildes), porque
si no paga se va a proceso extrajudicial y un dato mal escrito lo invalida.

## Reglas implementadas
1. **Registrar préstamo**: datos mínimos nombre, fecha, monto y plazo (1 mes a 5 años).
   Sin monto mínimo (para poder hacer pruebas con pocos soles).
2. **Tope de capital S/ 10 000 por cliente**: puede tener varios préstamos a la vez mientras
   la suma del capital vigente no pase de 10 000 (pasarse obligaría a reportar un ROS a la SBS).
   El sistema muestra el cupo disponible y rechaza lo que lo supere.
3. **Cronograma de pagos** generado al registrar: cuotas cada **30 días** con capital e interés,
   listo para entregar al cliente (queda en el detalle del préstamo).
4. **Vista inicial del asesor**: solo su agencia, vigentes del mes actual + morosos.
   Pagados, extrajudiciales y otras agencias solo aparecen si se buscan.
5. **Colores**: moroso rojo, vence esta semana verde, vence hoy amarillo, pagado negro.
6. **Morosidad**: si pasa la fecha de la cuota, el cliente es moroso y **no recibe otro
   préstamo** (igual si es extrajudicial). **Mora 1% diario**; si amortiza una parte, la mora
   se detiene el resto de ese mes y al mes siguiente se vuelve a aplicar sobre el saldo.
7. **Extrajudicial automático**: un año de moroso sin ningún abono → pasa a extrajudicial
   (lo cobra una firma de abogados; el sistema solo lo marca y lo lista).
8. **Pagos**: efectivo, Yape o transferencia, en **cualquier agencia** (presta en Trujillo,
   puede pagar en Chimbote). El pago se aplica **en orden**, primero la cuota vencida más
   antigua; se puede **adelantar cuotas** o cancelar todo. **Sin refinanciamiento.**
   Se emite **comprobante** imprimible/descargable.
9. **Rol gerente**: ve las 5 agencias — préstamos activos, morosos, extrajudiciales (con
   nombres) e ingresos por agencia. El asesor solo ve su agencia.
10. **Fecha simulable** para comprobar vencimientos, mora y el paso a extrajudicial en la exposición.

## Pruebas
`node pruebas.mjs` — **38 pruebas** de la lógica (vista inicial, colores, mora, cronograma
30% TEA, tope de 10 000, bloqueo a morosos/extrajudiciales, extrajudicial al año, adelanto
de cuotas en orden, pago en otra agencia, panel del gerente). Todas pasan.

## Guion de exposición (2–3 minutos)
1. «Al abrir como asesor de Trujillo solo veo mi agencia: vigentes de diciembre y morosos.
   Pagados, extrajudiciales y otras agencias solo aparecen si los busco.»
2. «Registro un préstamo nuevo: nombre exacto como en el DNI, fecha, monto y plazo.
   El sistema valida el tope de capital de S/ 10 000 por cliente y genera el cronograma
   cada 30 días al 30% TEA para entregárselo al cliente.»
3. «Si intento prestarle a un moroso o pasarme del cupo, el sistema lo rechaza y dice por qué.»
4. «Los colores avisan: rojo moroso, amarillo vence hoy, verde vence esta semana, negro pagado.
   La mora es 1% diario; si amortiza una parte se detiene ese mes y el siguiente se reanuda.»
5. «Registro un pago por Yape en otra agencia: se aplica a la cuota más antigua, puedo
   adelantar cuotas y sale el comprobante del cliente.»
6. «Como gerente veo las 5 agencias: activos, ingresos, morosos y quiénes están en
   extrajudicial. Y con la fecha simulable muestro cómo un moroso de un año sin abono
   pasa solo a extrajudicial.»

## Entrega y exposición (recordatorio)
Grupos de 2 a 6 (sin trabajos individuales). Un integrante sube a Canvas un Word con los
nombres del grupo y el enlace a la solución, hoy 13 dic antes de las 23:59. El orden de
exposición es inverso al de publicación (el último que sube expone primero). Llevar todo
lo necesario para probar la solución sin restricciones: cualquiera del grupo puede salir
sorteado a defenderla solo, así que todos deben manejarla.
