"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { consultarDni, crearPrestamo, type ConsultaDni } from "../../acciones";
import { Errores } from "../../componentes/ui";
import { formatoFecha } from "@/lib/fechas";
import {
  aCentimos,
  ETIQUETA_ESTADO,
  generarCronograma,
  PLAZO_MAX,
  PLAZO_MIN,
  soles,
  TASA_PERIODO,
  type EstadoPrestamo,
} from "@/lib/negocio";
import type { Agencia } from "@/lib/repositorio";

const ESTADO_CLIENTE: Record<string, string> = {
  nuevo: "Cliente nuevo",
  al_dia: "Al día",
  moroso: "MOROSO",
  extrajudicial: "EXTRAJUDICIAL",
};

export default function FormNuevoPrestamo({
  hoy,
  agencias,
  agenciaUsuario,
}: {
  hoy: string;
  agencias: Agencia[];
  agenciaUsuario: number | null;
}) {
  const [estado, accion, enviando] = useActionState(crearPrestamo, { errores: [] });
  const [dniEnviado, setDniEnviado] = useState<string | null>(null);
  const [tipo, setTipo] = useState("DNI");
  const [dni, setDni] = useState("");
  const [consulta, setConsulta] = useState<ConsultaDni | null>(null);
  const [consultando, iniciar] = useTransition();
  const [monto, setMonto] = useState("");
  const [plazo, setPlazo] = useState("6");
  const [fecha, setFecha] = useState(hoy);

  const consultar = () =>
    iniciar(async () => {
      setConsulta(await consultarDni(dni));
    });

  const centimos = aCentimos(monto);
  const nPlazo = Number(plazo);
  const plan = useMemo(() => {
    if (!(centimos >= 100 && centimos <= 1_000_000 && nPlazo >= PLAZO_MIN && nPlazo <= PLAZO_MAX && Number.isInteger(nPlazo) && fecha)) return null;
    return generarCronograma(centimos, nPlazo, fecha);
  }, [centimos, nPlazo, fecha]);

  const persona = consulta?.persona;
  const cupo = consulta?.cliente?.cupoDisponible;

  return (
    <form action={accion} onSubmit={() => setDniEnviado(dni)}>
      <div className="grid2">
        <div className="panel">
          <h2>1. Identificación del cliente</h2>
          <div className="fila">
            <div className="campo">
              <label htmlFor="tipo_documento">Tipo de documento</label>
              <select id="tipo_documento" name="tipo_documento" value={tipo} onChange={(e) => setTipo(e.target.value)}>
                <option value="DNI">DNI (peruano)</option>
                <option value="CE">Carné de extranjería (se rechaza)</option>
                <option value="PAS">Pasaporte (se rechaza)</option>
              </select>
              <small>Solo nacionales con DNI vigente</small>
            </div>
            <div className="campo">
              <label htmlFor="dni">N.° de DNI</label>
              <input
                id="dni"
                name="dni"
                inputMode="numeric"
                maxLength={8}
                value={dni}
                onChange={(e) => {
                  setDni(e.target.value.replace(/\D/g, ""));
                  setConsulta(null);
                }}
                placeholder="8 dígitos"
                disabled={tipo !== "DNI"}
              />
            </div>
            <button type="button" onClick={consultar} disabled={tipo !== "DNI" || dni.length !== 8 || consultando}>
              {consultando ? "Consultando…" : "Consultar RENIEC"}
            </button>
          </div>
          {tipo !== "DNI" && (
            <div className="alerta error" role="alert" data-testid="rechazo-documento">
              <b>{tipo === "CE" ? "Carné de extranjería" : "Pasaporte"} rechazado.</b> El negocio solo presta a <b>nacionales
              (peruanos) con DNI vigente</b> y no fallecido, verificado en el padrón RENIEC, para que el nombre sea exacto en un
              eventual proceso extrajudicial. No se atiende con carné de extranjería, pasaporte ni a extranjeros no domiciliados.
              <div style={{ marginTop: 6 }}>Para continuar, seleccione «DNI (peruano)».</div>
            </div>
          )}
          {consulta && !persona && <Errores errores={consulta.errores} />}
          {persona && (
            <>
              <div className="campo" style={{ marginTop: 12 }}>
                <label>Nombre completo según RENIEC (no editable)</label>
                <div className="nombre-dni" data-testid="nombre-reniec">{persona.nombreCompleto}</div>
                <small>
                  El nombre se copia exacto del padrón (tildes, Ñ y espacios) para que sea válido en un proceso extrajudicial.
                  Caducidad del DNI: {persona.caducidad ? formatoFecha(persona.caducidad) : "no caduca"}.
                </small>
              </div>
              {consulta.cliente && (
                <div className="alerta info">
                  Situación del cliente: <b>{ESTADO_CLIENTE[consulta.cliente.estado]}</b> · Capital vigente:{" "}
                  <b>{soles(consulta.cliente.capitalVigente)}</b> · Cupo disponible: <b>{soles(consulta.cliente.cupoDisponible)}</b>
                  {consulta.cliente.prestamos.length > 0 && (
                    <ul>
                      {consulta.cliente.prestamos.map((p) => (
                        <li key={p.codigo}>
                          {p.codigo} · {soles(p.capital)} · {ETIQUETA_ESTADO[p.estado as EstadoPrestamo]} · {p.agencia}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <Errores errores={consulta.errores} />
              <label className="check" style={{ marginTop: 8 }}>
                <input type="checkbox" name="verificado" required />
                <span>
                  Verifiqué el <b>DNI físico</b> del cliente: la foto corresponde a la persona y el nombre coincide exactamente con el mostrado.
                </span>
              </label>
              <div className="fila" style={{ marginTop: 10 }}>
                <div className="campo">
                  <label htmlFor="telefono">Teléfono (opcional)</label>
                  <input id="telefono" name="telefono" inputMode="tel" maxLength={15} />
                </div>
                <div className="campo" style={{ flex: 1 }}>
                  <label htmlFor="direccion">Dirección (opcional)</label>
                  <input id="direccion" name="direccion" maxLength={150} />
                </div>
              </div>
            </>
          )}
        </div>

        <div className="panel">
          <h2>2. Condiciones del préstamo</h2>
          <div className="fila">
            <div className="campo">
              <label htmlFor="monto">Monto (S/)</label>
              <input id="monto" name="monto" type="number" step="0.01" min="1" max="10000" required value={monto} onChange={(e) => setMonto(e.target.value)} />
              <small>Máx. S/ 10 000{cupo !== undefined ? ` · cupo del cliente: ${soles(cupo)}` : ""}</small>
            </div>
            <div className="campo">
              <label htmlFor="plazo">Plazo (meses)</label>
              <input id="plazo" name="plazo" type="number" min={PLAZO_MIN} max={PLAZO_MAX} step="1" required value={plazo} onChange={(e) => setPlazo(e.target.value)} />
              <small>De 1 a 60 meses</small>
            </div>
            <div className="campo">
              <label htmlFor="fecha">Fecha del préstamo</label>
              <input id="fecha" name="fecha" type="date" max={hoy} required value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor="agencia">Agencia</label>
              {agenciaUsuario ? (
                <input readOnly value={agencias.find((a) => a.id === agenciaUsuario)?.nombre} />
              ) : (
                <select id="agencia" name="agencia" required defaultValue="">
                  <option value="" disabled>Seleccione…</option>
                  {agencias.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
                </select>
              )}
            </div>
          </div>
          <p className="muted">
            TEA 30 % → tasa efectiva de 30 días: <b>{(TASA_PERIODO * 100).toFixed(4)} %</b>. Cuota fija (método francés).
          </p>
          {plan && (
            <div className="alerta info">
              {plan.length} cuota(s) de <b>{soles(plan[0].cuota)}</b> · Total a pagar{" "}
              <b>{soles(plan.reduce((s, c) => s + c.cuota, 0))}</b> · Intereses {soles(plan.reduce((s, c) => s + c.interes, 0))}
            </div>
          )}
          {dniEnviado === dni && <Errores errores={estado.errores} />}
          <button type="submit" disabled={enviando || tipo !== "DNI" || !persona}>
            {enviando ? "Registrando…" : "Registrar préstamo y generar cronograma"}
          </button>
        </div>
      </div>

      {plan && (
        <div className="panel">
          <h2>Vista previa del cronograma de pagos</h2>
          <div className="tabla-scroll" style={{ maxHeight: 360, overflowY: "auto" }}>
            <table>
              <thead>
                <tr><th>N.°</th><th>Vencimiento</th><th className="num">Cuota</th><th className="num">Interés</th><th className="num">Capital</th><th className="num">Saldo capital</th></tr>
              </thead>
              <tbody>
                {plan.map((c) => (
                  <tr key={c.numero}>
                    <td>{c.numero}</td><td>{formatoFecha(c.vencimiento)}</td><td className="num">{soles(c.cuota)}</td>
                    <td className="num">{soles(c.interes)}</td><td className="num">{soles(c.amortizacion)}</td><td className="num">{soles(c.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </form>
  );
}
