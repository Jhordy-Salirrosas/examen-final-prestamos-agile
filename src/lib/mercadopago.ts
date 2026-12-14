// Solo servidor: usa MP_ACCESS_TOKEN, que nunca se envía al navegador.
import { MercadoPagoConfig, Payment, Preference } from "mercadopago";
import type { Fecha } from "./fechas";
import { ErrorNegocio, registrarPago, type Q } from "./repositorio";

/**
 * ¿Credenciales de prueba (Sandbox)? En orden:
 * 1. MP_SANDBOX explícito ("true"/"1" o "false"/"0") manda.
 * 2. Access Token "TEST-" (credenciales de prueba antiguas).
 * 3. Si no, se pregunta a Mercado Pago por la cuenta dueña del token: los usuarios de prueba
 *    (cuyas credenciales empiezan con "APP_USR-") traen la etiqueta "test_user". Se cachea por proceso.
 */
type Deteccion = { sandbox: boolean; motivo: string };
let cacheSandbox: { token: string; valor: Promise<Deteccion> } | null = null;
const tokenMP = () => (process.env.MP_ACCESS_TOKEN ?? "").trim();
export function modoSandboxExplicito(valor = process.env.MP_SANDBOX): boolean | null {
  const v = (valor ?? "").trim().toLowerCase();
  if (["true", "1", "si", "sí", "yes"].includes(v)) return true;
  if (["false", "0", "no"].includes(v)) return false;
  return null;
}
export async function detectarSandbox(): Promise<Deteccion> {
  const explicito = modoSandboxExplicito();
  if (explicito !== null) return { sandbox: explicito, motivo: `MP_SANDBOX=${explicito}` };
  const token = tokenMP();
  if (token.startsWith("TEST-")) return { sandbox: true, motivo: "token TEST-" };
  if (!token) return { sandbox: false, motivo: "sin token" };
  if (cacheSandbox?.token !== token) {
    const valor = fetch("https://api.mercadopago.com/users/me", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    }).then(async (r) => {
      if (!r.ok) throw new Error(`users/me HTTP ${r.status}`);
      const u = (await r.json()) as { tags?: unknown };
      const test = Array.isArray(u.tags) && u.tags.includes("test_user");
      return { sandbox: test, motivo: test ? "cuenta de prueba (test_user)" : "cuenta real" };
    });
    // Si la consulta falla no se cachea: se reintenta en la siguiente preferencia.
    valor.catch(() => { if (cacheSandbox?.valor === valor) cacheSandbox = null; });
    cacheSandbox = { token, valor };
  }
  return cacheSandbox.valor.catch((e) => {
    const motivo = `no se pudo consultar la cuenta (${(e as Error)?.message ?? e})`;
    console.error("Mercado Pago: detección de Sandbox", motivo);
    return { sandbox: false, motivo };
  });
}
export const esSandbox = async () => (await detectarSandbox()).sandbox;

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
  const p = await new Preference(cliente()).create({
    body: {
      items: [{ id: d.referencia ? `prestamo-${d.referencia.prestamoId}` : "pago", title: d.titulo.slice(0, 120), quantity: 1, unit_price: d.monto / 100, currency_id: "PEN" }],
      external_reference: d.referencia ? aReferencia(d.referencia) : `LIBRE-${Date.now()}`,
      metadata,
      back_urls: { success: `${d.volver}${sep}estado=aprobado`, pending: `${d.volver}${sep}estado=pendiente`, failure: `${d.volver}${sep}estado=rechazado` },
      // Vuelve solo a la app al aprobarse. Mercado Pago lo rechaza con back_urls http (localhost): ahí se vuelve con «Volver al sitio».
      ...(d.volver.startsWith("https://") ? { auto_return: "approved" } : {}),
    },
  });
  const { sandbox, motivo } = await detectarSandbox();
  return { id: p.id!, initPoint: (sandbox ? p.sandbox_init_point : p.init_point) ?? p.init_point, sandbox, modo: motivo };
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
