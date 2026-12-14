"use client";

import { initMercadoPago, Wallet } from "@mercadopago/sdk-react";
import { useEffect, useState } from "react";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY;
if (typeof window !== "undefined" && PUBLIC_KEY) initMercadoPago(PUBLIC_KEY, { locale: "es-PE" });

/** Crea la preferencia del préstamo en el servidor y muestra el botón oficial (Wallet) que lleva al checkout seguro. */
export default function BotonMercadoPago({ prestamoId, monto, habilitado }: { prestamoId: number; monto: string; habilitado: boolean }) {
  const [preferencia, setPreferencia] = useState<{ id: string; monto: string } | null>(null);
  const [error, setError] = useState("");
  const [creando, setCreando] = useState(false);

  // Si cambia el monto, la preferencia creada ya no vale: se pide otra.
  useEffect(() => { if (preferencia && preferencia.monto !== monto) setPreferencia(null); }, [monto, preferencia]);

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
      setPreferencia({ id: d.id, monto });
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
          <Wallet initialization={{ preferenceId: preferencia.id, redirectMode: "self" }} />
        </>
      ) : (
        <button type="button" onClick={crear} disabled={!habilitado || creando}>
          {creando ? "Preparando pago…" : "Pagar con Mercado Pago"}
        </button>
      )}
    </div>
  );
}
