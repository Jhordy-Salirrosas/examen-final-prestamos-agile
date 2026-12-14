"use client";

import { conRed, useEnvioUnico } from "../../componentes/envioUnico";
import { useActionState, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { consultarDni, consultarEmpresaRuc20, crearPrestamo, type ConsultaDni, type ConsultaEmpresaRuc20 } from "../../acciones";
import { Errores } from "../../componentes/ui";
import { formatoFecha } from "@/lib/fechas";
import CampoFecha from "../../componentes/CampoFecha";
import BotonImprimir from "../../componentes/BotonImprimir";
import Contrato from "../../componentes/Contrato";
import { armarContrato, type ContratoArmado } from "@/lib/contrato";
import type { Emisor } from "@/lib/boleta";
import {
  aCentimos,
  calcularTcea,
  describirCuotas,
  edad,
  EDAD_DNI_NO_CADUCA,
  EDAD_MIN,
  ETIQUETA_ESTADO,
  generarCronograma,
  PLAZO_MAX,
  PLAZO_MIN,
  soles,
  TASA_PERIODO,
  type EstadoPrestamo,
} from "@/lib/negocio";

const ESTADO_CLIENTE: Record<string, string> = {
  nuevo: "Cliente nuevo",
  al_dia: "Al día",
  moroso: "Moroso",
  extrajudicial: "En cobranza extrajudicial",
};

export default function FormNuevoPrestamo({
  hoy,
  agencia,
  efectivoCaja,
  asesor,
  emisor,
  direccionAgencia,
}: {
  hoy: string;
  agencia: string;
  efectivoCaja: number;
  asesor: string;
  emisor: Emisor;
  direccionAgencia: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [contrato, setContrato] = useState<ContratoArmado | null>(null);
  const [estado, accion, enviando] = useActionState(conRed(crearPrestamo), { errores: [] });
  const envioUnico = useEnvioUnico(enviando, estado, accion);
  const [claveEnviada, setClaveEnviada] = useState<string | null>(null);
  const [tipo, setTipo] = useState<"DNI" | "RUC" | "RUC20">("DNI");
  const [dni, setDni] = useState("");
  const [dniRep, setDniRep] = useState("");
  const [empresa, setEmpresa] = useState<ConsultaEmpresaRuc20 | null>(null);
  const [consulta, setConsulta] = useState<ConsultaDni | null>(null);
  const [consultando, iniciar] = useTransition();
  const [consultandoEmpresa, iniciarEmpresa] = useTransition();
  const [monto, setMonto] = useState("");
  const [plazo, setPlazo] = useState("6");
  const [fecha, setFecha] = useState<string | null>(hoy);
  const [respaldo, setRespaldo] = useState(false);
  const [nacimiento, setNacimiento] = useState<string | null>(null);
  const [caducidad, setCaducidad] = useState<string | null>(null);
  const [noCaduca, setNoCaduca] = useState(false);

  const esRuc10 = tipo === "RUC";
  const esRuc20 = tipo === "RUC20";
  const esRuc = esRuc10 || esRuc20;
  const docAceptado = tipo === "DNI" || esRuc;
  const largoDoc = esRuc ? 11 : 8;
  const claveActual = esRuc20 ? `${dni}:${dniRep}` : dni;

  const consultarEmpresa = () =>
    iniciarEmpresa(async () => {
      setConsulta(null);
      setEmpresa(await consultarEmpresaRuc20(dni, respaldo));
    });

  const consultar = () =>
    iniciar(async () => {
      const res = await consultarDni(dni, respaldo, tipo, esRuc20 ? dniRep : "");
      setConsulta(res);
      if (esRuc20 && res.ruc) {
        setEmpresa({ ok: res.ok, errores: res.errores, ruc: res.ruc });
      }
      setNacimiento(null);
      setCaducidad(null);
      setNoCaduca(false);
    });

  const centimos = aCentimos(monto);
  const nPlazo = Number(plazo);
  const plan = useMemo(() => {
    if (!(centimos >= 100 && centimos <= 1_000_000 && nPlazo >= PLAZO_MIN && nPlazo <= PLAZO_MAX && Number.isInteger(nPlazo) && fecha)) return null;
    return generarCronograma(centimos, nPlazo, fecha);
  }, [centimos, nPlazo, fecha]);

  const persona = consulta?.persona;
  const rucMostrar = consulta?.ruc ?? empresa?.ruc;
  const cupo = consulta?.cliente?.cupoDisponible;
  // El monto máximo es el cupo real del cliente (tope de S/ 10 000 sumando todas las agencias).
  const maxMonto = cupo !== undefined ? Math.min(10000, cupo / 100) : 10000;
  const excedeCupo = cupo !== undefined && monto.trim() !== "" && Number(monto) > maxMonto;
  const sinCupo = cupo !== undefined && cupo <= 0;
  const enLinea = consulta?.fuente === "reniec";
  // Validación previa (el servidor vuelve a validar): edad 18–80 y DNI vigente según el DNI físico.
  const avisosDni: string[] = [];
  if (persona && enLinea) {
    if (nacimiento) {
      const e = edad(nacimiento, hoy);
      if (e < EDAD_MIN) avisosDni.push(`Menor de edad: ${e} años (se presta desde los ${EDAD_MIN} años).`);
      if (noCaduca && e < EDAD_DNI_NO_CADUCA) avisosDni.push("Solo el DNI de mayores de 60 años no caduca.");
    }
    if (!noCaduca && caducidad && caducidad < hoy) avisosDni.push(`El DNI está CADUCADO (venció el ${formatoFecha(caducidad)}).`);
  }

  const puedeVerContrato = Boolean(plan && persona && consulta?.ok && fecha && (!esRuc20 || rucMostrar?.razonSocial));
  const verContrato = () => {
    if (!plan || !persona || !fecha) return;
    const direccion = String(new FormData(formRef.current ?? undefined).get("direccion") ?? "").trim();
    setContrato(armarContrato({
      codigo: null,
      fecha,
      agencia,
      direccionAgencia,
      asesor,
      emisor,
      cliente: esRuc20
        ? {
            tipo: "empresa",
            nombre: rucMostrar?.razonSocial ?? "",
            dni: null,
            ruc: rucMostrar?.numero ?? dni,
            domicilio: direccion || rucMostrar?.direccion || null,
            representante: { nombre: persona.nombreCompleto, dni: persona.dni, cargo: rucMostrar?.representanteCoincidente?.cargo ?? null },
          }
        : {
            tipo: "natural",
            nombre: persona.nombreCompleto,
            dni: persona.dni,
            ruc: esRuc10 ? dni : null,
            domicilio: direccion || null,
            representante: null,
          },
      capital: centimos,
      plazo: nPlazo,
      plan,
    }));
  };

  return (
    <form ref={formRef} onSubmit={(e) => { if (envioUnico(e)) setClaveEnviada(claveActual); }}>
      <div className="grid2">
        <div className="panel">
          <h2>1. Identificación del cliente</h2>
          <div className="fila">
            <div className="campo">
              <label htmlFor="tipo_documento">Tipo de documento</label>
              <select
                id="tipo_documento"
                name="tipo_documento"
                value={tipo}
                onChange={(e) => {
                  setTipo(e.target.value as "DNI" | "RUC" | "RUC20");
                  setDni("");
                  setDniRep("");
                  setEmpresa(null);
                  setConsulta(null);
                }}
              >
                <option value="DNI">DNI (peruano)</option>
                <option value="RUC">RUC 10 (persona natural)</option>
                <option value="RUC20">RUC 20 (empresa / representante legal)</option>
              </select>
              <small>Solo peruanos: DNI vigente, RUC 10 (persona natural) o RUC 20 (empresa, validando el DNI del propietario/representante legal). Carné de extranjería y pasaporte no se atienden.</small>
            </div>
            <div className="campo">
              <label htmlFor="dni">{esRuc20 ? "N.° de RUC 20" : esRuc10 ? "N.° de RUC 10" : "N.° de DNI"}</label>
              <input
                id="dni"
                name="documento"
                inputMode="numeric"
                maxLength={largoDoc}
                value={dni}
                onChange={(e) => {
                  const limpio = e.target.value.replace(/\D/g, "");
                  if (esRuc10 && limpio.startsWith("20")) setTipo("RUC20");
                  else if (esRuc20 && limpio.startsWith("10")) setTipo("RUC");
                  setDni(limpio);
                  setEmpresa(null);
                  setConsulta(null);
                }}
                placeholder={esRuc20 ? "11 dígitos (20…)" : esRuc10 ? "11 dígitos (10…)" : "8 dígitos"}
                disabled={!docAceptado}
              />
            </div>
            {esRuc20 ? (
              <button type="button" onClick={consultarEmpresa} disabled={dni.length !== 11 || consultandoEmpresa || consultando}>
                {consultandoEmpresa ? "Consultando…" : "Consultar empresa (SUNAT)"}
              </button>
            ) : (
              <button type="button" onClick={consultar} disabled={!docAceptado || dni.length !== largoDoc || consultando}>
                {consultando ? "Consultando…" : esRuc10 ? "Consultar SUNAT y RENIEC" : "Consultar RENIEC"}
              </button>
            )}
          </div>
          {esRuc20 && (
            <div className="fila" style={{ marginTop: 8 }}>
              <div className="campo">
                <label htmlFor="dni_representante">DNI del representante legal (validación de identidad en ventanilla)</label>
                <input
                  id="dni_representante"
                  name="dni_representante"
                  inputMode="numeric"
                  maxLength={8}
                  value={dniRep}
                  onChange={(e) => {
                    setDniRep(e.target.value.replace(/\D/g, ""));
                    setConsulta(null);
                  }}
                  placeholder="8 dígitos"
                />
                <small>Valida identidad y trazabilidad de quien actúa por la empresa (LGS arts. 12–13). No figura como deudor personal ni en la factura.</small>
              </div>
              <button
                type="button"
                onClick={consultar}
                disabled={dni.length !== 11 || dniRep.length !== 8 || consultando || consultandoEmpresa}
              >
                {consultando ? "Validando…" : "Validar identidad del representante"}
              </button>
            </div>
          )}
          <label className="check" style={{ marginTop: 6, fontSize: 12.5 }}>
            <input type="checkbox" checked={respaldo} onChange={(e) => { setRespaldo(e.target.checked); setEmpresa(null); setConsulta(null); }} />
            <span className="muted">Simular falla de la API RENIEC (usar el padrón local de respaldo, para la demostración)</span>
          </label>
          {consulta?.aviso && (
            <div className="alerta warn" data-testid="aviso-respaldo"><b>Padrón local de respaldo.</b> {consulta.aviso}</div>
          )}
          {esRuc && dni.length >= 2 && !dni.startsWith("10") && !dni.startsWith("20") && (
            <div className="alerta error" role="alert" data-testid="rechazo-ruc">
              <b>Serie de RUC no admitida.</b> Solo se atiende RUC serie 10 (persona natural) o serie 20 (empresa / persona jurídica).
            </div>
          )}
          {rucMostrar && rucMostrar.tipo === "10" && (
            <div className={`alerta ${rucMostrar.verificadoSunat ? "ok" : "warn"}`} data-testid="datos-ruc">
              <b>RUC {rucMostrar.numero}</b> → DNI <b>{rucMostrar.dni}</b>{" "}
              {rucMostrar.verificadoSunat
                ? <>· SUNAT: {rucMostrar.razonSocial}{rucMostrar.situacion ? ` (${rucMostrar.situacion})` : ""}</>
                : <>· {rucMostrar.aviso}</>}
              <div className="muted" style={{ marginTop: 4 }}>El cliente se unifica por su DNI: el RUC 10 comparte el mismo tope de S/ 10 000 y los mismos bloqueos.</div>
            </div>
          )}
          {rucMostrar && rucMostrar.tipo === "20" && (
            <div
              className={`alerta ${
                rucMostrar.verificadoSunat &&
                (!rucMostrar.estadoContribuyente || rucMostrar.estadoContribuyente === "ACTIVO") &&
                (!rucMostrar.condicionContribuyente || rucMostrar.condicionContribuyente === "HABIDO") &&
                (rucMostrar.representantes?.length ?? 0) > 0
                  ? "ok"
                  : "warn"
              }`}
              data-testid="datos-ruc"
              data-endpoint={rucMostrar.endpoint ?? ""}
              data-campos-api={rucMostrar.camposApi?.join(",") ?? ""}
            >
              <div>
                <b>Titular / Deudor (Empresa):</b>{" "}
                <b>RUC {rucMostrar.numero}</b>{" "}
                {rucMostrar.verificadoSunat
                  ? <>· <b>{rucMostrar.razonSocial}</b>{rucMostrar.situacion ? ` (${rucMostrar.situacion})` : ""}</>
                  : <>· {rucMostrar.aviso}</>}
              </div>
              {rucMostrar.tipoContribuyente && (
                <div className="muted" style={{ marginTop: 2 }}>
                  {rucMostrar.tipoContribuyente}{rucMostrar.actividadEconomica ? ` · ${rucMostrar.actividadEconomica}` : ""}
                </div>
              )}
              {rucMostrar.direccion && (
                <div className="muted" style={{ marginTop: 2 }}>
                  Domicilio fiscal (SUNAT): {rucMostrar.direccion}
                </div>
              )}
              {rucMostrar.representantes && rucMostrar.representantes.length > 0 && (
                <div style={{ marginTop: 6 }} data-testid="lista-representantes">
                  <b>Representante(s) legal(es) autorizado(s) en SUNAT:</b>
                  <ul style={{ margin: "4px 0 0 18px" }}>
                    {rucMostrar.representantes.map((rep) => {
                      const esMatch = rucMostrar.representanteCoincidente?.nombre === rep.nombre && rucMostrar.representanteCoincidente?.cargo === rep.cargo;
                      return (
                        <li key={`${rep.nombre}-${rep.cargo}`}>
                          <b>{rep.nombre}</b> — {rep.cargo}
                          {rep.dni ? <> · DNI {rep.dni}</> : null}
                          {rep.desde ? <> (desde {rep.desde})</> : null}
                          {esMatch && <> <span className="etiqueta e-vigente">Identidad verificada</span></>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {rucMostrar.representanteCoincidente && (
                <div style={{ marginTop: 6 }} data-testid="representante-verificado">
                  <b>Identidad del representante confirmada:</b> el DNI <b>{rucMostrar.dni}</b> corresponde a{" "}
                  <b>{rucMostrar.representanteCoincidente.nombre}</b> ({rucMostrar.representanteCoincidente.cargo}), quien actúa en representación de <b>{rucMostrar.razonSocial}</b>.
                </div>
              )}
              <div className="muted" style={{ marginTop: 4 }}>
                {rucMostrar.fuenteRepresentantes === "decolecta"
                  ? "Datos fiscales y representantes obtenidos de SUNAT (API Decolecta)."
                  : rucMostrar.fuenteRepresentantes === "sunat_publico"
                    ? "Datos fiscales: SUNAT (API Decolecta). Representantes legales: directorio público SUNAT (Decolecta no expone representantes ni su DNI)."
                    : "Datos fiscales: SUNAT (API Decolecta)."}
                {" "}El préstamo se registra a nombre de la <b>empresa</b> (tope de S/ 10 000 propio de la empresa) y los pagos emiten <b>Factura Electrónica (serie F)</b> a la empresa.
              </div>
            </div>
          )}
          {!consulta && empresa && empresa.errores.length > 0 && <Errores errores={empresa.errores} />}
          {consulta && !persona && <Errores errores={consulta.errores} />}
          {persona && (
            <>
              <div className="campo" style={{ marginTop: 12 }}>
                <label>
                  {esRuc20
                    ? `Identidad del representante legal según ${enLinea ? "RENIEC en línea" : "padrón local (respaldo)"} (trazabilidad, no es titular)`
                    : `Nombre completo según ${enLinea ? "RENIEC en línea" : "padrón local (respaldo)"} (no editable)`}{" "}
                  <span className={`etiqueta ${enLinea ? "e-vigente" : "e-amarillo"}`} data-testid="fuente-identidad">
                    {enLinea ? "RENIEC · Decolecta" : "Respaldo local"}
                  </span>
                </label>
                <div className="nombre-dni" data-testid="nombre-reniec">{persona.nombreCompleto}</div>
                <small>
                  {esRuc20
                    ? "Validación de identidad de quien firma en ventanilla por la empresa (LGS arts. 12–13). No figurará como adquirente en la factura electrónica."
                    : "El nombre se copia exacto de la fuente (tildes, Ñ y espacios) para que sea válido en la cobranza extrajudicial."}
                  {!enLinea && <> Nacimiento: {persona.nacimiento ? formatoFecha(persona.nacimiento) : "—"} · Caducidad del DNI: {persona.caducidad ? formatoFecha(persona.caducidad) : "no caduca"}.</>}
                </small>
              </div>
              {enLinea && (
                <div className="fila" style={{ marginTop: 6 }}>
                  <div className="campo">
                    <label htmlFor="fecha_nacimiento">Fecha de nacimiento (del DNI físico)</label>
                    <CampoFecha id="fecha_nacimiento" name="fecha_nacimiento" nacimiento required onCambio={setNacimiento} />
                    <small>Se presta desde los {EDAD_MIN} años (sin edad máxima)</small>
                  </div>
                  <div className="campo">
                    <label htmlFor="fecha_caducidad">Fecha de caducidad del DNI</label>
                    <CampoFecha id="fecha_caducidad" name="fecha_caducidad" required={!noCaduca} disabled={noCaduca} onCambio={setCaducidad} />
                    <label className="check" style={{ fontSize: 12.5 }}>
                      <input type="checkbox" name="no_caduca" checked={noCaduca} onChange={(e) => setNoCaduca(e.target.checked)} /> No caduca (mayor de 60)
                    </label>
                  </div>
                </div>
              )}
              {avisosDni.length > 0 && <Errores errores={avisosDni} />}
              {consulta.cliente && (
                <div className="alerta info">
                  Situación {esRuc20 ? "de la empresa" : "del cliente"}: <b>{ESTADO_CLIENTE[consulta.cliente.estado]}</b> · Capital prestado vigente:{" "}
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
              {consulta.discrepancia && (
                <div className="alerta error" role="alert" data-testid="alerta-discrepancia">
                  <b>Discrepancia de identidad (operación bloqueada):</b> el nombre devuelto por <b>RENIEC (Decolecta)</b> no coincide con el registrado en el <b>padrón local</b> para este DNI.
                  <ul>
                    <li><b>RENIEC (Decolecta):</b> {consulta.discrepancia.reniec}</li>
                    <li><b>Padrón local:</b> {consulta.discrepancia.padron}</li>
                  </ul>
                </div>
              )}
              <Errores errores={consulta.errores} />
              <label className="check" style={{ marginTop: 8 }}>
                <input type="checkbox" name="verificado" required />
                <span>
                  Verifiqué el <b>DNI físico</b> del {esRuc20 ? "representante legal que actúa por la empresa" : "cliente"}: la foto corresponde a la persona y el nombre coincide exactamente con el mostrado.
                </span>
              </label>
              <div className="fila" style={{ marginTop: 10 }}>
                <div className="campo">
                  <label htmlFor="telefono">Teléfono (opcional)</label>
                  <input id="telefono" name="telefono" inputMode="tel" maxLength={15} />
                </div>
                <div className="campo" style={{ flex: 1 }}>
                  <label htmlFor="direccion">{esRuc20 ? "Dirección fiscal (opcional, por defecto SUNAT)" : "Dirección (opcional)"}</label>
                  <input id="direccion" name="direccion" maxLength={150} defaultValue={esRuc20 ? rucMostrar?.direccion ?? "" : ""} />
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
              <input id="monto" name="monto" type="number" step="0.01" min="1" max={maxMonto} required value={monto} onChange={(e) => { if (!/\.\d{3,}$/.test(e.target.value)) setMonto(e.target.value); }} />
              <small>Máx. {cupo !== undefined ? `${soles(Math.min(1_000_000, cupo))} (cupo del cliente)` : "S/ 10 000"}</small>
              {sinCupo && <div className="alerta error" role="alert" data-testid="sin-cupo">El cliente no tiene cupo: ya suma S/ 10 000 de capital vigente entre todas las agencias.</div>}
              {excedeCupo && !sinCupo && <div className="alerta error" role="alert" data-testid="excede-cupo">El monto supera el cupo disponible del cliente ({soles(cupo!)}).</div>}
            </div>
            <div className="campo">
              <label htmlFor="plazo">Plazo (meses)</label>
              <input id="plazo" name="plazo" type="number" min={PLAZO_MIN} max={PLAZO_MAX} step="1" required value={plazo} onChange={(e) => setPlazo(e.target.value)} />
              <small>De 1 a 60 meses</small>
            </div>
            <div className="campo">
              <label htmlFor="fecha">Fecha del préstamo</label>
              <CampoFecha id="fecha" name="fecha" valor={hoy} required onCambio={setFecha} />
              <small>dd/mm/aaaa · no posterior a hoy</small>
            </div>
            <div className="campo">
              <label htmlFor="agencia">Agencia (desembolso)</label>
              <input id="agencia" readOnly value={agencia} />
              <small>Efectivo en caja: {soles(efectivoCaja)}</small>
            </div>
          </div>
          <p className="muted">
            TEA 30 % → tasa efectiva de 30 días: <b>{(TASA_PERIODO * 100).toFixed(4)} %</b>. Cuota fija (método francés). Sin comisiones ni seguros.
          </p>
          {plan && (
            <div className="alerta info">
              <b>{describirCuotas(plan)}</b> · Total a pagar{" "}
              <b>{soles(plan.reduce((s, c) => s + c.cuota, 0))}</b> · Intereses {soles(plan.reduce((s, c) => s + c.interes, 0))}{" "}
              · TCEA <b>{(calcularTcea(aCentimos(monto), plan) * 100).toFixed(2)} %</b>
            </div>
          )}
          <div className="fila" style={{ marginBottom: 8 }}>
            <button type="button" className="sec" onClick={verContrato} disabled={!puedeVerContrato} data-testid="boton-ver-contrato"
              title={puedeVerContrato ? "Muestra el contrato completo tal como quedaría" : "Primero identifique al cliente e ingrese monto y plazo"}>
              Ver contrato
            </button>
            {!puedeVerContrato && <small className="muted">Identifique al cliente e ingrese monto y plazo para ver el contrato.</small>}
          </div>
          {claveEnviada === claveActual && <Errores errores={estado.errores} />}
          <button type="submit" disabled={enviando || !docAceptado || !persona || !consulta?.ok || avisosDni.length > 0 || sinCupo || excedeCupo}>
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
      {contrato && typeof document !== "undefined" && createPortal(
        <div className="modal-contrato" role="dialog" aria-modal="true" aria-label="Vista previa del contrato">
          <div className="acciones-doc">
            <BotonImprimir />
            <button type="button" className="sec" onClick={() => setContrato(null)}>Cerrar vista previa</button>
          </div>
          <Contrato c={contrato} />
        </div>,
        document.body,
      )}
    </form>
  );
}
