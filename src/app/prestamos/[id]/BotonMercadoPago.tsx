"use client";

import { initMercadoPago, Wallet } from "@mercadopago/sdk-react";
import { useEffect, useState } from "react";
import { aCentimos, MP_MONTO_MINIMO, soles } from "@/lib/negocio";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY;
if (typeof window !== "undefined" && PUBLIC_KEY) initMercadoPago(PUBLIC_KEY, { locale: "es-PE" });

/** Crea la preferencia del préstamo en el servidor y muestra el botón oficial (Wallet) que lleva al checkout seguro. */
export default function BotonMercadoPago({ prestamoId, monto, habilitado }: { prestamoId: number; monto: string; habilitado: boolean }) {
  const [preferencia, setPreferencia] = useState<{ id: string; monto: string; initPoint?: string; sandbox?: boolean } | null>(null);
  const [error, setError] = useState("");
  const [creando, setCreando] = useState(false);

  // Si cambia el monto, la preferencia creada ya no vale: se pide otra.
  useEffect(() => { if (preferencia && preferencia.monto !== monto) setPreferencia(null); }, [monto, preferencia]);

  const bajoMinimo = monto.trim() !== "" && aCentimos(monto) < MP_MONTO_MINIMO;

  if (!PUBLIC_KEY) return <div className="alerta error">Mercado Pago no está configurado (falta NEXT_PUBLIC_MP_PUBLIC_KEY).</div>;

  async function crear() {
    setError("");
    setCreando(true);
    try {
      const r = await fetch("/api/mercadopago/preferencia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monto, prestamoId }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error ?? `Error ${r.status}`);
      setPreferencia({ id: d.id, monto, initPoint: d.initPoint, sandbox: d.sandbox });
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "No se pudo conectar con el servidor. Revise la conexión y vuelva a intentar.");
    } finally {
      setCreando(false);
    }
  }

  return (
    <div data-testid="pago-mercadopago">
      {error && <div className="alerta error" role="alert">{error}</div>}
      {preferencia ? (
        <>
          <p className="mini" style={{ margin: "6px 0" }}>
            Pago de S/ {Number(preferencia.monto).toFixed(2)} listo. Pulse el botón para que el cliente pague en Mercado Pago; al volver aprobado se
            registra solo y se abre el comprobante.
          </p>
          {preferencia.sandbox ? (
            // El botón Wallet abre el checkout de producción: en Sandbox se va directo al sandbox_init_point.
            <>
              <p className="mini" data-testid="mp-sandbox" style={{ margin: "4px 0" }}>
                <b>Modo prueba (Sandbox):</b> no se cobra dinero real; pague con una tarjeta de prueba y un usuario comprador de prueba.
              </p>
              <a className="boton" href={preferencia.initPoint} data-testid="mp-init-point">Pagar con Mercado Pago (prueba)</a>
            </>
          ) : (
            <>
              <p className="mini" data-testid="mp-misma-cuenta" style={{ margin: "4px 0" }}>
                El cliente debe pagar con <b>su</b> cuenta o como invitado: Mercado Pago deshabilita «Pagar» si se ingresa con la misma cuenta que cobra.
              </p>
              <Wallet initialization={{ preferenceId: preferencia.id, redirectMode: "self" }} />
            </>
          )}
          {!preferencia.sandbox && preferencia.initPoint && (
            <p className="mini" style={{ textAlign: "center", margin: "4px 0" }}>
              ¿No aparece el botón? <a href={preferencia.initPoint} data-testid="mp-init-point">Abrir el checkout de Mercado Pago</a>
            </p>
          )}
        </>
      ) : (
        <>
        {bajoMinimo && (
          <div className="alerta warn" role="alert" data-testid="mp-minimo">
            Mercado Pago acepta cobros desde {soles(MP_MONTO_MINIMO)}. Para montos menores cobre en efectivo.
          </div>
        )}
        <button type="button" onClick={crear} disabled={!habilitado || creando || bajoMinimo}>
          {creando ? "Preparando pago…" : "Pagar con Mercado Pago"}
        </button>
        </>
      )}
    </div>
  );
}
