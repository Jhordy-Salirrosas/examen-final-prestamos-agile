import { leerSesion } from "@/lib/sesion";
import { detectarSandbox } from "@/lib/mercadopago";

/**
 * GET /api/mercadopago/diagnostico  (requiere sesión)
 * Estado de la cuenta cobradora y últimos intentos de pago, SIN secretos ni datos personales:
 * no devuelve tokens, e-mails, nombres, documentos ni dígitos de tarjeta; solo estados, motivos y comparaciones booleanas.
 */
export async function GET() {
  if (!(await leerSesion())) return Response.json({ error: "Inicie sesión." }, { status: 401 });
  const token = (process.env.MP_ACCESS_TOKEN ?? "").trim();
  if (!token) return Response.json({ error: "Falta MP_ACCESS_TOKEN." }, { status: 500 });
  const H = { Authorization: `Bearer ${token}` };
  const get = async (u: string) => {
    const r = await fetch(`https://api.mercadopago.com${u}`, { headers: H, cache: "no-store", signal: AbortSignal.timeout(10000) });
    return { status: r.status, json: (await r.json().catch(() => ({}))) as Record<string, any> };
  };

  const me = await get("/users/me");
  const u = me.json;
  const emailVendedor = String(u.email ?? "").toLowerCase();
  const cuenta = {
    http: me.status,
    prueba: Array.isArray(u.tags) && u.tags.includes("test_user"),
    tags: u.tags,
    site_id: u.site_id,
    user_type: u.user_type,
    tipo_cuenta: u.status?.mercadopago_account_type,
    email_confirmado: u.status?.confirmed_email,
    puede_vender: u.status?.sell?.allow,
    codigos_venta: u.status?.sell?.codes,
    venta_requiere_pago_inmediato: u.status?.sell?.immediate_payment,
    puede_cobrar: u.status?.billing?.allow,
    codigos_cobro: u.status?.billing?.codes,
    estado_sitio: u.status?.site_status,
    accion_requerida: u.status?.required_action,
    terminos_mp_aceptados: u.status?.mercadopago_tc_accepted,
    identidad: u.identification?.type ? { tipo: u.identification.type, cargada: Boolean(u.identification.number) } : null,
  };

  const pagos = await get("/v1/payments/search?sort=date_created&criteria=desc&limit=30");
  const intentos = ((pagos.json.results ?? []) as any[]).map((p) => ({
    fecha: p.date_created,
    estado: p.status,
    detalle: p.status_detail,
    medio: p.payment_method_id,
    tipo: p.payment_type_id,
    monto: p.transaction_amount,
    moneda: p.currency_id,
    referencia: String(p.external_reference ?? "").startsWith("PCN-") ? p.external_reference : p.external_reference ? "(otra)" : null,
    live_mode: p.live_mode,
    pagador_es_el_vendedor: p.payer?.id != null && String(p.payer.id) === String(u.id),
    email_pagador_igual_al_vendedor: Boolean(emailVendedor) && String(p.payer?.email ?? "").toLowerCase() === emailVendedor,
    riesgo: p.risk_execution_id ? "evaluado" : undefined,
  }));

  return Response.json({
    modo: await detectarSandbox().then(({ sandbox, motivo }) => ({ sandbox, motivo })),
    cuenta,
    pagos: { http: pagos.status, total: pagos.json.paging?.total, intentos },
  });
}
