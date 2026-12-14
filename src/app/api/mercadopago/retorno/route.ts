import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { registrarPagoMercadoPago } from "@/lib/mercadopago";
import { mensajeError } from "@/lib/repositorio";
import { leerSesion } from "@/lib/sesion";

/**
 * Vuelta del checkout de Mercado Pago (back_urls). Mercado Pago agrega payment_id, status, external_reference…
 * - aprobado: se verifica el pago con la API (no se confía en la URL), se registra una sola vez por payment_id y se abre el comprobante.
 * - pendiente / rechazado: se vuelve al préstamo mostrando el estado, sin registrar nada.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const p = url.searchParams;
  const prestamoId = Number(p.get("prestamo"));
  const destino = (q: Record<string, string>) =>
    Response.redirect(new URL(`/prestamos/${prestamoId}?${new URLSearchParams(q)}`, url.origin), 303);
  if (!Number.isInteger(prestamoId) || prestamoId <= 0) return Response.redirect(new URL("/", url.origin), 303);

  const estadoMp = p.get("collection_status") ?? p.get("status") ?? "";
  const paymentId = p.get("payment_id") ?? p.get("collection_id") ?? "";
  if (estadoMp !== "approved") {
    const mp = estadoMp === "pending" || estadoMp === "in_process" || p.get("estado") === "pendiente" ? "pendiente" : "rechazado";
    return destino({ mp });
  }

  // Si el webhook ya lo registró, se muestra el comprobante sin volver a validar caja ni sesión de cobro.
  if (/^\d{1,20}$/.test(paymentId)) {
    const [ya] = await db()`select id from pagos where medio = 'mercadopago' and nro_operacion = ${paymentId} and prestamo_id = ${prestamoId}`;
    if (ya) return Response.redirect(new URL(`/comprobantes/${ya.id}?nuevo=1&mp=aprobado`, url.origin), 303);
  }

  const s = await leerSesion();
  if (!s) return Response.redirect(new URL("/login", url.origin), 303);
  if (!s.usuario.agencia_id || !s.caja || !s.cajaAbierta)
    return destino({ mp: "error", msg: "Pago aprobado en Mercado Pago, pero su caja está cerrada: ábrela y pulse «Registrar pago aprobado».", reintentar: url.pathname + url.search });
  try {
    const id = await registrarPagoMercadoPago(
      db(),
      paymentId,
      { prestamoId, agenciaId: s.usuario.agencia_id, usuarioId: s.usuario.id, cajaId: s.caja.id },
      s.hoy,
    );
    revalidatePath("/");
    return Response.redirect(new URL(`/comprobantes/${id}?nuevo=1&mp=aprobado`, url.origin), 303);
  } catch (e) {
    return destino({ mp: "error", msg: mensajeError(e).join(" "), reintentar: url.pathname + url.search });
  }
}
