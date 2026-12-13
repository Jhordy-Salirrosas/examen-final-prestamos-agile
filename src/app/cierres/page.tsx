import Link from "next/link";
import { db } from "@/lib/db";
import { formatoFecha, sumarDias } from "@/lib/fechas";
import { arqueoCaja, soles } from "@/lib/negocio";
import { listarCajas, movimientosCaja } from "@/lib/caja";
import { listarAgencias } from "@/lib/repositorio";
import { agenciaFiltrada, sesionGerente } from "@/lib/sesion";
import FiltroAgencia from "../componentes/FiltroAgencia";
import BotonImprimir from "../componentes/BotonImprimir";
import { Denominaciones, hora, ResumenArqueo, TablaMovimientos, tituloCaja } from "../componentes/DetalleCaja";

export default async function Cierres({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const sp = await searchParams;
  const s = await sesionGerente();
  const filtro = await agenciaFiltrada(undefined);
  const sql = db();
  const [agencias, cajas] = await Promise.all([
    listarAgencias(sql),
    listarCajas(sql, { agenciaId: filtro, desde: sumarDias(s.hoy, -30), hasta: s.hoy }),
  ]);
  const movs = await movimientosCaja(sql, cajas.map((c) => c.id));
  const arqueos = new Map(cajas.map((c) => [c.id, arqueoCaja(movs.filter((m) => m.caja_id === c.id))]));
  const sel = sp.id ? cajas.find((c) => c.id === Number(sp.id)) : undefined;
  const cerradas = cajas.filter((c) => c.estado === "cerrada");
  const faltantes = cerradas.filter((c) => (c.diferencia ?? 0) < 0);
  const sobrantes = cerradas.filter((c) => (c.diferencia ?? 0) > 0);
  const nombreFiltro = filtro ? agencias.find((a) => a.id === filtro)?.nombre : null;

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Cierres de caja{nombreFiltro && ` · Agencia ${nombreFiltro}`}</h1>
          <p className="subtitulo">Arqueos de los últimos 30 días al {formatoFecha(s.hoy)}: efectivo esperado según el sistema vs declarado por el asesor (solo lectura).</p>
        </div>
        <div className="fila no-imprimir">
          <FiltroAgencia agencias={agencias} actual={filtro} volver="/cierres" />
          <BotonImprimir texto="Imprimir" />
        </div>
      </div>
      <section className="kpis">
        <div className="kpi azul"><div className="t"><i className="punto" />Cierres</div><div className="v">{cerradas.length}</div><div className="s">{cajas.length - cerradas.length} caja(s) abierta(s) ahora</div></div>
        <div className="kpi verde"><div className="t"><i className="punto" />Cuadraron</div><div className="v">{cerradas.length - faltantes.length - sobrantes.length}</div><div className="s">Diferencia S/ 0.00</div></div>
        <div className="kpi rojo"><div className="t"><i className="punto" />Faltantes</div><div className="v">{faltantes.length}</div><div className="s">Total {soles(faltantes.reduce((t, c) => t + (c.diferencia ?? 0), 0))}</div></div>
        <div className="kpi amarillo"><div className="t"><i className="punto" />Sobrantes</div><div className="v">{sobrantes.length}</div><div className="s">Total {soles(sobrantes.reduce((t, c) => t + (c.diferencia ?? 0), 0))}</div></div>
      </section>

      {sel && (
        <div className="panel" data-testid="detalle-cierre">
          <div className="encabezado" style={{ marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>{tituloCaja(sel)} · {sel.usuario}</h2>
            <Link href="/cierres" className="boton sec no-imprimir">Cerrar detalle</Link>
          </div>
          <ResumenArqueo a={arqueos.get(sel.id)!} caja={sel} />
          <div className="grid2">
            <div><TablaMovimientos movs={movs.filter((m) => m.caja_id === sel.id)} /></div>
            <div>
              <Denominaciones caja={sel} />
              {sel.observacion && <div className="alerta warn" style={{ marginTop: 10 }}>Observación: {sel.observacion}</div>}
            </div>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="tabla-marco"><div className="tabla-scroll">
          <table data-testid="tabla-cierres">
            <thead>
              <tr>
                <th>Fecha</th><th>Agencia</th><th>Asesor</th><th>Remesa</th><th className="num">Saldo inicial</th><th className="num">Cobros efectivo</th>
                <th className="num">Desembolsos</th><th className="num">Esperado</th><th className="num">Declarado</th><th className="num">Diferencia</th><th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {cajas.map((c) => {
                const a = arqueos.get(c.id)!;
                const dif = c.diferencia ?? 0;
                return (
                  <tr key={c.id} className={c.estado === "cerrada" && dif !== 0 ? "c-rojo" : undefined} data-caja={c.id}>
                    <td><Link href={`/cierres?id=${c.id}`}><b>{formatoFecha(c.fecha)}</b></Link></td>
                    <td>{c.agencia}</td>
                    <td>{c.usuario}</td>
                    <td><code>{c.codigo_remesa}</code></td>
                    <td className="num">{soles(c.saldo_inicial)}</td>
                    <td className="num">{soles(a.cobrosEfectivo)}</td>
                    <td className="num">{soles(a.desembolsos)}</td>
                    <td className="num">{soles(c.esperado ?? a.esperado)}</td>
                    <td className="num">{c.declarado === null ? "—" : soles(c.declarado)}</td>
                    <td className="num" style={{ fontWeight: 700, color: dif < 0 ? "var(--rojo)" : undefined }}>
                      {c.estado === "cerrada" ? `${dif > 0 ? "+" : ""}${soles(dif)}` : "—"}
                    </td>
                    <td>
                      {c.estado === "abierta" ? <span className="etiqueta e-verde">Abierta {hora(c.abierta_en)}</span>
                        : <span className="etiqueta e-negro">Cerrada {c.cerrada_en ? hora(c.cerrada_en) : ""}</span>}
                    </td>
                  </tr>
                );
              })}
              {cajas.length === 0 && <tr><td colSpan={11} className="muted" style={{ textAlign: "center" }}>Sin cajas en el periodo.</td></tr>}
            </tbody>
          </table>
        </div></div>
      </div>
    </>
  );
}
