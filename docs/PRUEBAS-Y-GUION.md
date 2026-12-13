# Pruebas realizadas y guion de exposición

Aplicación: **https://examen-final-prestamos-agile.vercel.app**

## Pruebas sobre la aplicación desplegada (13/12/2026)

| # | Requisito | Prueba y resultado |
|---|---|---|
| 1 | Vista inicial por agencia | Asesor Trujillo ve 8 préstamos: 3 morosos, 1 vence hoy, 1 vence esta semana y 3 vigentes con cuota en diciembre. Quedan ocultos: el pagado, el extrajudicial y 2 que vencen en enero («Hay 4 préstamo(s) más… use la búsqueda»). |
| 2 | Búsqueda | «carmen» → pagado (negro); estado extrajudicial → 3 (Trujillo, Chiclayo, Tumbes); «zapata» → Chimbote y Piura; «jose» encuentra «JOSÉ» (sin importar tildes). |
| 3 | Colores y leyenda | Rojo = moroso, amarillo = vence hoy, verde = vence en ≤ 7 días, negro = pagado, morado = extrajudicial; leyenda visible. |
| 4 | Identidad (RENIEC) | DNI 40111222 → «DNI CADUCADO»; 09876543 → «FALLECIDO»; carné de extranjería o pasaporte → solo DNI peruano. El servidor también rechaza aunque se fuerce el envío. |
| 5 | Moroso / extrajudicial no reciben préstamo | 42345678 → «El cliente es MOROSO…»; 70123456 → «…EXTRAJUDICIAL…». |
| 6 | Tope de S/ 10 000 | 45612378 (S/ 9 500 vigentes) pide S/ 1 000 → «como máximo se le puede prestar S/ 500.00». |
| 7 | Registro + cronograma | 45678912, S/ 5 000, 6 meses → P-00025 «JOSÉ PEÑA ÑAUPARI» (nombre exacto del padrón), 6 cuotas de S/ 898.98 cada 30 días (12/01/2027 … 11/06/2027), intereses S/ 393.86; cronograma imprimible. |
| 8 | Adelanto de cuotas + Yape + comprobante | Pago de S/ 1 797.96 por Yape (op. YP-778812) → cuotas 1 y 2 canceladas; próxima, la 3 (13/03/2027); comprobante B002-00000012. |
| 9 | Pago en otra agencia + mora primero | Asesora de Chimbote cobra S/ 200 del préstamo de Trujillo P-00003 (15 días de atraso, mora S/ 54.00 = 15 × 1 % × S/ 359.59) → mora S/ 54.00 + cuota 1 S/ 146.00; comprobante B001-00000013 de la agencia Chimbote. |
| 10 | Mora detenida y reanudada | Tras ese abono parcial: al 31/12 mora S/ 0.00 («detenida hasta el 31/12/2026»); el 01/01/2027 se reanuda: 1 % × S/ 573.18 = S/ 5.73. |
| 11 | Extrajudicial automático | P-00007 (360 días moroso sin abono) al 18/12/2026 → 365 días → Extrajudicial (morado). |
| 12 | Extrajudicial no paga en agencia | P-00007 y P-00006 muestran el aviso de la firma de abogados y no tienen formulario de pago. |
| 13 | Roles | La asesora de Chimbote no ve «Panel gerencial» en el menú y /gerente muestra «Acceso restringido». El gerente ve, por agencia, activos, capital, morosos, extrajudiciales (con nombres), pagados, ingresos del mes, acumulados y mora cobrada. |
| 14 | Pruebas automáticas | `npm test`: 21 pruebas de las reglas (TEA, cronograma, mora, detención, orden de pago, adelanto, extrajudicial, tope, plazos, identidad). |

Después de las pruebas se reinició la base con **Padrón RENIEC → Reiniciar datos**.

## Guion de exposición (≈ 5 minutos, lo puede dar cualquier integrante)

1. **Problema** (20 s): «Los préstamos se anotaban en Excel. Un nombre mal escrito (José sin tilde) invalidaba el proceso extrajudicial. Por eso hicimos un sistema web para las 5 agencias, para los trabajadores y no para el cliente.»
2. **Vista inicial** (40 s): entrar como *Asesor — Trujillo*. Se ven solo los préstamos de Trujillo vigentes del mes y los morosos. Explicar la leyenda: rojo, amarillo, verde y negro. Buscar «Carmen» para que aparezca el pagado y filtrar por *Extrajudicial*.
3. **Registrar préstamo** (80 s): *Nuevo préstamo*.
   - Probar el DNI 40111222: está caducado y se rechaza.
   - Probar el DNI 42345678: es moroso y se rechaza.
   - Probar el DNI 45612378 pidiendo S/ 1 000: supera el tope de S/ 10 000.
   - Registrar con el DNI 45678912: el nombre «JOSÉ PEÑA ÑAUPARI» sale del padrón y no se escribe. Elegir monto, plazo de 1 a 60 meses y TEA 30 %; abrir el cronograma cada 30 días e imprimirlo para el cliente.
4. **Cobrar** (70 s):
   - En el préstamo nuevo, «Adelantar 2 cuotas» por Yape con N.° de operación. Sale el comprobante.
   - Cambiar a *Asesor — Chimbote*, buscar «Rodríguez» (préstamo de Trujillo) y cobrar S/ 200 en efectivo. Primero se paga la mora del 1 % diario y luego la cuota más antigua.
   - El comprobante indica que la mora queda detenida hasta fin de mes.
5. **Tiempo** (50 s): con el selector de fecha, poner el 31/12: la mora sigue en 0. Con **+1 d** la mora se reanuda sobre el saldo. Buscar «Wilmer» y poner el 18/12: con un año moroso sin abonos pasa solo a extrajudicial. Volver con **Hoy real**.
6. **Gerente** (40 s): mostrar que el asesor no tiene acceso. Entrar como *Gerente* y ver el panel por agencia: activos, morosos, extrajudiciales con nombres para la firma de abogados e ingresos del mes por agencia (cuenta donde se pagó).
7. **Cierre** (20 s): «Next.js con TypeScript y Supabase Postgres, desplegado en Vercel con cada push. Los estados no se guardan: se calculan con la fecha, así nunca quedan desactualizados.»

Antes de exponer: **Padrón RENIEC → escribir REINICIAR → Reiniciar datos**, y elegir *Hoy real*.
