import Link from "next/link";
import { db } from "@/lib/db";
import { formatoFecha } from "@/lib/fechas";
import { coincideBusquedaPrestamo, ETIQUETA_MEDIO, soles } from "@/lib/negocio";
import { cargarPrestamos } from "@/lib/repositorio";
import { sesionAsesor } from "@/lib/sesion";
import { Leyenda, TablaPrestamos } from "../componentes/ui";

const MEDIO = ETIQUETA_MEDIO;

/** Consulta y cobranza inter-agencia: búsqueda expresa por DNI, RUC 20, razón social, representante o código en TODAS las agencias. */
export default async function Consulta({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const s = await sesionAsesor();
  const q = (sp.q ?? "").trim();
  const valida = q.replace(/\s/g, "").length >= 4;
  let lista: Awaited<ReturnType<typeof cargarPrestamos>> = [];
  if (valida) {
    const sql = db();
    const todos = await cargarPrestamos(sql, s.hoy);
    lista = todos.filter((p) => coincideBusquedaPrestamo(p, q));
  }
  const otras = lista.filter((p) => p.agenciaId !== s.usuario.agencia_id).length;
  const pagosInteragencia = lista.flatMap((p) =>
    p.pagos
      .filter((g) => g.agencia_id !== p.agenciaId)
      .map((g) => ({ prestamo: p, pago: g })),
  );
  return (
    <>
      <div className="encabezado">
        <div>
          <div className="fila" style={{ alignItems: "center", gap: 10 }}>
            <h1 style={{ margin: 0 }}>Consulta de préstamos</h1>
            <span className="etiqueta suave" data-testid="badge-interagencia">Consulta y cobranza inter-agencia</span>
          </div>
          <p className="subtitulo">
            <b>Consulta y cobranza inter-agencia</b>: busque préstamos de <b>todas las agencias</b> y registre el cobro en su agencia
            ({s.usuario.agencia}), con su caja abierta. Los datos del préstamo no se editan; la cartera de otras agencias no se muestra sin una búsqueda.
          </p>
        </div>
        <Link href="/padron" className="boton sec">Padrón local (respaldo RENIEC)</Link>
      </div>
      <div className="panel">
        <form className="fila" role="search">
          <div className="campo">
            <label htmlFor="q">DNI, RUC 20, razón social, representante o código</label>
            <input id="q" name="q" defaultValue={q} placeholder="Ej.: 20141878477, Antenor Orrego, 17935597 o P-00011" style={{ minWidth: 340 }} autoFocus autoComplete="off" />
          </div>
          <button type="submit">Buscar en todas las agencias</button>
          {q && <Link href="/consulta" className="boton sec">Limpiar</Link>}
        </form>
        {sp.q !== undefined && !valida && (
          <div className="alerta warn" style={{ marginTop: 12 }} data-testid="aviso-busqueda">
            {q ? "Escriba al menos 4 caracteres (DNI, RUC, razón social, representante o código)." : "Ingrese el DNI, RUC 20, razón social, representante o código del préstamo para buscar."}
          </div>
        )}
        {valida && (
          <>
            {otras > 0 && (
              <div className="alerta info" style={{ marginTop: 12 }} data-testid="aviso-interagencia">
                {otras} préstamo(s) de otra agencia: abra el préstamo para registrar un cobro interagencia en la agencia{" "}
                {s.usuario.agencia} con su serie.
              </div>
            )}
            <div style={{ margin: "14px 0 10px" }}><Leyenda /></div>
            <TablaPrestamos lista={lista} hoy={s.hoy} agenciaPropia={s.usuario.agencia_id} />
            <p className="muted" style={{ marginBottom: 0, fontSize: 13 }}>{lista.length} resultado(s).</p>

            {pagosInteragencia.length > 0 && (
              <div style={{ marginTop: 18 }} data-testid="seccion-cobros-interagencia">
                <h2 style={{ marginBottom: 8 }}>Cobros inter-agencia registrados</h2>
                <div className="tabla-marco"><div className="tabla-scroll">
                  <table data-testid="tabla-cobros-interagencia">
                    <thead>
                      <tr>
                        <th>Préstamo (origen)</th>
                        <th>Cliente</th>
                        <th>Cobrado en otra agencia</th>
                        <th>Fecha</th>
                        <th>Medio</th>
                        <th className="num">Monto</th>
                        <th>Comprobante</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagosInteragencia.map(({ prestamo, pago }) => (
                        <tr key={pago.id}>
                          <td><Link href={`/prestamos/${prestamo.id}`}><b>{prestamo.codigo}</b></Link> <span className="mini">({prestamo.agencia})</span></td>
                          <td>{prestamo.cliente.nombre} <span className="mini">· {prestamo.cliente.tipoDocumento} {prestamo.cliente.documento}</span></td>
                          <td><span className="etiqueta e-vigente">{pago.agencia}</span></td>
                          <td>{formatoFecha(pago.fecha)}</td>
                          <td>{MEDIO[pago.medio]}{pago.nro_operacion ? ` · ${pago.nro_operacion}` : ""}</td>
                          <td className="num"><b>{soles(pago.monto)}</b></td>
                          <td><Link href={`/comprobantes/${pago.id}`}><code>{pago.comprobante}</code></Link></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div></div>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
