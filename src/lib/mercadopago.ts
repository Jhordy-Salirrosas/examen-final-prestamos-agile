// Solo servidor: usa MP_ACCESS_TOKEN, que nunca se envía al navegador.
import { MercadoPagoConfig, Payment, Preference } from "mercadopago";
import type { Fecha } from "./fechas";
import { ErrorNegocio, registrarPago, type Q } from "./repositorio";

/**
 * Modo de cobro según la CUENTA dueña del Access Token (nunca se fuerza Sandbox con una cuenta real):
 * - Token "TEST-" o cuenta de prueba (etiqueta "test_user", credenciales "APP_USR-" de un usuario de prueba) → Sandbox.
 * - Cuenta real → producción (init_point), aunque MP_SANDBOX diga otra cosa.
 * MP_SANDBOX solo se usa si no se pudo consultar la cuenta. Se cachea por proceso y token.
 */
export type Cuenta = { id: number; prueba: boolean; alertas: string[] };

/** Pendientes de la cuenta cobradora que hacen que Mercado Pago rechace cobros (sin datos personales). */
export function alertasDeCuenta(u: { status?: { billing?: { allow?: boolean; codes?: string[] }; sell?: { allow?: boolean; codes?: string[] }; confirmed_email?: boolean; required_action?: string } }): string[] {
  const a: string[] = [];
  const st = u.status ?? {};
  const pendientes = [...(st.billing?.codes ?? []), ...(st.sell?.codes ?? [])];
  if (st.billing?.allow === false || st.sell?.allow === false)
    a.push(`La cuenta que cobra no está habilitada para recibir pagos${pendientes.length ? ` (pendiente: ${pendientes.map((c) => c === "address_pending" ? "domicilio" : c).join(", ")})` : ""}. Complétalo en Mercado Pago › Tu perfil.`);
  if (st.confirmed_email === false) a.push("La cuenta que cobra no confirmó su e-mail en Mercado Pago.");
  if (st.required_action) a.push(`Mercado Pago pide una acción en la cuenta que cobra: ${st.required_action}.`);
  return a;
}
type Deteccion = { sandbox: boolean; motivo: string; cuentaId?: number; alertas?: string[] };
let cacheCuenta: { token: string; valor: Promise<Cuenta> } | null = null;
const tokenMP = () => (process.env.MP_ACCESS_TOKEN ?? "").trim();
const publicKeyMP = () => (process.env.NEXT_PUBLIC_MP_PUBLIC_KEY ?? "").trim();
export function modoSandboxExplicito(valor = process.env.MP_SANDBOX): boolean | null {
  const v = (valor ?? "").trim().toLowerCase();
  if (["true", "1", "si", "sí", "yes"].includes(v)) return true;
  if (["false", "0", "no"].includes(v)) return false;
  return null;
}

/** Cuenta dueña del Access Token (id y si es usuario de prueba). */
export function cuentaMP(): Promise<Cuenta> {
  const token = tokenMP();
  if (!token) return Promise.reject(new Error("falta MP_ACCESS_TOKEN"));
  if (cacheCuenta?.token !== token) {
    const valor = fetch("https://api.mercadopago.com/users/me", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    }).then(async (r) => {
      if (!r.ok) throw new Error(`users/me HTTP ${r.status}`);
      const u = (await r.json()) as { id?: number; tags?: unknown } & Parameters<typeof alertasDeCuenta>[0];
      return { id: Number(u.id), prueba: Array.isArray(u.tags) && u.tags.includes("test_user"), alertas: alertasDeCuenta(u) };
    });
    // Si la consulta falla no se cachea: se reintenta en la siguiente preferencia.
    valor.catch(() => { if (cacheCuenta?.valor === valor) cacheCuenta = null; });
    cacheCuenta = { token, valor };
  }
  return cacheCuenta.valor;
}

/** Decide el modo con la cuenta y la variable explícita (separado para poder probarlo). */
export function decidirModo(token: string, cuenta: Cuenta | null, explicito: boolean | null): Deteccion {
  if (token.startsWith("TEST-")) return { sandbox: true, motivo: "token TEST- (credenciales de prueba)" };
  if (cuenta?.prueba) return { sandbox: true, motivo: "cuenta de prueba (test_user)", cuentaId: cuenta.id };
  if (cuenta) return { sandbox: false, motivo: explicito ? "cuenta real (se ignora MP_SANDBOX=true)" : "cuenta real", cuentaId: cuenta.id, alertas: cuenta.alertas };
  if (explicito !== null) return { sandbox: explicito, motivo: `sin consulta de cuenta: MP_SANDBOX=${explicito}` };
  return { sandbox: false, motivo: "sin consulta de cuenta: producción" };
}

export async function detectarSandbox(): Promise<Deteccion> {
  const token = tokenMP();
  if (!token) return { sandbox: false, motivo: "sin token" };
  let cuenta: Cuenta | null = null;
  if (!token.startsWith("TEST-")) {
    try { cuenta = await cuentaMP(); } catch (e) { console.error("Mercado Pago: no se pudo consultar la cuenta", (e as Error)?.message); }
  }
  return decidirModo(token, cuenta, modoSandboxExplicito());
}
export const esSandbox = async () => (await detectarSandbox()).sandbox;

/**
 * ¿La Public Key es de la misma cuenta/app que el Access Token? Se consulta la preferencia recién creada
 * (con el token) usando la Public Key, como hace el botón oficial: si son de cuentas distintas Mercado Pago no la encuentra.
 * Devuelve true/false, o null si no se pudo consultar (red). Se cachea el resultado positivo.
 */
let pkVerificada = "";
export async function publicKeyCoincide(preferenciaId: string): Promise<boolean | null> {
  const pk = publicKeyMP();
  if (!pk) return false;
  const clave = `${pk}|${tokenMP()}`;
  if (pkVerificada === clave) return true;
  try {
    const r = await fetch(`https://api.mercadopago.com/bricks/preferences/${encodeURIComponent(preferenciaId)}?public_key=${encodeURIComponent(pk)}`, {
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (r.ok) { pkVerificada = clave; return true; }
    if (r.status >= 400 && r.status < 500) return false;
    return null;
  } catch {
    return null;
  }
}

function cliente() {
  const accessToken = tokenMP();
  if (!accessToken) throw new ErrorNegocio(["Mercado Pago no está configurado (falta MP_ACCESS_TOKEN)."]);
  return new MercadoPagoConfig({ accessToken, options: { timeout: 10000 } });
}

/** Referencia que viaja en la preferencia y vuelve en el pago: préstamo, agencia que cobra, asesor y monto en céntimos. */
export interface ReferenciaPago { prestamoId: number; agenciaId: number; usuarioId: number; monto: number }
export const aReferencia = (r: ReferenciaPago) => `PCN-P${r.prestamoId}-A${r.agenciaId}-U${r.usuarioId}-M${r.monto}`;
export function deReferencia(texto: unknown): ReferenciaPago | null {
  const m = /^PCN-P(\d+)-A(\d+)-U(\d+)-M(\d+)$/.exec(String(texto ?? ""));
  return m ? { prestamoId: +m[1], agenciaId: +m[2], usuarioId: +m[3], monto: +m[4] } : null;
}

export async function crearPreferencia(d: {
  monto: number; // céntimos
  titulo: string;
  volver: string; // URL a la que vuelve el checkout (se le agregan los parámetros de Mercado Pago)
  referencia?: ReferenciaPago;
}) {
  const metadata = d.referencia
    ? { prestamo_id: d.referencia.prestamoId, agencia_id: d.referencia.agenciaId, usuario_id: d.referencia.usuarioId, monto: d.referencia.monto / 100 }
    : undefined;
  const sep = d.volver.includes("?") ? "&" : "?";
  const https = d.volver.startsWith("https://");
  const p = await new Preference(cliente()).create({
    body: {
      items: [{ id: d.referencia ? `prestamo-${d.referencia.prestamoId}` : "pago", title: d.titulo.slice(0, 120), quantity: 1, unit_price: d.monto / 100, currency_id: "PEN" }],
      external_reference: d.referencia ? aReferencia(d.referencia) : `LIBRE-${Date.now()}`,
      metadata,
      back_urls: { success: `${d.volver}${sep}estado=aprobado`, pending: `${d.volver}${sep}estado=pendiente`, failure: `${d.volver}${sep}estado=rechazado` },
      // Vuelve solo a la app al aprobarse. Mercado Pago lo rechaza con back_urls http (localhost): ahí se vuelve con «Volver al sitio».
      ...(https ? { auto_return: "approved" } : {}),
      // Webhook: registra el pago aprobado aunque el cliente no vuelva a la app (Mercado Pago exige https).
      ...(https ? { notification_url: `${new URL(d.volver).origin}/api/mercadopago/webhook?source_news=webhooks` } : {}),
    },
  });
  const [{ sandbox, motivo, alertas }, pkOk] = await Promise.all([detectarSandbox(), publicKeyCoincide(p.id!)]);
  if (pkOk === false)
    throw new ErrorNegocio(["Configuración de Mercado Pago inválida: la Public Key (NEXT_PUBLIC_MP_PUBLIC_KEY) no es de la misma cuenta/aplicación que el Access Token (MP_ACCESS_TOKEN). Copie ambas de la misma aplicación y haga Redeploy."]);
  // Siempre init_point: con credenciales de prueba de la aplicación Mercado Pago procesa ahí el pago de prueba;
  // sandbox_init_point falla con "service_error" en Checkout Pro actual. «sandbox» solo cambia los avisos.
  const initPoint = p.init_point ?? p.sandbox_init_point;
  return { id: p.id!, initPoint, sandbox, modo: motivo, publicKeyCoincide: pkOk, alertasCuenta: alertas ?? [] };
}

/**
 * Verifica el pago en Mercado Pago (no se confía en los parámetros de la URL de retorno) y lo registra una sola vez.
 * Devuelve el id del pago en la base (nuevo o el ya registrado con ese payment_id).
 */
export async function registrarPagoMercadoPago(
  sql: Q,
  paymentId: string,
  esperado: { prestamoId: number; agenciaId: number; usuarioId: number; cajaId: number },
  hoy: Fecha,
): Promise<number> {
  if (!/^\d{1,20}$/.test(paymentId)) throw new ErrorNegocio(["Identificador de pago de Mercado Pago no válido."]);
  const yaRegistrado = async () =>
    (await sql`select id from pagos where medio = 'mercadopago' and nro_operacion = ${paymentId}`)[0]?.id as number | undefined;
  const previo = await yaRegistrado();
  if (previo) return Number(previo);

  let pago: Awaited<ReturnType<Payment["get"]>>;
  try {
    pago = await new Payment(cliente()).get({ id: paymentId });
  } catch (e) {
    const m = (e as { message?: string })?.message ?? "";
    throw new ErrorNegocio([/not found/i.test(m)
      ? `Mercado Pago no encontró el pago ${paymentId}: no se registró ningún cobro.`
      : `No se pudo consultar el pago en Mercado Pago (${m || "sin respuesta"}). Reintente en unos segundos.`]);
  }
  if (pago.status !== "approved") throw new ErrorNegocio([`Mercado Pago informa el pago como "${pago.status}": no se registró.`]);
  const ref = deReferencia(pago.external_reference);
  if (!ref || ref.prestamoId !== esperado.prestamoId)
    throw new ErrorNegocio(["El pago de Mercado Pago no corresponde a este préstamo: no se registró."]);
  if (ref.agenciaId !== esperado.agenciaId)
    throw new ErrorNegocio(["El pago se inició en otra agencia: regístrelo desde la sesión de esa agencia."]);
  const cobrado = Math.round(Number(pago.transaction_amount) * 100);
  if (pago.currency_id !== "PEN" || cobrado !== ref.monto)
    throw new ErrorNegocio(["El monto o la moneda del pago no coinciden con la preferencia: no se registró."]);

  try {
    return await registrarPago(sql, {
      prestamoId: esperado.prestamoId,
      monto: cobrado,
      medio: "mercadopago",
      nroOperacion: paymentId,
      usuarioId: esperado.usuarioId,
      agenciaId: esperado.agenciaId,
      cajaId: esperado.cajaId,
    }, hoy);
  } catch (e) {
    // Dos retornos simultáneos con el mismo payment_id: el índice único deja pasar solo uno.
    const otro = await yaRegistrado();
    if (otro) return Number(otro);
    throw e;
  }
}

/**
 * Webhook: Mercado Pago avisa un pago. Se consulta el pago con la API (no se confía en el aviso) y, si está aprobado
 * y es de un préstamo, se registra en la caja abierta de la agencia que lo inició, con el asesor de la referencia.
 * Devuelve qué pasó; el retorno (back_url) y el webhook comparten la deduplicación por payment_id.
 */
export async function procesarAvisoPago(sql: Q, paymentId: string): Promise<{ estado: string; pagoId?: number }> {
  if (!/^\d{1,20}$/.test(paymentId)) return { estado: "id no válido" };
  const previo = (await sql`select id from pagos where medio = 'mercadopago' and nro_operacion = ${paymentId}`)[0]?.id;
  if (previo) return { estado: "ya registrado", pagoId: Number(previo) };
  let pago: Awaited<ReturnType<Payment["get"]>>;
  try {
    pago = await new Payment(cliente()).get({ id: paymentId });
  } catch (e) {
    const m = (e as { message?: string })?.message ?? "";
    if (/not found/i.test(m)) return { estado: "pago no encontrado" };
    throw e; // error transitorio: Mercado Pago reintenta el aviso
  }
  if (pago.status !== "approved") return { estado: `pago ${pago.status}` };
  const ref = deReferencia(pago.external_reference);
  if (!ref) return { estado: "sin préstamo (pago libre)" };
  const [caja] = await sql`select id, fecha from cajas where agencia_id = ${ref.agenciaId} and estado = 'abierta' order by fecha desc limit 1`;
  if (!caja) return { estado: "caja cerrada: se registrará al volver a la app o al reintentar" };
  const pagoId = await registrarPagoMercadoPago(
    sql,
    paymentId,
    { prestamoId: ref.prestamoId, agenciaId: ref.agenciaId, usuarioId: ref.usuarioId, cajaId: Number(caja.id) },
    String(caja.fecha),
  );
  return { estado: "registrado", pagoId };
}

/**
 * Firma del webhook (x-signature: "ts=…,v1=…"), solo si se configuró MP_WEBHOOK_SECRET.
 * Sin secreto no se rechaza: el pago igual se verifica contra la API antes de registrarse.
 */
export async function firmaWebhookValida(headers: Headers, dataId: string): Promise<boolean> {
  const secreto = (process.env.MP_WEBHOOK_SECRET ?? "").trim();
  if (!secreto) return true;
  const partes = Object.fromEntries((headers.get("x-signature") ?? "").split(",").map((p) => p.trim().split("=") as [string, string]));
  if (!partes.ts || !partes.v1) return false;
  const manifiesto = `id:${dataId.toLowerCase()};request-id:${headers.get("x-request-id") ?? ""};ts:${partes.ts};`;
  const { createHmac, timingSafeEqual } = await import("node:crypto");
  const esperado = createHmac("sha256", secreto).update(manifiesto).digest("hex");
  return esperado.length === partes.v1.length && timingSafeEqual(Buffer.from(esperado), Buffer.from(partes.v1));
}
