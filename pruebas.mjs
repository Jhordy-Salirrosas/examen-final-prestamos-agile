// Pruebas de la lógica de mora, colores y filtros.
// Extrae las funciones puras desde index.html y las verifica. Uso: node pruebas.mjs
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const logica = html.split("// === LOGICA PURA INICIO ===")[1].split("// === LOGICA PURA FIN ===")[0];
const api = new Function(logica + `
  return { datosSemilla, esVisible, clasificarColor, estadoEfectivo, calcularMora, aplicarPago, generarCronograma, validarNuevoPrestamo, crearPrestamo, resumenGerente, SUCURSALES };`)();

let ok = 0, fallos = 0;
function eq(nombre, obtenido, esperado) {
  const pasa = JSON.stringify(obtenido) === JSON.stringify(esperado);
  console.log((pasa ? "✔ " : "✘ ") + nombre + (pasa ? "" : ` → obtenido ${JSON.stringify(obtenido)}, esperado ${JSON.stringify(esperado)}`));
  pasa ? ok++ : fallos++;
}
const HOY = "2026-12-09"; // miércoles, fecha simulada inicial
const datos = api.datosSemilla();
const porId = id => datos.find(p => p.id === id);
const ctxBase = { sucursalUsuario: "Trujillo", hoy: HOY, query: "", filtroEstado: "", filtroSucursal: "", incluirPagJud: false, todasSucursales: false };

// 1) Vista inicial: solo mi sucursal, vigentes del mes + morosos
const iniciales = datos.filter(p => api.esVisible(p, ctxBase)).map(p => p.id).sort();
eq("Vista inicial Trujillo", iniciales, ["P-1001","P-1002","P-1003","P-1004","P-1005"]);
eq("Pagado oculto al inicio", api.esVisible(porId("P-1007"), ctxBase), false);
eq("Judicial oculto al inicio", api.esVisible(porId("P-1008"), ctxBase), false);
eq("Otra sucursal oculta al inicio", api.esVisible(porId("P-2001"), ctxBase), false);
eq("Vigente de otro mes oculto al inicio", api.esVisible(porId("P-1006"), ctxBase), false);
// Búsqueda explícita revela pagados/judiciales/otras sucursales
eq("Buscar 'Quispe' lo encuentra", api.esVisible(porId("P-1001"), { ...ctxBase, query: "quispe" }), true);
eq("Buscar pagado por nombre lo revela", api.esVisible(porId("P-1007"), { ...ctxBase, query: "Carmen" }), true);
eq("Buscar otra sucursal por DNI la revela", api.esVisible(porId("P-2001"), { ...ctxBase, query: "48901234" }), true);
eq("Filtro estado=pagado", datos.filter(p => api.esVisible(p, { ...ctxBase, filtroEstado: "pagado" })).map(p=>p.id), ["P-1007"]);
eq("Todas las sucursales + incluir pag/jud revela 15 (el de otro mes sigue oculto)",
   datos.filter(p => api.esVisible(p, { ...ctxBase, todasSucursales: true, incluirPagJud: true })).length, 15); // P-1006 vence otro mes
eq("Cambiar mi sucursal cambia la vista inicial",
   datos.filter(p => api.esVisible(p, { ...ctxBase, sucursalUsuario: "Chimbote" })).map(p=>p.id).sort(), ["P-2001","P-2002"]);

// 2) Colores
eq("Moroso = rojo", api.clasificarColor(porId("P-1003"), HOY), "rojo");
eq("Vence esta semana = verde", api.clasificarColor(porId("P-1002"), HOY), "verde");
eq("Vence hoy = amarillo", api.clasificarColor(porId("P-1001"), HOY), "amarillo");
eq("Pagado = negro", api.clasificarColor(porId("P-1007"), HOY), "negro");

// 3) Mora 1% diario
const moroso = { ...porId("P-1003") }; // saldo 2000, venció 2026-12-02
let c = api.calcularMora(moroso, HOY); // 7 días
eq("Mora 7 días sobre S/2000 = S/140", [c.diasAtraso, c.diasCobrables, c.mora, c.total], [7, 7, 140, 2140]);
eq("Sin atraso no hay mora", api.calcularMora(porId("P-1005"), HOY).mora, 0);

// Amortización parcial detiene la mora el resto del mes…
const parcial = api.aplicarPago(
  { id:"X", cliente:"Prueba", dni:"1", sucursal:"Trujillo", monto:2000, saldo:1000, vencimiento:"2026-12-01", estado:"vigente", pagos:[] },
  450, "Yape", "2026-12-06"); // mora al 06: 5 días ×1%×1000=50; amortiza 400 → saldo 600
eq("Pago parcial: mora 50 + amortización 400", [parcial.registro.pagoMora, parcial.registro.amortizacion, parcial.prestamo.saldo], [50, 400, 600]);
c = api.calcularMora(parcial.prestamo, "2026-12-20");
eq("Mismo mes: mora detenida (solo 5 días cobrables)", [c.diasAtraso, c.diasExentos, c.diasCobrables, c.mora], [19, 14, 5, 30]);
// …y al mes siguiente se vuelve a aplicar sobre el saldo
c = api.calcularMora(parcial.prestamo, "2027-01-10");
eq("Mes siguiente: mora se reanuda sobre saldo 600", [c.diasCobrables, c.mora], [15, 90]);

// 4) Pago total deja el préstamo pagado (negro) y genera registro con medio
const total = api.aplicarPago(moroso, 2140, "Transferencia", HOY);
eq("Pago total → pagado, saldo 0", [total.prestamo.estado, total.prestamo.saldo], ["pagado", 0]);
eq("Pagado se pinta negro", api.clasificarColor(total.prestamo, HOY), "negro");
eq("Registro guarda el medio de pago", total.registro.medio, "Transferencia");

// 5) Reglas de las transcripciones del docente
eq("5 agencias de la costa norte", api.SUCURSALES, ["Trujillo","Chimbote","Chiclayo","Piura","Tumbes"]);
eq("Moroso +1 año sin abono = extrajudicial automático", api.estadoEfectivo(porId("P-1009"), HOY), "judicial");
const crono = api.generarCronograma(5000, 6, "2026-12-09");
eq("Cronograma 6 cuotas cada 30 días", [crono.length, crono[0].vencimiento, crono[5].vencimiento], [6, "2027-01-08", "2027-06-07"]);
eq("Cronograma suma capital 5000", Math.round(crono.reduce((a,c)=>a+c.capital,0)), 5000);
eq("Cuota 5000/6m al 30% TEA ≈ S/ 898.98", crono[0].total, 898.98);
const nuevoOk = { nombre:"José Pérez García", dni:"87654321", fecha:HOY, monto:5000, plazo:6, dniVerificado:true, sucursal:"Trujillo" };
eq("Nuevo préstamo válido se crea con cronograma", (()=>{const r=api.crearPrestamo(datos,nuevoOk,HOY);return [r.ok, r.prestamo.cronograma.length, r.prestamo.vencimiento];})(), [true,6,"2027-01-08"]);
eq("Tope: capital vigente 1500, pedir 9000 supera 10000",
   api.validarNuevoPrestamo(datos,{...nuevoOk,dni:"45612378",monto:9000},HOY).ok, false);
eq("Tope: pedir hasta completar el cupo sí se puede",
   api.validarNuevoPrestamo(datos,{...nuevoOk,dni:"45612378",monto:8500},HOY).ok, true);
eq("Moroso no recibe otro préstamo",
   api.validarNuevoPrestamo(datos,{...nuevoOk,dni:"42345678",monto:100},HOY).ok, false);
eq("Extrajudicial no recibe otro préstamo",
   api.validarNuevoPrestamo(datos,{...nuevoOk,dni:"77890123",monto:100},HOY).ok, false);
eq("Plazo fuera de 1-60 meses rechazado",
   api.validarNuevoPrestamo(datos,{...nuevoOk,plazo:61},HOY).ok, false);
eq("DNI no verificado rechazado",
   api.validarNuevoPrestamo(datos,{...nuevoOk,dniVerificado:false},HOY).ok, false);
// Pago en otra agencia + adelanto de cuotas en orden
const creado = api.crearPrestamo(datos, nuevoOk, HOY).prestamo;
const adelanto = api.aplicarPago(creado, creado.cronograma[0].total*2, "Yape", HOY, "Chimbote");
eq("Adelanto cubre cuotas 1 y 2 en orden", [adelanto.prestamo.cronograma[0].pagado>=adelanto.prestamo.cronograma[0].total,
   adelanto.prestamo.cronograma[1].pagado>=adelanto.prestamo.cronograma[1].total, adelanto.prestamo.vencimiento],
   [true, true, creado.cronograma[2].vencimiento]);
eq("Pago registrado en otra agencia", adelanto.registro.agenciaPago, "Chimbote");
const gerente = api.resumenGerente(datos, HOY);
eq("Gerente: Trujillo activos/morosos/extrajudiciales/ingresos",
   (()=>{const t=gerente.find(r=>r.sucursal==="Trujillo");return [t.activos,t.morosos,t.extrajudiciales,t.ingresos];})(),
   [6,2,2,4000]);

console.log(`\nResultado: ${ok} pruebas OK, ${fallos} fallos.`);
process.exit(fallos ? 1 : 0);
