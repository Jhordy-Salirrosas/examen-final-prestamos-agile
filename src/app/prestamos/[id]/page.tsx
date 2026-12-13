import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatoFecha, sumarDias } from "@/lib/fechas";
import { ETIQUETA_ESTADO, MORA_DIARIA, resumirCliente, soles, TASA_PERIODO } from "@/lib/negocio";
import { cargarPrestamos, listarAgencias, type PrestamoCompleto } from "@/lib/repositorio";
import { sesionLectura } from "@/lib/sesion";
import { Badges } from "../../componentes/ui";
import FormPago from "./FormPago";

const SITUACION: Record<string, string> = { pagada: "Pagada", parcial: "Pago parcial", pendiente: "Pendiente", vencida: "Vencida" };
const MEDIO: Record<string, string> = { efectivo: "Efectivo", yape: "Yape", transferencia: "Transferencia" };

export default async function DetallePrestamo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ nuevo?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const s = await sesionLectura();
  const esGerente = s.usuario.rol === "gerente";
  const sql = db();
  const [p] = await cargarPrestamos(sql, s.hoy, { prestamoId: Number(id) });
  if (!p) notFound();
  const [delCliente, agencias] = await Promise.all([cargarPrestamos(sql, s.hoy, { clienteId: p.cliente.id }), listarAgencias(sql)]);
  const cliente = resumirCliente(delCliente);
  const ev = p.ev;
  const totalCuotas = p.plan.reduce((a, c) => a + c.cuota, 0);
  const pagadoCuotas = ev.cuotas.reduce((a, c) => a + c.pagado, 0);
  const pct = (v: number) => (totalCuotas ? (v / totalCuotas) * 100 : 0);
  const cuotasPagadas = ev.cuotas.filter((c) => c.situacion === "pagada").length;
  const eventos = lineaDeTiempo(p, s.hoy);
  const interagencia = !esGerente && p.agenciaId !== s.usuario.agencia_id;
  const volver = esGerente ? "/gerente" : interagencia ? "/consulta" : "/";
  const moraDiaria = ev.deudaVencida > 0 && !ev.moraDetenidaHasta && ev.estado === "moroso" ? Math.round(ev.deudaVencida * MORA_DIARIA) : 0;

  return (
    <>
      {sp.nuevo && (
        <div className="alerta ok">
          Préstamo registrado. Entregue al cliente su <Link href={`/prestamos/${p.id}/cronograma`}>cronograma de pagos</Link>.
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
            <span className="muted">{p.cliente.nombre} · DNI {p.cliente.dni} · Agencia {p.agencia}</span>
          </div>
        </div>
        <div className="fila">
          <Link className="boton" href={`/prestamos/${p.id}/cronograma`}>Cronograma para el cliente</Link>
          <Link className="boton sec" href={volver}>Volver</Link>
        </div>
      </div>

      <div className="grid2">
        <div className="panel">
          <h2>Cliente</h2>
          <dl className="dl">
            <dt>Nombre (RENIEC)</dt><dd>{p.cliente.nombre}</dd>
            <dt>DNI</dt><dd>{p.cliente.dni}</dd>
            <dt>Situación</dt>
            <dd>
              {cliente.estado === "moroso" ? <span className="etiqueta e-moroso">Moroso</span>
                : cliente.estado === "extrajudicial" ? <span className="etiqueta e-extrajudicial">Judicial</span>
                : <span className="etiqueta e-al_dia">Al día</span>}
            </dd>
            <dt>Capital vigente</dt><dd>{soles(cliente.capitalVigente)} (cupo disponible {soles(cliente.cupoDisponible)})</dd>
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
            <dt>Plazo</dt><dd>{p.plazo} mes(es) · cuota {soles(p.cuotaFija)} cada 30 días</dd>
            <dt>Tasa</dt><dd>TEA 30 % ({(TASA_PERIODO * 100).toFixed(4)} % cada 30 días) · mora {MORA_DIARIA * 100} % diario</dd>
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
          <div className="tarjeta"><div className="t">Pagado</div><div className="v">{soles(ev.totalPagado)}</div><div className="s">incluye mora cobrada {soles(ev.moraPagada)}</div></div>
          <div className={`tarjeta ${ev.deudaVencida ? "rojo" : ""}`}><div className="t">Cuotas vencidas</div><div className="v">{soles(ev.deudaVencida)}</div><div className="s">{ev.diasAtraso} días de atraso</div></div>
          <div className="tarjeta"><div className="t">Capital pendiente</div><div className="v">{soles(ev.capitalPendiente)}</div><div className="s">de {soles(p.capital)} prestados</div></div>
          <div className="tarjeta"><div className="t">Interés pendiente</div><div className="v">{soles(ev.interesPendiente)}</div><div className="s">compensatorio TEA 30 %</div></div>
          <div className={`tarjeta ${ev.moraPendiente ? "rojo" : ""}`}><div className="t">Mora pendiente</div><div className="v">{soles(ev.moraPendiente)}</div><div className="s">{moraDiaria > 0 ? `corre ${soles(moraDiaria)} por día` : ev.moraDetenidaHasta ? "detenida este mes" : "sin mora"}</div></div>
          <div className="tarjeta" style={{ background: "#eef3fb", borderColor: "#bcd0f0" }}><div className="t">Deuda total (para cancelar hoy)</div><div className="v">{soles(ev.totalCancelar)}</div><div className="s">capital + interés + mora</div></div>
        </div>
        {ev.estado === "moroso" && ev.diasParaExtrajudicial !== null && (
          <div className={`alerta ${ev.diasParaExtrajudicial <= 30 ? "error" : "info"}`} data-testid="aviso-extrajudicial">
            {ev.diasParaExtrajudicial === 0 ? "Hoy" : <>Faltan <b>{ev.diasParaExtrajudicial} día(s)</b></>} para que pase a <b>Proceso judicial</b>{" "}
            (el {formatoFecha(sumarDias(s.hoy, ev.diasParaExtrajudicial))}): un año moroso sin ningún abono. Cualquier abono reinicia el conteo.
          </div>
        )}
        {ev.moraDetenidaHasta && (
          <div className="alerta warn">
            El cliente amortizó una parte de la deuda atrasada: la mora está <b>detenida hasta el {formatoFecha(ev.moraDetenidaHasta)}</b> (fin de mes).
            Desde el día siguiente vuelve a correr el 1 % diario sobre el saldo atrasado.
          </div>
        )}
        {ev.estado === "extrajudicial" && (
          <div className="alerta error">
            Préstamo en <b>Proceso judicial</b> desde el {formatoFecha(ev.extrajudicialDesde!)}: un año de morosidad sin ningún abono.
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
                pagos={p.pagos.map((x) => ({ id: x.id, fecha: x.fecha, monto: x.monto }))}
                hoy={s.hoy}
                agencias={agencias}
                cajasAbiertas={s.cajaAbierta && s.caja ? [s.caja.agencia_id] : []}
                agenciaPrestamo={p.agencia}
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

/** Desembolso, pagos (con su aplicación), caída en mora, extrajudicial, hoy y próximo vencimiento. */
function lineaDeTiempo(p: PrestamoCompleto, hoy: string): Evento[] {
  const ev = p.ev;
  const e: Evento[] = [{ fecha: p.fecha, tipo: "", titulo: `Desembolso de ${soles(p.capital)}`, texto: `${p.plazo} cuotas de ${soles(p.cuotaFija)} · Agencia ${p.agencia} · ${p.asesor}`, orden: 0 }];
  for (const g of p.pagos) {
    if (g.fecha > hoy) continue;
    const ap = ev.aplicaciones.get(g.id);
    const partes = [
      ap && ap.mora > 0 ? `mora ${soles(ap.mora)}` : null,
      ...(ap?.cuotas ?? []).map((c) => `cuota ${c.numero}${c.completa ? "" : " (parcial)"} ${soles(c.monto)}`),
    ].filter(Boolean);
    e.push({
      fecha: g.fecha,
      tipo: "pago",
      titulo: `Pago de ${soles(g.monto)} · ${MEDIO[g.medio]}${g.nro_operacion ? ` (op. ${g.nro_operacion})` : ""}`,
      texto: `Agencia ${g.agencia}${g.agencia_id !== p.agenciaId ? " (otra agencia)" : ""} · aplicado a: ${partes.join(", ") || "—"}${ap?.moraDetenidaHasta ? ` · mora detenida hasta el ${formatoFecha(ap.moraDetenidaHasta)}` : ""}`,
      pagoId: g.id,
      comprobante: g.comprobante,
      orden: 1,
    });
  }
  const vencida = ev.cuotas.find((c) => c.situacion === "vencida");
  if (vencida) {
    e.push({ fecha: sumarDias(vencida.vencimiento, 1), tipo: "alerta-t", titulo: `Cae en mora: cuota ${vencida.numero} sin pagar`, texto: `Desde aquí corre 1 % diario sobre la deuda vencida.`, orden: 2 });
  }
  if (ev.extrajudicialDesde) {
    e.push({ fecha: ev.extrajudicialDesde, tipo: "extra", titulo: "Pasa a Proceso judicial", texto: "Un año moroso sin ningún abono: la cobranza pasa a la firma de abogados.", orden: 3 });
  }
  e.push({ fecha: hoy, tipo: "hoy", titulo: `Hoy: ${ETIQUETA_ESTADO[ev.estado]}`, texto: ev.estado === "pagado" ? "Préstamo cancelado." : `Deuda total ${soles(ev.totalCancelar)}`, orden: 4 });
  if (ev.estado === "moroso" && ev.diasParaExtrajudicial !== null) {
    e.push({ fecha: sumarDias(hoy, ev.diasParaExtrajudicial), tipo: "futuro", titulo: "Pasaría a proceso judicial si no abona", orden: 5 });
  } else if (ev.estado === "vigente" && ev.proximaCuota && ev.proximaCuota.vencimiento > hoy) {
    e.push({ fecha: ev.proximaCuota.vencimiento, tipo: "futuro", titulo: `Próximo vencimiento: cuota ${ev.proximaCuota.numero}`, texto: soles(ev.proximaCuota.pendiente), orden: 5 });
  }
  return e.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.orden - b.orden);
}
