"use client";

import { useActionState, useMemo, useState } from "react";
import { pagar } from "../../acciones";
import { Errores } from "../../componentes/ui";
import { formatoFecha } from "@/lib/fechas";
import { aCentimos, decimalesDe, evaluarPrestamo, soles, validarPago, validarTextoMonto, type CuotaPlan, type MedioPago, type PagoHistorico } from "@/lib/negocio";

export default function FormPago(props: {
  prestamoId: number;
  plan: CuotaPlan[];
  pagos: PagoHistorico[];
  hoy: string;
  /** Agencia de la sesión del asesor (su caja abierta): es la única que puede cobrar. */
  agenciaCobra: { id: number; nombre: string } | null;
  agenciaPrestamo: string;
}) {
  const { prestamoId, plan, pagos, hoy, agenciaCobra, agenciaPrestamo } = props;
  const [estado, accion, enviando] = useActionState(pagar, { errores: [] });
  const [monto, setMonto] = useState("");
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  const [montoEnviado, setMontoEnviado] = useState<string | null>(null);
  const ev = useMemo(() => evaluarPrestamo(plan, pagos, hoy), [plan, pagos, hoy]);
  const montoVacio = monto.trim() === "";
  const centimos = montoVacio ? 0 : aCentimos(monto);
  const errTexto = montoVacio ? [] : validarTextoMonto(monto, medio);
  // Con el monto vacío no se muestran errores (solo la indicación de ingresar el monto).
  const errores = montoVacio ? [] : errTexto.length ? errTexto : validarPago(ev, centimos, medio);
  const simulacion = useMemo(
    () => (!montoVacio && errores.length === 0 ? evaluarPrestamo(plan, pagos, hoy, centimos) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [monto, medio, plan, pagos, hoy],
  );
  const ap = simulacion?.aplicaciones.get(-1);

  if (!agenciaCobra) return <div className="alerta error" data-testid="pago-bloqueado">Su caja está cerrada: abra la caja de su agencia para registrar cobros (también los interagencia).</div>;
  if (ev.estado === "pagado") return <div className="alerta ok">Préstamo cancelado. No tiene deuda pendiente.</div>;
  if (ev.estado === "extrajudicial")
    return <div className="alerta error">En Proceso judicial: la agencia no recibe pagos, la cobranza es de la firma de abogados.</div>;

  const pendientes = ev.cuotas.filter((c) => c.pendiente > 0);
  const atajos: [string, number][] = [];
  if (ev.deudaVencida > 0) atajos.push(["Ponerse al día (vencido + mora)", ev.deudaVencida + ev.moraPendiente]);
  if (pendientes[0]) atajos.push([`Cuota ${pendientes[0].numero}${ev.moraPendiente ? " + mora" : ""}`, pendientes[0].pendiente + ev.moraPendiente]);
  if (pendientes.length > 1) {
    const dos = pendientes.slice(0, 2).reduce((s, c) => s + c.pendiente, 0) + ev.moraPendiente;
    atajos.push(["Adelantar 2 cuotas", dos]);
  }
  atajos.push(["Cancelar todo", ev.totalCancelar]);

  const maxDeuda = (ev.totalCancelar / 100).toFixed(2);
  const maxEfectivo = (Math.floor(ev.totalCancelar / 10) / 10).toFixed(1);
  const esEfectivo = medio === "efectivo";

  return (
    <form action={accion} onSubmit={() => setMontoEnviado(monto)}>
      <input type="hidden" name="prestamo" value={prestamoId} />
      <p className="muted" style={{ marginTop: 0 }}>
        El pago se aplica primero a la mora y luego a la cuota más antigua; el excedente adelanta las siguientes cuotas
        (sin refinanciamiento ni descuento de intereses).
      </p>
      <div className="fila" style={{ marginBottom: 8 }}>
        {atajos.map(([t, v]) => (
          <button
            key={t}
            type="button"
            className="sec chico"
            onClick={() => setMonto(esEfectivo && v % 10 === 0 ? (v / 100).toFixed(1) : (v / 100).toFixed(2))}
          >
            {t}: {soles(v)}
          </button>
        ))}
      </div>
      <div className="fila">
        <div className="campo">
          <label htmlFor="monto-pago">Monto (S/)</label>
          <input
            id="monto-pago"
            name="monto"
            type="number"
            step={esEfectivo ? "0.1" : "0.01"}
            min={esEfectivo ? "0.1" : "0.01"}
            max={esEfectivo ? maxEfectivo : maxDeuda}
            placeholder={esEfectivo ? "0.0" : "0.00"}
            required
            value={monto}
            onChange={(e) => {
              // Efectivo: máximo 1 decimal; Yape/transferencia: máximo 2. No se dejan escribir más.
              const v = e.target.value;
              if (decimalesDe(v) <= (esEfectivo ? 1 : 2)) setMonto(v);
            }}
          />
          <small>
            Máx. {soles(ev.totalCancelar)} ·{" "}
            {esEfectivo
              ? "Efectivo: 1 decimal (múltiplos de S/ 0.10)."
              : `${medio === "yape" ? "Yape" : "Transferencia"}: 2 decimales (S/ 0.01).`}
          </small>
        </div>
        <div className="campo">
          <span id="medio-etq">Medio de pago</span>
          <div className="medios" role="radiogroup" aria-labelledby="medio-etq">
            {([["efectivo", "Efectivo"], ["yape", "Yape"], ["transferencia", "Transferencia"]] as const).map(([v, t]) => (
              <label key={v}>
                <input type="radio" name="medio" value={v} checked={medio === v} onChange={() => setMedio(v)} />
                {t}
              </label>
            ))}
          </div>
        </div>
        {medio !== "efectivo" && (
          <div className="campo">
            <label htmlFor="nro_operacion">N.° de operación</label>
            <input id="nro_operacion" name="nro_operacion" required maxLength={30} placeholder={medio === "yape" ? "Código de Yape" : "N.° de transferencia"} />
          </div>
        )}
        <div className="campo">
          <label htmlFor="agencia-pago">Agencia que cobra</label>
          <input id="agencia-pago" value={`${agenciaCobra.nombre} · su caja abierta`} readOnly disabled data-testid="agencia-cobra" />
          <small>
            Fija según su sesión. Préstamo de {agenciaPrestamo}: se puede pagar en cualquier agencia; el cobro entra a la caja de {agenciaCobra.nombre}.
          </small>
        </div>
      </div>
      <Errores errores={errores} />
      {ap && simulacion && (
        <div className="alerta info">
          <b>Aplicación del pago al {formatoFecha(hoy)}:</b>
          <ul>
            {ap.mora > 0 && <li>Mora: {soles(ap.mora)}</li>}
            {ap.cuotas.map((c) => (
              <li key={c.numero}>Cuota {c.numero}: {soles(c.monto)} {c.completa ? "(cancelada)" : "(parcial)"}</li>
            ))}
            <li>Saldo después del pago: <b>{soles(simulacion.totalCancelar)}</b></li>
            {ap.moraDetenidaHasta && <li>Amortización parcial: la mora se detiene hasta el {formatoFecha(ap.moraDetenidaHasta)}.</li>}
          </ul>
        </div>
      )}
      {montoEnviado === monto && <Errores errores={estado.errores} />}
      {montoVacio && <p className="muted" data-testid="monto-vacio" style={{ margin: "6px 0" }}>Ingrese el monto a pagar (o use un atajo).</p>}
      <button type="submit" disabled={enviando || montoVacio || errores.length > 0}>
        {enviando ? "Registrando…" : "Registrar pago y emitir comprobante"}
      </button>
    </form>
  );
}
