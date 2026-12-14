import { MercadoPagoConfig, Preference } from "mercadopago";
import { leerSesion } from "@/lib/sesion";

/**
 * POST /api/mercadopago/preferencia  { "monto": "0.50" }  →  { id, initPoint }
 * Crea una preferencia de Checkout Pro con el Access Token (solo en el servidor; nunca llega al navegador).
 * Crear la preferencia no cobra nada: el pago solo ocurre si el usuario lo completa en el checkout de Mercado Pago.
 */
export async function POST(request: Request) {
  const sesion = await leerSesion();
  if (!sesion) return Response.json({ error: "Inicie sesión para crear un pago." }, { status: 401 });

  const accessToken = process.env.MP_ACCESS_TOKEN;
  if (!accessToken) return Response.json({ error: "Mercado Pago no está configurado (falta MP_ACCESS_TOKEN)." }, { status: 500 });

  let cuerpo: { monto?: unknown; descripcion?: unknown };
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json({ error: "Cuerpo JSON no válido." }, { status: 400 });
  }
  const texto = String(cuerpo.monto ?? "").trim().replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(texto) || Number(texto) <= 0 || Number(texto) > 10000)
    return Response.json({ error: "Monto no válido: mayor a 0, hasta S/ 10 000 y con máximo 2 decimales." }, { status: 400 });
  const monto = Number(texto);
  const descripcion = String(cuerpo.descripcion ?? "Pago Préstamos Costa Norte").slice(0, 120);

  const origen = new URL(request.url).origin;
  const volver = `${origen}/mercadopago`;
  try {
    const preferencia = await new Preference(new MercadoPagoConfig({ accessToken, options: { timeout: 10000 } })).create({
      body: {
        items: [{ id: "pago-prestamo", title: descripcion, quantity: 1, unit_price: monto, currency_id: "PEN" }],
        external_reference: `U${sesion.usuario.id}-${Date.now()}`,
        back_urls: { success: `${volver}?estado=aprobado`, pending: `${volver}?estado=pendiente`, failure: `${volver}?estado=rechazado` },
        // auto_return solo se acepta con URL públicas (https), no con localhost.
        ...(origen.startsWith("https://") ? { auto_return: "approved" } : {}),
      },
    });
    return Response.json({ id: preferencia.id, initPoint: preferencia.init_point });
  } catch (e) {
    const detalle = (e as { message?: string; cause?: unknown })?.message ?? "error desconocido";
    console.error("Mercado Pago: no se pudo crear la preferencia", detalle);
    return Response.json({ error: `Mercado Pago rechazó la preferencia: ${detalle}` }, { status: 502 });
  }
}
