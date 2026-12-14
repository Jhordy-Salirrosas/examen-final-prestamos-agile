import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { firmaWebhookValida, procesarAvisoPago } from "@/lib/mercadopago";
import { ErrorNegocio } from "@/lib/repositorio";

/**
 * POST /api/mercadopago/webhook  (notification_url de la preferencia)
 * Mercado Pago avisa { type: "payment", data: { id } } (o ?type=payment&data.id=… / ?topic=payment&id=…).
 * Se responde 200 para todo lo que no hay que reintentar y 500 solo ante errores transitorios.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const cuerpo = (await request.json().catch(() => ({}))) as { type?: string; topic?: string; data?: { id?: unknown }; resource?: unknown };
  const tipo = cuerpo.type ?? cuerpo.topic ?? url.searchParams.get("type") ?? url.searchParams.get("topic") ?? "";
  const id = String(cuerpo.data?.id ?? url.searchParams.get("data.id") ?? url.searchParams.get("id") ?? "");
  if (tipo !== "payment" || !id) return Response.json({ ok: true, ignorado: tipo || "sin tipo" });
  if (!(await firmaWebhookValida(request.headers, id))) return Response.json({ error: "firma no válida" }, { status: 401 });
  try {
    const r = await procesarAvisoPago(db(), id);
    if (r.estado === "registrado") revalidatePath("/");
    console.info("Mercado Pago webhook", id, r.estado);
    return Response.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof ErrorNegocio) {
      console.warn("Mercado Pago webhook", id, e.errores.join(" "));
      return Response.json({ ok: false, estado: e.errores.join(" ") });
    }
    console.error("Mercado Pago webhook: error transitorio", id, (e as Error)?.message);
    return Response.json({ error: "reintentar" }, { status: 500 });
  }
}

/** Mercado Pago (IPN antiguo) puede avisar con GET: mismo tratamiento. */
export const GET = POST;
