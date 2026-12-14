"use client";

import { useActionState, useMemo, useState } from "react";
import { pagar } from "../../acciones";
import { Errores } from "../../componentes/ui";
import { conRed, useEnvioUnico } from "../../componentes/envioUnico";
import { formatoFecha } from "@/lib/fechas";
import { aCentimos, decimalesDe, efectivoRedondeado, evaluarPrestamo, redondeoEfectivo, soles, validarPago, validarTextoMonto, type CuotaPlan, type MedioPago, type PagoHistorico } from "@/lib/negocio";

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
  const [estado, accion, enviando] = useActionState(conRed(pagar), { errores: [] });
  const envioUnico = useEnvioUnico(enviando, estado, accion);
  const [monto, setMonto] = useState("");
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  // Atajo elegido: al cambiar el medio se recalcula su monto (efectivo redondea a S/ 0.10; Yape/transferencia van exactos).
  const [atajoElegido, setAtajoElegido] = useState<string | null>(null);
  const [montoEnviado, setMontoEnviado] = useState<string | null>(null);
  const ev = useMemo(() => evaluarPrestamo(plan, pagos, hoy), [plan, pagos, hoy]);
  const montoVacio = monto.trim() === "";
  const centimos = montoVacio ? 0 : aCentimos(monto);
  const errTexto = montoVacio ? [] : validarTextoMonto(monto, medio);
  // Con el monto vacío no se muestran errores (solo la indicación de ingresar el monto).
  const errores = montoVacio ? [] : errTexto.length ? errTexto : validarPago(ev, centimos, medio);
  const redondeo = !montoVacio && errores.length === 0 && medio === "efectivo" ? redondeoEfectivo(plan, pagos, hoy, centimos) : 0;
  const simulacion = useMemo(
    () => (!montoVacio && errores.length === 0 ? evaluarPrestamo(plan, pagos, hoy, centimos, redondeo) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [monto, medio, plan, pagos, hoy],
  );
  const ap = simulacion?.aplicaciones.get(-1);
  // Pago digital que dejaría céntimos sueltos (< S/ 0.10) en una cuota: se sugiere cobrar el monto exacto.
  const residuo = !esEfectivoMedio(medio) && simulacion ? simulacion.cuotas.find((c) => c.pendiente > 0 && c.pendiente < 10 && ap?.cuotas.some((x) => x.numero === c.numero)) : undefined;

  if (!agenciaCobra) return <div className="alerta error" data-testid="pago-bloqueado">Su caja está cerrada: abra la caja de su agencia para registrar cobros (también los interagencia).</div>;
  if (ev.estado === "pagado") return <div className="alerta ok">Préstamo cancelado. No tiene deuda pendiente.</div>;
  if (ev.estado === "extrajudicial")
    return <div className="alerta error">En cobranza extrajudicial: la agencia no recibe pagos, la cobranza es de la firma de abogados.</div>;

  const pendientes = ev.cuotas.filter((c) => c.pendiente > 0);
  const atajos: [string, number][] = [];
  if (ev.deudaVencida > 0) atajos.push(["Ponerse al día (vencido)", ev.deudaVencida]);
  if (pendientes[0]) atajos.push([`Cuota ${pendientes[0].numero}`, pendientes[0].pendiente]);
  if (pendientes.length > 1) atajos.push(["Adelantar 2 cuotas", pendientes.slice(0, 2).reduce((s, c) => s + c.pendiente, 0)]);
  atajos.push(["Cancelar todo", ev.totalCancelar]);

  const esEfectivo = medio === "efectivo";
  // En efectivo los atajos se redondean hacia abajo a S/ 0.10: los céntimos sueltos se condonan al registrar.
  const valorAtajo = (v: number) => (esEfectivo ? efectivoRedondeado(v) : v);
  const maxDeuda = (ev.totalCancelar / 100).toFixed(2);
  const maxEfectivo = (efectivoRedondeado(ev.totalCancelar) / 100).toFixed(1);

  return (
    <form onSubmit={(e) => { if (envioUnico(e)) setMontoEnviado(monto); }}>
      <input type="hidden" name="prestamo" value={prestamoId} />
      <p className="muted" style={{ marginTop: 0 }}>
        El pago se aplica a la cuota vencida más antigua y luego a las siguientes; el excedente adelanta cuotas
        (sin mora, sin refinanciamiento ni descuento de intereses). En efectivo se cobra en múltiplos de S/ 0.10 y los
        céntimos sueltos de la cuota (máx. S/ 0.09) se redondean a favor del cliente.
      </p>
      <div className="fila" style={{ marginBottom: 8 }}>
        {atajos.filter(([, v]) => valorAtajo(v) > 0).map(([t, v]) => (
          <button
            key={t}
            type="button"
            className="sec chico"
            data-atajo={t}
            onClick={() => {
              setAtajoElegido(t);
              setMonto(esEfectivo ? (valorAtajo(v) / 100).toFixed(1) : (v / 100).toFixed(2));
            }}
          >
            {t}: {soles(valorAtajo(v))}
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
              if (decimalesDe(v) <= (esEfectivo ? 1 : 2)) {
                setMonto(v);
                setAtajoElegido(null);
              }
            }}
          />
          <small>
            Máx. {soles(esEfectivo ? efectivoRedondeado(ev.totalCancelar) : ev.totalCancelar)} ·{" "}
            {esEfectivo
              ? "Efectivo: 1 decimal (múltiplos de S/ 0.10); céntimos sueltos de la cuota se redondean a favor del cliente."
              : `${medio === "yape" ? "Yape" : "Transferencia"}: 2 decimales (S/ 0.01).`}
          </small>
        </div>
        <div className="campo">
          <span id="medio-etq">Medio de pago</span>
          <div className="medios" role="radiogroup" aria-labelledby="medio-etq">
            {([["efectivo", "Efectivo"], ["yape", "Yape"], ["transferencia", "Transferencia"]] as const).map(([v, t]) => (
              <label key={v}>
                <input
                  type="radio"
                  name="medio"
                  value={v}
                  checked={medio === v}
                  onChange={() => {
                    setMedio(v);
                    const a = atajos.find(([t]) => t === atajoElegido);
                    if (a) setMonto(v === "efectivo" ? (efectivoRedondeado(a[1]) / 100).toFixed(1) : (a[1] / 100).toFixed(2));
                    else if (v === "efectivo" && decimalesDe(monto) > 1) setMonto(monto.slice(0, monto.indexOf(".") + 2));
                  }}
                />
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
      {residuo && (
        <div className="alerta warn" data-testid="aviso-residuo">
          Con este monto la cuota {residuo.numero} quedaría con <b>{soles(residuo.pendiente)}</b> pendientes. En Yape/transferencia no hay
          redondeo: cobre el monto exacto para no emitir otro comprobante por céntimos.{" "}
          <button type="button" className="sec chico" onClick={() => setMonto(((centimos + residuo.pendiente) / 100).toFixed(2))}>
            Cobrar {soles(centimos + residuo.pendiente)}
          </button>
        </div>
      )}
      {ap && simulacion && (
        <div className="alerta info">
          <b>Aplicación del pago al {formatoFecha(hoy)}:</b>
          <ul>
            {ap.cuotas.map((c) => (
              <li key={c.numero}>Cuota {c.numero}: {soles(c.monto)} {c.completa ? "(cancelada)" : "(parcial)"}</li>
            ))}
            {ap.redondeo > 0 && <li data-testid="redondeo">Redondeo a favor del cliente (efectivo): {soles(ap.redondeo)} — no entra a caja.</li>}
            <li>Saldo después del pago: <b>{soles(simulacion.totalCancelar)}</b></li>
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

function esEfectivoMedio(m: MedioPago) {
  return m === "efectivo";
}
