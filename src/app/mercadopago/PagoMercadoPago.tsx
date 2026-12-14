"use client";

import { useState, type FormEvent } from "react";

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
            <p className="mini" data-testid="mp-sandbox"><b>Modo prueba (Sandbox):</b> no se cobra dinero real.</p>
          ) : (
            <div className="alerta warn" data-testid="mp-misma-cuenta">
              Pague como invitado o con otra cuenta de Mercado Pago, nunca con la cuenta que cobra.
            </div>
          )}
          <a className="boton" href={preferencia.initPoint} data-testid="mp-init-point" data-modo={preferencia.sandbox ? "sandbox" : "produccion"}>
            {preferencia.sandbox ? "Pagar con Mercado Pago (prueba)" : "Pagar con Mercado Pago"}
          </a>
        </div>
      )}
    </div>
  );
}
