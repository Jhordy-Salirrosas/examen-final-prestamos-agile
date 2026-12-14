"use client";

import { initMercadoPago, Wallet } from "@mercadopago/sdk-react";
import { useState, type FormEvent } from "react";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_MP_PUBLIC_KEY;
// La Public Key es pública por diseño (solo identifica la cuenta en el navegador); el Access Token queda en el servidor.
if (typeof window !== "undefined" && PUBLIC_KEY) initMercadoPago(PUBLIC_KEY, { locale: "es-PE" });

export default function PagoMercadoPago() {
  const [monto, setMonto] = useState("1.00");
  const [preferencia, setPreferencia] = useState<{ id: string; initPoint?: string; sandbox?: boolean } | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  async function crear(e: FormEvent) {
    e.preventDefault();
    setError("");
    setPreferencia(null);
    setCargando(true);
    try {
      const r = await fetch("/api/mercadopago/preferencia", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monto }),
      });
      const datos = await r.json();
      if (!r.ok) throw new Error(datos.error ?? `Error ${r.status}`);
      setPreferencia(datos);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo conectar con el servidor.");
    } finally {
      setCargando(false);
    }
  }

  if (!PUBLIC_KEY) return <div className="alerta error">Falta NEXT_PUBLIC_MP_PUBLIC_KEY en la configuración.</div>;

  return (
    <div className="panel" style={{ maxWidth: 460 }}>
      <form onSubmit={crear}>
        <label htmlFor="mp-monto">Monto (S/)</label>
        <input id="mp-monto" type="number" min="0.01" max="10000" step="0.01" required value={monto}
          onChange={(e) => { setMonto(e.target.value); setPreferencia(null); }} />
        <button type="submit" disabled={cargando}>{cargando ? "Creando…" : "Generar pago con Mercado Pago"}</button>
      </form>
      {error && <div className="alerta error" role="alert">{error}</div>}
      {preferencia && (
        <div data-testid="mp-preferencia" style={{ marginTop: 12 }}>
          <p className="mini">Preferencia creada: <code>{preferencia.id}</code></p>
          {preferencia.sandbox ? (
            <>
              <p className="mini" data-testid="mp-sandbox"><b>Modo prueba (Sandbox):</b> no se cobra dinero real.</p>
              <a className="boton" href={preferencia.initPoint} data-testid="mp-init-point">Pagar con Mercado Pago (prueba)</a>
            </>
          ) : (
            <Wallet initialization={{ preferenceId: preferencia.id, redirectMode: "self" }} />
          )}
        </div>
      )}
    </div>
  );
}
