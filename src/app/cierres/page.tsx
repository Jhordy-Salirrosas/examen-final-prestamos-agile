import Link from "next/link";
import { db } from "@/lib/db";
import { formatoFecha, sumarDias } from "@/lib/fechas";
import { arqueoCaja, soles } from "@/lib/negocio";
import { listarCajas, movimientosCaja, OBS_CIERRE_AUTO, precintoHermes, separarCierres } from "@/lib/caja";
import { listarAgencias } from "@/lib/repositorio";
import { agenciaFiltrada, sesionGerente } from "@/lib/sesion";
import FiltroAgencia from "../componentes/FiltroAgencia";
import BotonImprimir from "../componentes/BotonImprimir";
import { Denominaciones, EtiquetaHermes, hora, ResumenArqueo, TablaMovimientos, tituloCaja } from "../componentes/DetalleCaja";

export default async function Cierres({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const sp = await searchParams;
  const s = await sesionGerente();
  const filtro = await agenciaFiltrada(undefined);
  const sql = db();
  const [agencias, cajas] = await Promise.all([
    listarAgencias(sql),
    listarCajas(sql, { agenciaId: filtro, desde: sumarDias(s.hoy, -30), hasta: s.hoy }),
  ]);
  const { cerradas, abiertas } = separarCierres(cajas);
  const movs = await movimientosCaja(sql, cerradas.map((c) => c.id));
  const arqueos = new Map(cerradas.map((c) => [c.id, arqueoCaja(movs.filter((m) => m.caja_id === c.id))]));
  const sel = sp.id ? cerradas.find((c) => c.id === Number(sp.id)) : undefined;
  const faltantes = cerradas.filter((c) => (c.diferencia ?? 0) < 0);
  const sobrantes = cerradas.filter((c) => (c.diferencia ?? 0) > 0);
  const nombreFiltro = filtro ? agencias.find((a) => a.id === filtro)?.nombre : null;

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Cierres de caja{nombreFiltro && ` · Agencia ${nombreFiltro}`}</h1>
          <p className="subtitulo">
            Solo arqueos cerrados de los últimos 30 días al {formatoFecha(s.hoy)} (sin mezclar cajas abiertas en curso): efectivo esperado vs declarado (solo lectura).
          </p>
        </div>
        <div className="fila no-imprimir">
          <FiltroAgencia agencias={agencias} actual={filtro} volver="/cierres" />
          <BotonImprimir texto="Imprimir" />
        </div>
      </div>
      <section className="kpis">
        <div className="kpi azul"><div className="t"><i className="punto" />Cierres</div><div className="v">{cerradas.length}</div><div className="s">{abiertas.length} caja(s) abierta(s) en curso (no mezcladas)</div></div>
        <div className="kpi verde"><div className="t"><i className="punto" />Cuadraron</div><div className="v">{cerradas.length - faltantes.length - sobrantes.length}</div><div className="s">Diferencia S/ 0.00</div></div>
        <div className="kpi rojo"><div className="t"><i className="punto" />Faltantes</div><div className="v">{faltantes.length}</div><div className="s">Total {soles(faltantes.reduce((t, c) => t + (c.diferencia ?? 0), 0))}</div></div>
        <div className="kpi amarillo"><div className="t"><i className="punto" />Sobrantes</div><div className="v">{sobrantes.length}</div><div className="s">Total {soles(sobrantes.reduce((t, c) => t + (c.diferencia ?? 0), 0))}</div></div>
      </section>

      {abiertas.length > 0 && (
        <div className="alerta info" data-testid="aviso-abiertas-excluidas">
          <b>Cajas abiertas en curso ({abiertas.length}):</b>{" "}
          {abiertas.map((c) => `${c.agencia} (${formatoFecha(c.fecha)}, abierta ${hora(c.abierta_en)} · responsable ${c.usuario})`).join(" · ")}.
          No se mezclan en el historial de cierres hasta que el asesor registre su arqueo de cierre.
        </div>
      )}

      {sel && (
        <div className="panel" data-testid="detalle-cierre">
          <div className="encabezado" style={{ marginBottom: 10 }}>
            <h2 style={{ margin: 0 }}>{tituloCaja(sel)} · {sel.usuario}</h2>
            <Link href="/cierres" className="boton sec no-imprimir">Cerrar detalle</Link>
          </div>
          <EtiquetaHermes codigoRemesa={sel.codigo_remesa} responsable={sel.usuario} />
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
                <th>Fecha</th><th>Agencia · responsable · remesa</th><th className="num">Diferencia</th><th>Estado</th>
                <th className="num">Esperado</th><th className="num">Declarado</th><th className="num">Saldo inicial</th>
                <th className="num">Cobros efectivo</th><th className="num">Desembolsos</th>
              </tr>
            </thead>
            <tbody>
              {cerradas.map((c) => {
                const a = arqueos.get(c.id)!;
                const dif = c.diferencia ?? 0;
                return (
                  <tr key={c.id} className={dif !== 0 ? "c-rojo" : undefined} data-caja={c.id} data-estado="cerrada">
                    <td><Link href={`/cierres?id=${c.id}`}><b>{formatoFecha(c.fecha)}</b></Link><span className="mini" style={{ display: "block" }}>cierre {c.cerrada_en ? hora(c.cerrada_en) : "—"}</span></td>
                    <td>
                      <b>{c.agencia}</b>
                      <span className="mini" style={{ display: "block" }}>{c.usuario}</span>
                      <span className="mini" style={{ display: "block" }} title={`Precinto ${precintoHermes(c.codigo_remesa)}`}>Hermes <code>{c.codigo_remesa}</code></span>
                    </td>
                    <td className="num" style={{ fontWeight: 700, color: dif < 0 ? "var(--rojo)" : undefined }}>
                      {`${dif > 0 ? "+" : ""}${soles(dif)}`}
                    </td>
                    <td>
                      {c.observacion === OBS_CIERRE_AUTO
                        ? <span className="etiqueta e-amarillo" title="Cerrada al cambiar la fecha simulada: cuadrada con el sistema, sin conteo físico">Automático (sin arqueo)</span>
                        : dif === 0
                        ? <span className="etiqueta e-verde">Cuadró</span>
                        : dif < 0
                          ? <span className="etiqueta e-rojo">Faltante</span>
                          : <span className="etiqueta e-amarillo">Sobrante</span>}
                    </td>
                    <td className="num">{soles(c.esperado ?? a.esperado)}</td>
                    <td className="num">{c.declarado === null ? "—" : soles(c.declarado)}</td>
                    <td className="num">{soles(c.saldo_inicial)}</td>
                    <td className="num">{soles(a.cobrosEfectivo)}</td>
                    <td className="num">{soles(a.desembolsos)}</td>
                  </tr>
                );
              })}
              {cerradas.length === 0 && <tr><td colSpan={9} className="muted" style={{ textAlign: "center" }}>Sin cierres registrados en el periodo.</td></tr>}
            </tbody>
          </table>
        </div></div>
      </div>
    </>
  );
}
