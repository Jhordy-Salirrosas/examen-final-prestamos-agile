"use client";

import { useEffect, useState } from "react";
import { aCentimos, MP_MONTO_MINIMO, soles } from "@/lib/negocio";

/** Crea la preferencia del préstamo en el servidor y abre el checkout de Mercado Pago (init_point; sandbox_init_point con cuenta de prueba). */
export default function BotonMercadoPago({ prestamoId, monto, habilitado }: { prestamoId: number; monto: string; habilitado: boolean }) {
  const [preferencia, setPreferencia] = useState<{ id: string; monto: string; initPoint?: string; sandbox?: boolean; alertas?: string[] } | null>(null);
  const [error, setError] = useState("");
  const [creando, setCreando] = useState(false);

  // Si cambia el monto, la preferencia creada ya no vale: se pide otra.
  useEffect(() => { if (preferencia && preferencia.monto !== monto) setPreferencia(null); }, [monto, preferencia]);

  const bajoMinimo = monto.trim() !== "" && aCentimos(monto) < MP_MONTO_MINIMO;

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
      setPreferencia({ id: d.id, monto, initPoint: d.initPoint, sandbox: d.sandbox, alertas: d.alertasCuenta });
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
          {!!preferencia.alertas?.length && (
            <div className="alerta error" role="alert" data-testid="mp-cuenta-pendiente" style={{ margin: "4px 0" }}>
              <b>Mercado Pago rechazará el cobro hasta resolver esto en la cuenta que cobra:</b>
              <ul style={{ margin: "4px 0 0 18px" }}>{preferencia.alertas.map((a) => <li key={a}>{a}</li>)}</ul>
            </div>
          )}
          {preferencia.sandbox ? (
            <p className="mini" data-testid="mp-sandbox" style={{ margin: "4px 0" }}>
              <b>Modo prueba (Sandbox):</b> no se cobra dinero real; pague con un usuario comprador de prueba y una tarjeta de prueba.
            </p>
          ) : (
            <div className="alerta warn" data-testid="mp-misma-cuenta" style={{ margin: "4px 0" }}>
              Pague <b>como invitado</b> (sin iniciar sesión en Mercado Pago) <b>o con otra cuenta</b> de Mercado Pago.
              <b> Nunca con la cuenta ni el e-mail de la cuenta que cobra</b>: Mercado Pago no permite pagarse a sí mismo («Usa un e-mail diferente»).
            </div>
          )}
          <a className="boton" href={preferencia.initPoint} data-testid="mp-init-point" data-modo={preferencia.sandbox ? "sandbox" : "produccion"}>
            {preferencia.sandbox ? "Pagar con Mercado Pago (prueba)" : "Pagar con Mercado Pago"}
          </a>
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
