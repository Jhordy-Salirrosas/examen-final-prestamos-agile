import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatoFecha, sumarDias } from "@/lib/fechas";
import { describirCuotas, ETIQUETA_ESTADO, resumirCliente, soles, TASA_PERIODO } from "@/lib/negocio";
import { cargarPrestamos, type PrestamoCompleto } from "@/lib/repositorio";
import { sesionLectura } from "@/lib/sesion";
import { Badges } from "../../componentes/ui";
import FormPago from "./FormPago";
import { cuentaEmpresa } from "@/lib/cuentaEmpresa";
import { ETIQUETA_MEDIO } from "@/lib/negocio";

const SITUACION: Record<string, string> = { pagada: "Pagada", parcial: "Pago parcial", pendiente: "Pendiente", vencida: "Vencida" };
const MEDIO = ETIQUETA_MEDIO;

export default async function DetallePrestamo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ nuevo?: string; mp?: string; msg?: string; reintentar?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const s = await sesionLectura();
  const esGerente = s.usuario.rol === "gerente";
  const sql = db();
  const [p] = await cargarPrestamos(sql, s.hoy, { prestamoId: Number(id) });
  if (!p) notFound();
  const delCliente = await cargarPrestamos(sql, s.hoy, { clienteId: p.cliente.id });
  const cliente = resumirCliente(delCliente);
  const ev = p.ev;
  const totalCuotas = p.plan.reduce((a, c) => a + c.cuota, 0);
  const pagadoCuotas = ev.cuotas.reduce((a, c) => a + c.pagado, 0);
  const pct = (v: number) => (totalCuotas ? (v / totalCuotas) * 100 : 0);
  const cuotasPagadas = ev.cuotas.filter((c) => c.situacion === "pagada").length;
  const eventos = lineaDeTiempo(p, s.hoy);
  const interagencia = !esGerente && p.agenciaId !== s.usuario.agencia_id;
  const volver = esGerente ? "/gerente" : interagencia ? "/consulta" : "/";

  return (
    <>
      {sp.nuevo && (
        <div className="alerta ok">
          Préstamo registrado. Imprima el <Link href={`/prestamos/${p.id}/contrato`}>contrato</Link> para la firma y entregue al cliente su <Link href={`/prestamos/${p.id}/cronograma`}>cronograma de pagos</Link>.
        </div>
      )}
      {interagencia && (
        <div className="alerta info" data-testid="banner-interagencia">
          <b>Préstamo de la agencia {p.agencia}</b> (consulta para cobro interagencia). Puede registrar el pago: entra a la caja de la
          agencia {s.usuario.agencia} y el comprobante sale con su serie.
        </div>
      )}
      {esGerente && <div className="alerta info">Vista de solo lectura (gerencia).</div>}
      <div className="encabezado">
        <div>
          <h1>Préstamo {p.codigo}</h1>
          <div className="fila" style={{ gap: 10, alignItems: "center" }}>
            <Badges ev={ev} />
            <span className="muted">{p.cliente.nombre} · {p.cliente.tipoDocumento} {p.cliente.documento} · Agencia {p.agencia}</span>
          </div>
        </div>
        <div className="fila">
          <Link className="boton" href={`/prestamos/${p.id}/contrato`} data-testid="ver-contrato">Contrato</Link>
          <Link className="boton sec" href={`/prestamos/${p.id}/cronograma`}>Cronograma para el cliente</Link>
          <Link className="boton sec" href={volver}>Volver</Link>
        </div>
      </div>

      <div className="grid2">
        <div className="panel">
          <h2>{p.cliente.tipo === "empresa" ? "Titular / Deudor (Empresa)" : "Cliente"}</h2>
          <dl className="dl">
            {p.cliente.tipo === "empresa" ? (
              <>
                <dt>Razón social (SUNAT)</dt><dd>{p.cliente.nombre}</dd>
                <dt>RUC</dt><dd>{p.cliente.ruc}</dd>
                {p.cliente.direccion && <><dt>Domicilio fiscal</dt><dd>{p.cliente.direccion}</dd></>}
                {p.cliente.representante && (
                  <>
                    <dt>Representante legal (trazabilidad / firma)</dt>
                    <dd>
                      {p.cliente.representante.nombre} · DNI {p.cliente.representante.dni}
                      {p.cliente.representante.cargo ? ` (${p.cliente.representante.cargo})` : ""}
                      <span className="mini" style={{ display: "block" }}>Actúa en representación de la empresa (LGS arts. 12–13). No es deudor personal ni figura como adquirente en la factura electrónica.</span>
                    </dd>
                  </>
                )}
                <dt>Comprobante de pagos</dt><dd>Factura Electrónica (serie F) a la empresa</dd>
              </>
            ) : (
              <>
                <dt>Nombre (RENIEC)</dt><dd>{p.cliente.nombre}</dd>
                <dt>DNI</dt><dd>{p.cliente.dni}</dd>
              </>
            )}
            <dt>Situación</dt>
            <dd>
              {cliente.estado === "moroso" ? <span className="etiqueta e-moroso">Moroso</span>
                : cliente.estado === "extrajudicial" ? <span className="etiqueta e-extrajudicial">Judicial</span>
                : <span className="etiqueta e-al_dia">Al día</span>}
            </dd>
            <dt>Capital prestado vigente</dt><dd>{soles(cliente.capitalVigente)} · cupo disponible {soles(cliente.cupoDisponible)}<span className="mini" style={{ display: "block" }}>El tope de S/ 10 000 suma el capital desembolsado de todos sus préstamos no cancelados (no el saldo pendiente).</span></dd>
            <dt>Otros préstamos</dt>
            <dd>
              {delCliente.filter((x) => x.id !== p.id).map((x) => (
                <span key={x.id}><Link href={`/prestamos/${x.id}`}>{x.codigo}</Link> ({x.agencia}, {ETIQUETA_ESTADO[x.ev.estado]}) </span>
              ))}
              {delCliente.length === 1 && "—"}
            </dd>
          </dl>
        </div>
        <div className="panel">
          <h2>Condiciones</h2>
          <dl className="dl">
            <dt>Agencia</dt><dd>{p.agencia} · {p.asesor}</dd>
            <dt>Desembolso</dt><dd>{formatoFecha(p.fecha)} · {soles(p.capital)}</dd>
            <dt>Plazo</dt><dd>{p.plazo} mes(es) · {describirCuotas(p.plan)}, cada 30 días</dd>
            <dt>Tasa</dt><dd>TEA 30 % ({(TASA_PERIODO * 100).toFixed(4)} % cada 30 días) · mora 1 % diario sobre lo atrasado</dd>
            <dt>Total del cronograma</dt><dd>{soles(totalCuotas)}</dd>
          </dl>
        </div>
      </div>

      <div className="panel">
        <h2>Avance de pago</h2>
        <div className="progreso" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct(pagadoCuotas))} aria-label="Avance de pago del cronograma">
          <span className="pagado" style={{ width: `${pct(pagadoCuotas)}%` }} title={`Pagado ${soles(pagadoCuotas)}`} />
          <span className="vencido" style={{ width: `${pct(ev.deudaVencida)}%` }} title={`Vencido sin pagar ${soles(ev.deudaVencida)}`} />
        </div>
        <div className="progreso-leyenda">
          <span><i className="muestra m-verde" />Pagado <b>{soles(pagadoCuotas)}</b> de {soles(totalCuotas)} (<b data-testid="avance">{Math.round(pct(pagadoCuotas))} %</b>) · {cuotasPagadas} de {p.plazo} cuotas</span>
          {ev.deudaVencida > 0 && <span><i className="muestra m-rojo" />Vencido sin pagar <b>{soles(ev.deudaVencida)}</b></span>}
          <span>Por pagar del cronograma <b>{soles(ev.saldoCuotas)}</b></span>
        </div>

        <div className="tarjetas" style={{ marginTop: 16 }}>
          <div className="tarjeta"><div className="t">Pagado</div><div className="v">{soles(ev.totalPagado)}</div><div className="s">{ev.totalRedondeo > 0 ? `+ redondeo a favor del cliente ${soles(ev.totalRedondeo)}` : "dinero recibido"}</div></div>
          <div className={`tarjeta ${ev.deudaVencida ? "rojo" : ""}`}><div className="t">Cuotas vencidas</div><div className="v">{soles(ev.deudaVencida)}</div><div className="s">{ev.deudaVencida > 0 && ev.proximaCuota ? `${ev.cuotas.filter((c) => c.situacion === "vencida").length} cuota(s) · ${ev.diasAtraso} días desde la cuota ${ev.proximaCuota.numero} (vence ${formatoFecha(ev.proximaCuota.vencimiento)})` : "al día"}</div></div>
          <div className="tarjeta"><div className="t">Capital pendiente</div><div className="v">{soles(ev.capitalPendiente)}</div><div className="s">de {soles(p.capital)} prestados</div></div>
          <div className="tarjeta"><div className="t">Interés pendiente</div><div className="v">{soles(ev.interesPendiente)}</div><div className="s">compensatorio TEA 30 %</div></div>
          <div className="tarjeta" style={{ background: "#eef3fb", borderColor: "#bcd0f0" }}><div className="t">Deuda total (para cancelar hoy)</div><div className="v">{soles(ev.totalCancelar)}</div><div className="s">capital + interés{ev.moraPendiente > 0 ? ` + mora ${soles(ev.moraPendiente)}` : ""}</div></div>
        </div>
        {ev.estado === "moroso" && ev.diasParaExtrajudicial !== null && (
          <div className={`alerta ${ev.diasParaExtrajudicial <= 30 ? "error" : "info"}`} data-testid="aviso-extrajudicial">
            {ev.diasParaExtrajudicial === 0 ? "Hoy" : <>Faltan <b>{ev.diasParaExtrajudicial} día(s)</b></>} para que pase a <b>cobranza extrajudicial</b>{" "}
            (el {formatoFecha(sumarDias(s.hoy, ev.diasParaExtrajudicial))}): un año moroso sin ningún abono. Cualquier abono reinicia el conteo.
          </div>
        )}
        {ev.estado === "extrajudicial" && (
          <div className="alerta error">
            Préstamo en <b>cobranza extrajudicial</b> desde el {formatoFecha(ev.extrajudicialDesde!)}: un año de morosidad sin ningún abono.
            La cobranza la realiza la firma de abogados; el cliente no puede recibir nuevos préstamos.
          </div>
        )}
      </div>

      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 3fr) minmax(320px, 2fr)" }}>
        <div className="panel">
          <h2>Cronograma y estado de cuotas</h2>
          <div className="tabla-marco"><div className="tabla-scroll">
            <table>
              <thead>
                <tr><th>N.°</th><th>Vence</th><th className="num">Cuota</th><th className="num">Interés</th><th className="num">Capital</th><th className="num">Pagado</th><th className="num">Pendiente</th><th>Situación</th></tr>
              </thead>
              <tbody>
                {ev.cuotas.map((c) => (
                  <tr key={c.numero} className={c.situacion === "vencida" ? "c-rojo" : c.situacion === "pagada" ? "c-negro" : c.vencimiento === s.hoy ? "c-amarillo" : ""}>
                    <td>{c.numero}</td>
                    <td>{formatoFecha(c.vencimiento)}</td>
                    <td className="num">{soles(c.cuota)}</td>
                    <td className="num">{soles(c.interes)}</td>
                    <td className="num">{soles(c.amortizacion)}</td>
                    <td className="num">{c.pagado ? soles(c.pagado) : "—"}</td>
                    <td className="num">{c.pendiente ? soles(c.pendiente) : "—"}</td>
                    <td>{SITUACION[c.situacion]}{c.diasAtraso > 0 && ` (${c.diasAtraso} d)`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div></div>
        </div>
        <div>
          <div className="panel">
            <h2>Registrar pago</h2>
            {esGerente ? (
              <p className="muted">El gerente tiene acceso de solo lectura: los pagos los registra el asesor con la caja abierta.</p>
            ) : (
              <FormPago
                prestamoId={p.id}
                plan={p.plan}
                pagos={p.pagos.map((x) => ({ id: x.id, fecha: x.fecha, monto: x.monto, redondeo: x.redondeo }))}
                hoy={s.hoy}
                agenciaCobra={s.cajaAbierta && s.usuario.agencia_id ? { id: s.usuario.agencia_id, nombre: s.usuario.agencia ?? "" } : null}
                agenciaPrestamo={p.agencia}
                cuenta={cuentaEmpresa()}
              />
            )}
          </div>
          <div className="panel">
            <h2>Línea de tiempo de pagos</h2>
            <ol className="linea-tiempo" data-testid="linea-tiempo">
              {eventos.map((e, i) => (
                <li key={i} className={e.tipo}>
                  <div className="f">{formatoFecha(e.fecha)}</div>
                  <div className="d">{e.titulo}</div>
                  {e.texto && <div className="x">{e.texto}</div>}
                  {e.pagoId && <div className="x"><Link href={`/comprobantes/${e.pagoId}`}>Ver comprobante {e.comprobante}</Link></div>}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </>
  );
}

interface Evento { fecha: string; tipo: string; titulo: string; texto?: string; pagoId?: number; comprobante?: string; orden: number }

/** Desembolso, pagos (con su aplicación), paso a moroso, extrajudicial, hoy y próximo vencimiento. */
function lineaDeTiempo(p: PrestamoCompleto, hoy: string): Evento[] {
  const ev = p.ev;
  const e: Evento[] = [{ fecha: p.fecha, tipo: "", titulo: `Desembolso de ${soles(p.capital)}`, texto: `${describirCuotas(p.plan)} · Agencia ${p.agencia} · ${p.asesor}`, orden: 0 }];
  for (const g of p.pagos) {
    if (g.fecha > hoy) continue;
    const ap = ev.aplicaciones.get(g.id);
    const partes = [
      ...(ap?.cuotas ?? []).map((c) => `cuota ${c.numero}${c.completa ? "" : " (parcial)"} ${soles(c.monto)}`),
      ap && ap.redondeo > 0 ? `incluye redondeo a favor del cliente ${soles(ap.redondeo)}` : null,
    ].filter(Boolean);
    e.push({
      fecha: g.fecha,
      tipo: "pago",
      titulo: `Pago de ${soles(g.monto)} · ${MEDIO[g.medio]}${g.nro_operacion ? ` (op. ${g.nro_operacion})` : ""}`,
      texto: `Agencia ${g.agencia}${g.agencia_id !== p.agenciaId ? " (otra agencia)" : ""} · aplicado a: ${partes.join(", ") || "—"}`,
      pagoId: g.id,
      comprobante: g.comprobante,
      orden: 1,
    });
  }
  const vencida = ev.cuotas.find((c) => c.situacion === "vencida");
  if (vencida) {
    e.push({ fecha: sumarDias(vencida.vencimiento, 1), tipo: "alerta-t", titulo: `Pasa a moroso: cuota ${vencida.numero} sin pagar`, texto: `Corre mora de 1 % diario sobre lo atrasado. No puede recibir otro préstamo hasta ponerse al día.`, orden: 2 });
  }
  if (ev.extrajudicialDesde) {
    e.push({ fecha: ev.extrajudicialDesde, tipo: "extra", titulo: "Pasa a cobranza extrajudicial", texto: "Un año moroso sin ningún abono: la cobranza pasa a la firma de abogados.", orden: 3 });
  }
  e.push({ fecha: hoy, tipo: "hoy", titulo: `Hoy: ${ETIQUETA_ESTADO[ev.estado]}`, texto: ev.estado === "pagado" ? "Préstamo cancelado." : `Deuda total ${soles(ev.totalCancelar)}`, orden: 4 });
  if (ev.estado === "moroso" && ev.diasParaExtrajudicial !== null) {
    e.push({ fecha: sumarDias(hoy, ev.diasParaExtrajudicial), tipo: "futuro", titulo: "Pasaría a cobranza extrajudicial si no abona", orden: 5 });
  } else if (ev.estado === "vigente" && ev.proximaCuota && ev.proximaCuota.vencimiento > hoy) {
    e.push({ fecha: ev.proximaCuota.vencimiento, tipo: "futuro", titulo: `Próximo vencimiento: cuota ${ev.proximaCuota.numero}`, texto: soles(ev.proximaCuota.pendiente), orden: 5 });
  }
  return e.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.orden - b.orden);
}
