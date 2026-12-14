"use client";

import { useActionState, useState } from "react";
import { abrirCajaAccion, cerrarCajaAccion, remesaAccion } from "../acciones";
import { Errores } from "../componentes/ui";
import { conRed, useEnvioUnico } from "../componentes/envioUnico";
import { desglosarDenominaciones, soles } from "@/lib/negocio";

export function FormApertura({ sugerido, responsable }: { sugerido: { codigo: string; precinto: string; monto: number }; responsable: string }) {
  const [estado, accion, enviando] = useActionState(conRed(abrirCajaAccion), { errores: [] });
  const [codigo, setCodigo] = useState("");
  const [saldo, setSaldo] = useState("");
  return (
    <form action={accion} data-testid="form-apertura">
      <div className="etiqueta-hermes" data-testid="etiqueta-hermes" style={{ marginBottom: 12 }}>
        <span className="etiqueta e-hermes">Hermes</span>
        <span><b>Remesa:</b> <code>{sugerido.codigo}</code></span>
        <span><b>Precinto:</b> <code>{sugerido.precinto}</code></span>
        <span><b>Responsable:</b> {responsable}</span>
      </div>
      <div className="fila">
        <div className="campo">
          <label htmlFor="codigo">Código de remesa</label>
          <input id="codigo" name="codigo" required placeholder="REM-B000-ddmmaa" autoComplete="off" style={{ textTransform: "uppercase" }} value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="saldo_inicial">Saldo inicial contado (S/)</label>
          <input id="saldo_inicial" name="saldo_inicial" type="number" step="0.01" min="0" required value={saldo} onChange={(e) => setSaldo(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="clave-caja">Clave del asesor</label>
          <input id="clave-caja" name="clave" type="password" required autoComplete="current-password" />
        </div>
      </div>
      <p className="nota">
        Para la exposición: bóveda envió hoy la remesa Hermes <code>{sugerido.codigo}</code> (precinto <code>{sugerido.precinto}</code>) por <b>{soles(sugerido.monto)}</b>. La clave es la
        misma del login.
      </p>
      <Errores errores={estado.errores} />
      <button type="submit" disabled={enviando}>{enviando ? "Abriendo…" : "Abrir caja"}</button>
    </form>
  );
}

export function FormRemesa() {
  const [estado, accion, enviando] = useActionState(conRed(remesaAccion), { errores: [] });
  const envioUnico = useEnvioUnico(enviando, estado, accion);
  const [tipo, setTipo] = useState("remesa_ingreso");
  const [codigo, setCodigo] = useState("");
  const [monto, setMonto] = useState("");
  return (
    <form onSubmit={envioUnico}>
      <div className="fila">
        <div className="campo">
          <label htmlFor="tipo-remesa">Tipo</label>
          <select id="tipo-remesa" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="remesa_ingreso">Recibida de bóveda (+)</option>
            <option value="remesa_salida">Enviada a bóveda (−)</option>
          </select>
        </div>
        <div className="campo">
          <label htmlFor="codigo-remesa">Código de remesa</label>
          <input id="codigo-remesa" name="codigo" required placeholder="REM-…" style={{ textTransform: "uppercase" }} value={codigo} onChange={(e) => setCodigo(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="monto-remesa">Monto (S/)</label>
          <input id="monto-remesa" name="monto" type="number" step="0.01" min="0.01" required value={monto} onChange={(e) => setMonto(e.target.value)} />
        </div>
        <button type="submit" className="sec" disabled={enviando}>{enviando ? "Registrando…" : "Registrar remesa"}</button>
      </div>
      {estado.ok && <div className="alerta ok" style={{ marginTop: 10 }}>{estado.ok}</div>}
      <Errores errores={estado.errores} />
    </form>
  );
}

export function FormCierre({ cajaId, esperado, denominaciones, simulada = false, digitales = 0 }: { cajaId: number; esperado: number; denominaciones: number[]; simulada?: boolean; digitales?: number }) {
  const [estado, accion, enviando] = useActionState(conRed(cerrarCajaAccion), { errores: [] });
  const envioUnico = useEnvioUnico(enviando, estado, accion);
  const [cant, setCant] = useState<Record<string, string>>({});
  const [obs, setObs] = useState("");
  const declarado = denominaciones.reduce((t, v) => t + (Number(cant[v]) || 0) * Math.round(v * 100), 0);
  const diferencia = declarado - esperado;
  const cuadrarAutomatico = () => {
    const auto = desglosarDenominaciones(esperado, denominaciones);
    const nuevo: Record<string, string> = {};
    for (const [k, n] of Object.entries(auto)) nuevo[k] = String(n);
    setCant(nuevo);
  };
  return (
    <form
      action={accion}
      data-testid="form-cierre"
      onSubmit={(e) => {
        const ok = window.confirm(
          `¿Cerrar la caja y registrar el arqueo?\n\nEsperado (sistema): ${soles(esperado)}\nDeclarado (contado): ${soles(declarado)}\n` +
            `Diferencia: ${diferencia > 0 ? "+" : ""}${soles(diferencia)} (${diferencia === 0 ? "cuadra" : diferencia > 0 ? "sobrante" : "faltante"})\n` +
            `Cobros digitales (Yape, Mercado Pago y, en pagos antiguos, transferencia; no entran al efectivo): ${soles(digitales)} — concílielos con Yape y Mercado Pago.\n\n` +
            "Esta acción no se puede deshacer: los módulos quedarán bloqueados hasta la siguiente apertura.",
        );
        if (!ok) e.preventDefault();
        else envioUnico(e);
      }}
    >
      <input type="hidden" name="caja" value={cajaId} />
      <div className="fila" style={{ marginBottom: 10 }}>
        <button type="button" className="sec" data-testid="btn-cuadrar-sistema" onClick={cuadrarAutomatico}
          title="Apoyo para la demostración: llena el conteo con el esperado. En operación real se cuentan los billetes.">
          Arqueo automático {simulada ? "(fecha simulada)" : "(demostración)"}
        </button>
        <button type="button" className="sec chico" onClick={() => setCant({})}>
          Limpiar conteo
        </button>
      </div>
      <p className="nota" style={{ marginTop: 0 }}>
        El arqueo automático es solo un apoyo para la exposición; el control real es el conteo físico de billetes y monedas.
      </p>
      <div className="arqueo">
        {denominaciones.map((v) => (
          <label key={v} className="den">
            <span>{v >= 10 ? "Billete" : "Moneda"} S/ {v.toFixed(2)}</span>
            <input
              name={`den_${v}`}
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={cant[v] ?? ""}
              onChange={(e) => setCant({ ...cant, [v]: e.target.value })}
              placeholder="0"
            />
            <small>{soles((Number(cant[v]) || 0) * Math.round(v * 100))}</small>
          </label>
        ))}
      </div>
      <div className="tarjetas" style={{ margin: "12px 0" }}>
        <div className="tarjeta"><div className="t">Esperado (sistema)</div><div className="v">{soles(esperado)}</div></div>
        <div className="tarjeta"><div className="t">Declarado (contado)</div><div className="v" data-testid="declarado">{soles(declarado)}</div></div>
        <div className={`tarjeta ${diferencia === 0 ? "verde" : "rojo"}`}>
          <div className="t">Diferencia</div>
          <div className="v" data-testid="diferencia">{diferencia > 0 ? "+" : ""}{soles(diferencia)}</div>
          <div className="s">{diferencia === 0 ? "Cuadra" : diferencia > 0 ? "Sobrante" : "Faltante"}</div>
        </div>
      </div>
      <div className="campo">
        <label htmlFor="observacion">Observación {diferencia !== 0 && "(obligatoria si hay diferencia)"}</label>
        <input id="observacion" name="observacion" maxLength={200} required={diferencia !== 0} value={obs} onChange={(e) => setObs(e.target.value)} />
      </div>
      <Errores errores={estado.errores} />
      <button type="submit" className="peligro" disabled={enviando} style={{ marginTop: 10 }}>
        {enviando ? "Cerrando…" : "Cerrar caja y registrar arqueo"}
      </button>
    </form>
  );
}
