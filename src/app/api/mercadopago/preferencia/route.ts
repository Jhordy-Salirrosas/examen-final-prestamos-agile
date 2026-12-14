import { leerSesion } from "@/lib/sesion";
import { db } from "@/lib/db";
import { crearPreferencia } from "@/lib/mercadopago";
import { MP_MONTO_MINIMO, soles, validarPago } from "@/lib/negocio";
import { cargarPrestamos, codigoPrestamo, ErrorNegocio } from "@/lib/repositorio";

/**
 * POST /api/mercadopago/preferencia
 *   { "monto": "0.50" }                      → preferencia libre (página /mercadopago)
 *   { "monto": "172.50", "prestamoId": 12 }  → cobro de un préstamo: valida saldo, caja abierta y agencia en el servidor
 * Devuelve { id, initPoint }. Crear la preferencia no cobra nada; el Access Token nunca sale del servidor.
 */
export async function POST(request: Request) {
  const s = await leerSesion();
  if (!s) return Response.json({ error: "Inicie sesión para crear un pago." }, { status: 401 });

  let cuerpo: { monto?: unknown; prestamoId?: unknown };
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json({ error: "Cuerpo JSON no válido." }, { status: 400 });
  }
  const texto = String(cuerpo.monto ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(texto) || Number(texto) <= 0 || Number(texto) > 10000)
    return Response.json({ error: "Monto no válido: mayor a 0, hasta S/ 10 000 y con máximo 2 decimales." }, { status: 400 });
  const monto = Math.round(Number(texto) * 100);
  if (monto < MP_MONTO_MINIMO)
    return Response.json({ error: `Mercado Pago acepta cobros desde ${soles(MP_MONTO_MINIMO)}: para montos menores cobre en efectivo.` }, { status: 400 });
  const origen = new URL(request.url).origin;

  try {
    if (cuerpo.prestamoId === undefined) {
      return Response.json(await crearPreferencia({ monto, titulo: "Pago Préstamos Costa Norte", volver: `${origen}/mercadopago` }));
    }
    const prestamoId = Number(cuerpo.prestamoId);
    if (!Number.isInteger(prestamoId) || prestamoId <= 0) return Response.json({ error: "Préstamo no válido." }, { status: 400 });
    if (s.usuario.rol !== "asesor" || !s.usuario.agencia_id)
      return Response.json({ error: "Solo un asesor de agencia puede cobrar." }, { status: 403 });
    if (!s.cajaAbierta || !s.caja) return Response.json({ error: "La caja de su agencia está cerrada: ábrala para cobrar." }, { status: 409 });
    const [pr] = await cargarPrestamos(db(), s.hoy, { prestamoId });
    if (!pr) return Response.json({ error: "El préstamo no existe." }, { status: 404 });
    const errores = validarPago(pr.ev, monto, "mercadopago");
    if (errores.length) return Response.json({ error: errores.join(" ") }, { status: 400 });
    const codigo = codigoPrestamo(prestamoId);
    const pref = await crearPreferencia({
      monto,
      titulo: `Pago ${codigo} · ${soles(monto)}`,
      volver: `${origen}/api/mercadopago/retorno?prestamo=${prestamoId}`,
      referencia: { prestamoId, agenciaId: s.usuario.agencia_id, usuarioId: s.usuario.id, monto },
    });
    return Response.json(pref);
  } catch (e) {
    if (e instanceof ErrorNegocio) return Response.json({ error: e.errores.join(" ") }, { status: 400 });
    const detalle = (e as { message?: string })?.message ?? "error desconocido";
    console.error("Mercado Pago: no se pudo crear la preferencia", detalle);
    return Response.json({ error: `Mercado Pago rechazó la preferencia: ${detalle}` }, { status: 502 });
  }
}
