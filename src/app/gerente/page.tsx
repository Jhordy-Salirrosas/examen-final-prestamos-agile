import Link from "next/link";
import { db } from "@/lib/db";
import { formatoFecha, mismoMes, nombreMes } from "@/lib/fechas";
import { soles } from "@/lib/negocio";
import { carteraPorAgencia } from "@/lib/indicadores";
import { cargarPrestamos, listarAgencias } from "@/lib/repositorio";
import { agenciaFiltrada, sesionGerente } from "@/lib/sesion";
import FiltroAgencia from "../componentes/FiltroAgencia";
import { BarrasAgrupadas, BarrasApiladas, fmtSoles } from "../componentes/graficos";
import { COLOR } from "../componentes/colores";
import BotonImprimir from "../componentes/BotonImprimir";
import BotonCsv from "../componentes/BotonCsv";

export default async function PanelGerente({ searchParams }: { searchParams: Promise<{ reinicio?: string }> }) {
  const sp = await searchParams;
  const s = await sesionGerente();
  const filtro = await agenciaFiltrada(undefined);
  const sql = db();
  const [prestamos, agencias] = await Promise.all([cargarPrestamos(sql, s.hoy), listarAgencias(sql)]);
  const pagos = prestamos.flatMap((p) => p.pagos.filter((g) => g.fecha <= s.hoy));

  const filas = agencias.map((a) => {
    const propios = prestamos.filter((p) => p.agenciaId === a.id);
    const activos = propios.filter((p) => p.ev.estado === "vigente" || p.ev.estado === "moroso");
    const ingresos = pagos.filter((g) => g.agencia_id === a.id);
    const morosos = propios.filter((p) => p.ev.estado === "moroso");
    return {
      agencia: a,
      activos: activos.length,
      capitalActivo: activos.reduce((t, p) => t + p.ev.capitalPendiente, 0),
      morosos,
      montoMoroso: morosos.reduce((t, p) => t + p.ev.deudaVencida + p.ev.moraPendiente, 0),
      extrajudiciales: propios.filter((p) => p.ev.estado === "extrajudicial"),
      pagados: propios.filter((p) => p.ev.estado === "pagado").length,
      ingresosMes: ingresos.filter((g) => mismoMes(g.fecha, s.hoy)).reduce((t, g) => t + g.monto, 0),
      ingresosTotal: ingresos.reduce((t, g) => t + g.monto, 0),
    };
  });
  // KPIs y listas según el filtro de agencia; el comparativo y los gráficos muestran siempre las 5 agencias.
  const vista = filtro ? filas.filter((f) => f.agencia.id === filtro) : filas;
  const nombreFiltro = filtro ? agencias.find((a) => a.id === filtro)?.nombre : null;
  const sum = (f: (x: (typeof filas)[number]) => number) => vista.reduce((t, x) => t + f(x), 0);
  const tot = {
    activos: sum((f) => f.activos),
    capitalActivo: sum((f) => f.capitalActivo),
    morosos: sum((f) => f.morosos.length),
    montoMoroso: sum((f) => f.montoMoroso),
    extrajudiciales: sum((f) => f.extrajudiciales.length),
    pagados: sum((f) => f.pagados),
    ingresosMes: sum((f) => f.ingresosMes),
    ingresosTotal: sum((f) => f.ingresosTotal),
  };
  const extra = vista.flatMap((f) => f.extrajudiciales);
  const morosos = vista.flatMap((f) => f.morosos).sort((a, b) => b.ev.diasAtraso - a.ev.diasAtraso);
  const mejorIngreso = [...vista].sort((a, b) => b.ingresosMes - a.ingresosMes)[0];
  const tasaMora = tot.activos ? Math.round((tot.morosos / tot.activos) * 100) : 0;

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Panel gerencial {nombreFiltro ? `· Agencia ${nombreFiltro}` : "por agencia"}</h1>
          <p className="subtitulo">
            Comparativo de las 5 agencias al {formatoFecha(s.hoy)} (solo lectura). Ingresos = pagos recibidos en cada agencia (aunque el préstamo sea de otra).
          </p>
        </div>
        <div className="fila no-imprimir">
          <FiltroAgencia agencias={agencias} actual={filtro} volver="/gerente" />
          <BotonImprimir texto="Imprimir panel" />
        </div>
      </div>
      {sp.reinicio === "ok" && <div className="alerta ok">Datos de demostración reiniciados en Supabase.</div>}

      <section className="kpis">
        <div className="kpi azul"><div className="t"><i className="punto" />Préstamos activos</div><div className="v">{tot.activos}</div><div className="s">Cartera <b>{soles(tot.capitalActivo)}</b></div></div>
        <div className="kpi rojo"><div className="t"><i className="punto" />Morosos</div><div className="v">{tot.morosos}</div><div className="s"><b>{tasaMora} %</b> de los activos · {soles(tot.montoMoroso)}</div></div>
        <div className="kpi morado"><div className="t"><i className="punto" />Extrajudiciales</div><div className="v">{tot.extrajudiciales}</div><div className="s">Derivados a la firma de abogados</div></div>
        <div className="kpi verde"><div className="t"><i className="punto" />Ingresos {nombreMes(s.hoy)}</div><div className="v">{soles(tot.ingresosMes)}</div><div className="s">{filtro ? <>Agencia <b>{nombreFiltro}</b></> : <>Mayor: <b>{mejorIngreso?.agencia.nombre}</b></>}</div></div>
        <div className="kpi negro"><div className="t"><i className="punto" />Ingresos acumulados</div><div className="v">{soles(tot.ingresosTotal)}</div><div className="s">Pagos recibidos desde el inicio</div></div>
      </section>

      <section className="grid3 graficos separado">
        <div className="panel">
          <h2>Cartera por agencia</h2>
          <p className="nota">Capital pendiente según situación del préstamo.</p>
          <BarrasApiladas
            titulo="Cartera por agencia"
            series={[
              { nombre: "Al día", color: COLOR.alDia },
              { nombre: "Moroso", color: COLOR.rojo },
              { nombre: "Extrajudicial", color: COLOR.morado },
            ]}
            filas={carteraPorAgencia(prestamos, agencias.map((a) => a.id)).map((c) => ({
              etiqueta: agencias.find((a) => a.id === c.agenciaId)!.nombre,
              valores: [c.alDia, c.enMora, c.extrajudicial],
            }))}
          />
        </div>
        <div className="panel">
          <h2>Activos, morosos y extrajudiciales</h2>
          <p className="nota">Cantidad de préstamos por agencia.</p>
          <BarrasAgrupadas
            titulo="Activos, morosos y extrajudiciales por agencia"
            series={[
              { nombre: "Activos", color: COLOR.alDia },
              { nombre: "Morosos", color: COLOR.rojo },
              { nombre: "Extrajudiciales", color: COLOR.morado },
            ]}
            filas={filas.map((f) => ({ etiqueta: f.agencia.nombre, valores: [f.activos, f.morosos.length, f.extrajudiciales.length] }))}
          />
        </div>
        <div className="panel">
          <h2>Ingresos de {nombreMes(s.hoy)}</h2>
          <p className="nota">Pagos recibidos en cada agencia durante el mes.</p>
          <BarrasAgrupadas
            titulo={`Ingresos de ${nombreMes(s.hoy)} por agencia`}
            series={[{ nombre: "Ingresos del mes", color: COLOR.verde }]}
            filas={filas.map((f) => ({ etiqueta: f.agencia.nombre, valores: [f.ingresosMes] }))}
            formato={fmtSoles}
          />
        </div>
      </section>

      <div className="panel">
        <h2>Comparativo de las 5 agencias</h2>
        <p className="nota">Totales {nombreFiltro ? `de la agencia ${nombreFiltro} (filtro activo)` : "de las 5 agencias"}; la fila filtrada se resalta.</p>
        <div className="tabla-marco"><div className="tabla-scroll">
          <table>
            <thead>
              <tr>
                <th>Agencia</th><th className="num">Activos</th><th className="num">Cartera vigente</th><th className="num">Morosos</th>
                <th className="num">Vencido</th><th className="num">Extrajud.</th><th className="num">Pagados</th>
                <th className="num">Ingresos del mes</th><th className="num">Ingresos acumulados</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.agencia.id} data-agencia={f.agencia.nombre} className={filtro === f.agencia.id ? "resaltada" : undefined}>
                  <td><b>{f.agencia.nombre}</b></td>
                  <td className="num">{f.activos}</td>
                  <td className="num">{soles(f.capitalActivo)}</td>
                  <td className="num" style={{ color: f.morosos.length ? "var(--rojo)" : undefined, fontWeight: 700 }}>{f.morosos.length}</td>
                  <td className="num">{soles(f.montoMoroso)}</td>
                  <td className="num" style={{ color: f.extrajudiciales.length ? "var(--morado)" : undefined, fontWeight: 700 }}>{f.extrajudiciales.length}</td>
                  <td className="num">{f.pagados}</td>
                  <td className="num">{soles(f.ingresosMes)}</td>
                  <td className="num">{soles(f.ingresosTotal)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>{nombreFiltro ? `Total ${nombreFiltro}` : "Total"}</th><th className="num">{tot.activos}</th><th className="num">{soles(tot.capitalActivo)}</th><th className="num">{tot.morosos}</th>
                <th className="num">{soles(tot.montoMoroso)}</th><th className="num">{tot.extrajudiciales}</th><th className="num">{tot.pagados}</th>
                <th className="num">{soles(tot.ingresosMes)}</th><th className="num">{soles(tot.ingresosTotal)}</th>
              </tr>
            </tfoot>
          </table>
        </div></div>
      </div>

      <div>
        <div className="panel">
          <div className="encabezado" style={{ marginBottom: 6 }}>
            <h2 style={{ margin: 0 }}>Clientes en cobranza extrajudicial (para la firma de abogados){nombreFiltro && ` · ${nombreFiltro}`}</h2>
            <BotonCsv
              archivo={`extrajudiciales-${s.hoy}.csv`}
              columnas={["Código", "Cliente", "Documento", "Teléfono", "Agencia", "Extrajudicial desde", "Capital pendiente", "Interés pendiente", "Deuda total"]}
              filas={extra.map((p) => [
                p.codigo, p.cliente.nombre, `${p.cliente.tipoDocumento} ${p.cliente.documento}`, p.cliente.telefono ?? "", p.agencia, formatoFecha(p.ev.extrajudicialDesde!),
                (p.ev.capitalPendiente / 100).toFixed(2), (p.ev.interesPendiente / 100).toFixed(2), (p.ev.totalCancelar / 100).toFixed(2),
              ])}
            />
          </div>
          <div className="tabla-marco"><div className="tabla-scroll">
            <table>
              <thead><tr><th className="col-cliente">Cliente</th><th>DNI / RUC</th><th>Agencia</th><th>Extrajudicial desde</th><th className="num">Deuda total</th></tr></thead>
              <tbody>
                {extra.map((p) => (
                  <tr key={p.id} className="c-morado">
                    <td><Link href={`/prestamos/${p.id}`}><b>{p.cliente.nombre}</b></Link><span className="mini" style={{ display: "block" }}>{p.codigo}</span></td>
                    <td>{p.cliente.tipoDocumento} {p.cliente.documento}{p.cliente.telefono && <span className="mini" style={{ display: "block" }}>Tel. {p.cliente.telefono}</span>}</td><td>{p.agencia}</td><td>{formatoFecha(p.ev.extrajudicialDesde!)}</td>
                    <td className="num"><b>{soles(p.ev.totalCancelar)}</b><span className="desglose" style={{ display: "block" }}>Cap. {soles(p.ev.capitalPendiente)} · Int. {soles(p.ev.interesPendiente)}</span></td>
                  </tr>
                ))}
                {extra.length === 0 && <tr><td colSpan={5} className="muted">Ninguno.</td></tr>}
              </tbody>
            </table>
          </div></div>
        </div>
        <div className="panel">
          <h2>Clientes morosos{nombreFiltro && ` · ${nombreFiltro}`}</h2>
          <div className="tabla-marco"><div className="tabla-scroll">
            <table>
              <thead><tr><th className="col-cliente">Cliente</th><th>Agencia</th><th className="num">Días de atraso</th><th className="num">Vencido</th><th>Aviso</th></tr></thead>
              <tbody>
                {morosos.map((p) => (
                  <tr key={p.id} className="c-rojo">
                    <td><Link href={`/prestamos/${p.id}`}><b>{p.cliente.nombre}</b></Link><span className="mini" style={{ display: "block" }}>{p.codigo}</span></td>
                    <td>{p.agencia}</td><td className="num">{p.ev.diasAtraso}</td>
                    <td className="num">{soles(p.ev.deudaVencida + p.ev.moraPendiente)}</td>
                    <td>
                      {p.ev.diasParaExtrajudicial !== null && p.ev.diasParaExtrajudicial <= 30 && (
                        <span className="etiqueta cuenta">Extrajudicial en {p.ev.diasParaExtrajudicial} d</span>
                      )}
                    </td>
                  </tr>
                ))}
                {morosos.length === 0 && <tr><td colSpan={5} className="muted">Ninguno.</td></tr>}
              </tbody>
            </table>
          </div></div>
        </div>
      </div>
    </>
  );
}
