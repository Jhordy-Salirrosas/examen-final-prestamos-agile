import { db } from "@/lib/db";
import { formatoFecha, inicioDeMes, nombreMes } from "@/lib/fechas";
import { aCentimos, soles } from "@/lib/negocio";
import { listarAgencias, listarUsuarios } from "@/lib/repositorio";
import { agenciaFiltrada, sesionGerente } from "@/lib/sesion";
import FiltroAgencia from "../componentes/FiltroAgencia";
import { hora } from "../componentes/DetalleCaja";

export default async function Personal() {
  const s = await sesionGerente();
  const filtro = await agenciaFiltrada(undefined);
  const sql = db();
  const ini = inicioDeMes(s.hoy);
  const [usuarios, agencias, otorg, cobros, cajasHoy, ultimos] = await Promise.all([
    listarUsuarios(sql),
    listarAgencias(sql),
    sql`select usuario_id, count(*)::int as n, coalesce(sum(capital), 0) as monto
        from prestamos where fecha between ${ini} and ${s.hoy} group by usuario_id`,
    sql`select usuario_id, count(*)::int as n, coalesce(sum(monto), 0) as monto
        from pagos where fecha between ${ini} and ${s.hoy} group by usuario_id`,
    sql`select agencia_id, estado, abierta_en, cerrada_en from cajas where fecha = ${s.hoy}`,
    sql`select distinct on (agencia_id) agencia_id, fecha, diferencia from cajas
        where estado = 'cerrada' and fecha <= ${s.hoy} order by agencia_id, fecha desc`,
  ]);
  const de = <T extends { usuario_id?: unknown; agencia_id?: unknown }>(filas: T[], k: "usuario_id" | "agencia_id", id: number) =>
    filas.find((f) => Number(f[k]) === id);
  const lista = usuarios.filter((u) => !filtro || u.agencia_id === filtro || u.rol === "gerente");
  const nombreFiltro = filtro ? agencias.find((a) => a.id === filtro)?.nombre : null;
  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Personal{nombreFiltro && ` · Agencia ${nombreFiltro}`}</h1>
          <p className="subtitulo">Usuarios del sistema, estado de su caja al {formatoFecha(s.hoy)} y productividad de {nombreMes(s.hoy)} (solo lectura).</p>
        </div>
        <FiltroAgencia agencias={agencias} actual={filtro} volver="/personal" />
      </div>
      <div className="panel">
        <div className="tabla-marco"><div className="tabla-scroll">
          <table data-testid="tabla-personal">
            <thead>
              <tr>
                <th className="col-cliente">Nombre · rol · usuario</th><th>Agencia</th><th>Caja de hoy</th>
                <th className="num">Préstamos del mes</th><th className="num">Cobros del mes</th><th>Último cierre</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((u) => {
                const o = de(otorg, "usuario_id", u.id);
                const c = de(cobros, "usuario_id", u.id);
                const caja = u.agencia_id ? de(cajasHoy, "agencia_id", u.agencia_id) : undefined;
                const ult = u.agencia_id ? de(ultimos, "agencia_id", u.agencia_id) : undefined;
                const dif = ult ? aCentimos(String(ult.diferencia)) : 0;
                return (
                  <tr key={u.id} data-usuario={u.usuario ?? ""}>
                    <td>
                      <b>{u.nombre}</b>
                      <span className="mini" style={{ display: "block" }}>
                        {u.rol === "gerente" ? "Gerente" : "Asesor de venta"} · <code>{u.usuario}</code>
                      </span>
                    </td>
                    <td>{u.agencia ?? "Todas"}</td>
                    <td>
                      {u.rol === "gerente" ? <span className="mini">No opera caja</span>
                        : !caja ? <span className="etiqueta e-rojo">Sin abrir</span>
                        : caja.estado === "abierta" ? <span className="etiqueta e-verde">Abierta {hora(String(caja.abierta_en))}</span>
                        : <span className="etiqueta e-negro">Cerrada {caja.cerrada_en ? hora(String(caja.cerrada_en)) : ""}</span>}
                    </td>
                    <td className="num">{o ? <>{o.n} · {soles(aCentimos(String(o.monto)))}</> : "—"}</td>
                    <td className="num">{c ? <>{c.n} · {soles(aCentimos(String(c.monto)))}</> : "—"}</td>
                    <td>
                      {ult ? <>{formatoFecha(String(ult.fecha))} · {dif === 0 ? <span className="etiqueta e-verde">Cuadró</span>
                        : <span className="etiqueta e-rojo">{dif > 0 ? "Sobrante" : "Faltante"} {soles(Math.abs(dif))}</span>}</> : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div></div>
      </div>
    </>
  );
}
