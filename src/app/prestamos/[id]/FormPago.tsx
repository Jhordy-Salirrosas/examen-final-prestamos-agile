"use client";

import { useActionState, useMemo, useState } from "react";
import { pagar } from "../../acciones";
import { Errores } from "../../componentes/ui";
import { conRed, useEnvioUnico } from "../../componentes/envioUnico";
import { formatoFecha } from "@/lib/fechas";
import type { CuentaEmpresa } from "@/lib/cuentaEmpresa";
import { BANCOS_ORIGEN, aCentimos, decimalesDe, efectivoRedondeado, evaluarPrestamo, redondeoEfectivo, soles, validarNroOperacion, validarPago, validarTextoMonto, type CuotaPlan, type MedioPago, type PagoHistorico } from "@/lib/negocio";

export default function FormPago(props: {
  prestamoId: number;
  plan: CuotaPlan[];
  pagos: PagoHistorico[];
  hoy: string;
  /** Agencia de la sesión del asesor (su caja abierta): es la única que puede cobrar. */
  agenciaCobra: { id: number; nombre: string } | null;
  agenciaPrestamo: string;
  cuenta: CuentaEmpresa;
}) {
  const { prestamoId, plan, pagos, hoy, agenciaCobra, agenciaPrestamo, cuenta } = props;
  const [estado, accion, enviando] = useActionState(conRed(pagar), { errores: [] });
  const envioUnico = useEnvioUnico(enviando, estado, accion);
  const [monto, setMonto] = useState("");
  const [medio, setMedio] = useState<MedioPago>("efectivo");
  // Atajo elegido: al cambiar el medio se recalcula su monto (efectivo redondea a S/ 0.10; Mercado Pago va exacto).
  const [atajoElegido, setAtajoElegido] = useState<string | null>(null);
  const [montoEnviado, setMontoEnviado] = useState<string | null>(null);
  const [nroOp, setNroOp] = useState("");
  const [bancoOrigen, setBancoOrigen] = useState("");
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
  const mora = ev.moraPendiente;
  if (ev.deudaVencida > 0) atajos.push([mora ? "Ponerse al día (vencido + mora)" : "Ponerse al día (vencido)", ev.deudaVencida + mora]);
  if (pendientes[0]) atajos.push([`Cuota ${pendientes[0].numero}${mora ? " + mora" : ""}`, pendientes[0].pendiente + mora]);
  if (pendientes.length > 1) atajos.push([`Adelantar 2 cuotas${mora ? " + mora" : ""}`, pendientes.slice(0, 2).reduce((s, c) => s + c.pendiente, 0) + mora]);
  atajos.push(["Cancelar todo", ev.totalCancelar]);

  const esEfectivo = medio === "efectivo";
  const esYape = medio === "yape";
  const esTransf = medio === "transferencia";
  const errOp = (esYape || esTransf) && nroOp.trim() ? validarNroOperacion(medio, nroOp) : [];
  const faltaOperacion = (esYape || esTransf) && (!nroOp.trim() || errOp.length > 0 || (esTransf && !bancoOrigen));
  // En efectivo los atajos se redondean hacia abajo a S/ 0.10: los céntimos sueltos se condonan al registrar.
  const valorAtajo = (v: number) => (esEfectivo ? efectivoRedondeado(v) : v);
  const maxDeuda = (ev.totalCancelar / 100).toFixed(2);
  const maxEfectivo = (efectivoRedondeado(ev.totalCancelar) / 100).toFixed(1);

  return (
    <form onSubmit={(e) => { if (envioUnico(e)) setMontoEnviado(monto); }}>
      <input type="hidden" name="prestamo" value={prestamoId} />
      <p className="muted" style={{ marginTop: 0 }}>
        El pago se aplica primero a la mora (1 % diario sobre lo atrasado) y luego a la cuota vencida más antigua; el
        excedente adelanta cuotas. Si amortiza solo una parte de lo atrasado, la mora se detiene el resto del mes y vuelve a
        correr desde el 1.° del mes siguiente sobre el saldo. En efectivo se cobra en múltiplos de S/ 0.10 y los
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
              // Efectivo: máximo 1 decimal; Yape y transferencia: máximo 2. No se dejan escribir más.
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
              : esYape
                ? "Yape: 2 decimales (S/ 0.01); el cliente yapea este monto exacto al QR de la empresa."
                : "Transferencia: 2 decimales (S/ 0.01); el cliente transfiere este monto exacto a la cuenta de la empresa."}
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
                    setNroOp("");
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
          Con este monto la cuota {residuo.numero} quedaría con <b>{soles(residuo.pendiente)}</b> pendientes. En {esYape ? "Yape" : "transferencia"} no hay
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
            {ap.mora > 0 && <li data-testid="aplica-mora">Mora: {soles(ap.mora)}</li>}
            {ap.cuotas.map((c) => (
              <li key={c.numero}>Cuota {c.numero}: {soles(c.monto)} {c.completa ? "(cancelada)" : "(parcial)"}</li>
            ))}
            {ap.moraDetenidaHasta && <li data-testid="mora-detenida">Amortiza parte de lo atrasado: la mora se detiene hasta el {formatoFecha(ap.moraDetenidaHasta)} y vuelve a correr el mes siguiente sobre el saldo.</li>}
            {ap.redondeo > 0 && <li data-testid="redondeo">Redondeo a favor del cliente (efectivo): {soles(ap.redondeo)} — no entra a caja.</li>}
            <li>Saldo después del pago: <b>{soles(simulacion.totalCancelar)}</b></li>
          </ul>
        </div>
      )}
      {montoEnviado === monto && <Errores errores={estado.errores} />}
      {montoVacio && <p className="muted" data-testid="monto-vacio" style={{ margin: "6px 0" }}>Ingrese el monto a pagar (o use un atajo).</p>}
      {esYape && !montoVacio && errores.length === 0 && (
        <div className="yape-cobro" data-testid="yape-qr">
          <img src="/yape-qr.webp" alt="QR de Yape de la empresa" width={210} height={270} />
          <div>
            <p className="yape-monto">Yapee <b data-testid="yape-monto">{soles(centimos)}</b></p>
            <p className="muted" style={{ marginTop: 0 }}>
              Préstamo P-{String(prestamoId).padStart(5, "0")}. El cliente escanea el QR con Yape y escribe <b>exactamente</b> este monto.
              Cuando el yapeo llegue al celular de la empresa, copie el N.° de operación de la constancia.
            </p>
            <div className="campo">
              <label htmlFor="nro-op-yape">N.° de operación del yapeo</label>
              <input
                id="nro-op-yape"
                name="nro_operacion"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Ej.: 12345678"
                maxLength={12}
                required
                value={nroOp}
                onChange={(e) => setNroOp(e.target.value.replace(/\D/g, ""))}
                data-testid="yape-nro-operacion"
              />
              <small>Verifique en la app de Yape que el monto recibido sea {soles(centimos)} antes de confirmar.</small>
            </div>
            <Errores errores={errOp} />
          </div>
        </div>
      )}
      {esTransf && !montoVacio && errores.length === 0 && (
        <div className="transf-cobro" data-testid="transf-datos">
          <p className="yape-monto" style={{ color: "var(--azul-2)" }}>Transfiera <b data-testid="transf-monto">{soles(centimos)}</b></p>
          {cuenta.demo && <div className="alerta warn" style={{ margin: "0 0 8px" }}>Cuenta de demostración: configure la cuenta real de la empresa en Vercel (TRANSFERENCIA_*).</div>}
          <div className="transf-cuenta">
            {([["Banco", cuenta.banco], ["Titular", cuenta.titular], ["N.° de cuenta", cuenta.cuenta], ["CCI (desde otros bancos)", cuenta.cci], ["Referencia", "P-" + String(prestamoId).padStart(5, "0")]] as const).map(([k, v]) => (
              <div key={k} className="par"><span>{k}</span><span><b>{v}</b>{" "}
                <button type="button" className="sec chico" onClick={() => navigator.clipboard?.writeText(v.replace(/-/g, k.startsWith("N.°") || k.startsWith("CCI") ? "" : "-"))}>Copiar</button></span></div>
            ))}
          </div>
          <p className="muted">Confirme solo cuando el dinero ya figure en la cuenta de la empresa: las transferencias diferidas entre bancos distintos pueden tardar horas.</p>
          <div className="fila">
            <div className="campo">
              <label htmlFor="banco-origen">Banco de origen del cliente</label>
              <select id="banco-origen" name="banco_origen" required value={bancoOrigen} onChange={(e) => setBancoOrigen(e.target.value)} data-testid="transf-banco">
                <option value="">Seleccione…</option>
                {BANCOS_ORIGEN.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div className="campo">
              <label htmlFor="nro-op-transf">N.° de operación de la transferencia</label>
              <input id="nro-op-transf" name="nro_operacion" autoComplete="off" placeholder="Ej.: 00123456" maxLength={20} required
                value={nroOp} onChange={(e) => setNroOp(e.target.value.replace(/[^A-Za-z0-9-]/g, "").toUpperCase())} data-testid="transf-nro-operacion" />
            </div>
          </div>
          <Errores errores={errOp} />
        </div>
      )}
      <button type="submit" disabled={enviando || montoVacio || errores.length > 0 || faltaOperacion}>
        {enviando ? "Registrando…" : esYape ? "Confirmar yapeo y emitir comprobante" : esTransf ? "Confirmar transferencia y emitir comprobante" : "Registrar pago y emitir comprobante"}
      </button>
    </form>
  );
}

function esEfectivoMedio(m: MedioPago) {
  return m === "efectivo";
}
