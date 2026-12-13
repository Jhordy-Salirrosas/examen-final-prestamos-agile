import Link from "next/link";
import { db } from "@/lib/db";
import { formatoFecha, mismoMes, nombreMes } from "@/lib/fechas";
import { soles } from "@/lib/negocio";
import { cargarPrestamos, listarAgencias } from "@/lib/repositorio";
import { obtenerSesion } from "@/lib/sesion";

export default async function PanelGerente() {
  const s = await obtenerSesion();
  if (s.usuario.rol !== "gerente") {
    return (
      <div className="alerta error">
        <b>Acceso restringido.</b> El panel por agencia (activos, morosos, extrajudiciales e ingresos) solo lo ve el
        gerente. Los asesores de venta no tienen acceso. Cambie a «Gerente» en «Ingresar como».
      </div>
    );
  }
  const sql = db();
  const [prestamos, agencias] = await Promise.all([cargarPrestamos(sql, s.hoy), listarAgencias(sql)]);
  const pagos = prestamos.flatMap((p) => p.pagos.filter((g) => g.fecha <= s.hoy));

  const filas = agencias.map((a) => {
    const propios = prestamos.filter((p) => p.agenciaId === a.id);
    const activos = propios.filter((p) => p.ev.estado === "vigente" || p.ev.estado === "moroso");
    const ingresos = pagos.filter((g) => g.agencia_id === a.id);
    return {
      agencia: a,
      activos: activos.length,
      capitalActivo: activos.reduce((t, p) => t + p.capital, 0),
      morosos: propios.filter((p) => p.ev.estado === "moroso"),
      extrajudiciales: propios.filter((p) => p.ev.estado === "extrajudicial"),
      pagados: propios.filter((p) => p.ev.estado === "pagado").length,
      ingresosMes: ingresos.filter((g) => mismoMes(g.fecha, s.hoy)).reduce((t, g) => t + g.monto, 0),
      ingresosTotal: ingresos.reduce((t, g) => t + g.monto, 0),
      moraCobrada: ingresos.reduce((t, g) => t + g.monto_mora, 0),
    };
  });
  const tot = {
    activos: filas.reduce((t, f) => t + f.activos, 0),
    capitalActivo: filas.reduce((t, f) => t + f.capitalActivo, 0),
    morosos: filas.reduce((t, f) => t + f.morosos.length, 0),
    extrajudiciales: filas.reduce((t, f) => t + f.extrajudiciales.length, 0),
    pagados: filas.reduce((t, f) => t + f.pagados, 0),
    ingresosMes: filas.reduce((t, f) => t + f.ingresosMes, 0),
    ingresosTotal: filas.reduce((t, f) => t + f.ingresosTotal, 0),
    moraCobrada: filas.reduce((t, f) => t + f.moraCobrada, 0),
  };
  const extra = filas.flatMap((f) => f.extrajudiciales);
  const morosos = filas.flatMap((f) => f.morosos).sort((a, b) => b.ev.diasAtraso - a.ev.diasAtraso);

  return (
    <>
      <h1>Panel gerencial por agencia</h1>
      <p className="muted">Información al {formatoFecha(s.hoy)}. Ingresos = pagos recibidos en cada agencia (aunque el préstamo sea de otra).</p>
      <div className="panel">
        <div className="tarjetas">
          <div className="tarjeta"><div className="t">Préstamos activos</div><div className="v">{tot.activos}</div></div>
          <div className="tarjeta"><div className="t">Capital activo</div><div className="v">{soles(tot.capitalActivo)}</div></div>
          <div className="tarjeta rojo"><div className="t">Morosos</div><div className="v">{tot.morosos}</div></div>
          <div className="tarjeta morado"><div className="t">Extrajudiciales</div><div className="v">{tot.extrajudiciales}</div></div>
          <div className="tarjeta verde"><div className="t">Ingresos {nombreMes(s.hoy)}</div><div className="v">{soles(tot.ingresosMes)}</div></div>
          <div className="tarjeta verde"><div className="t">Ingresos acumulados</div><div className="v">{soles(tot.ingresosTotal)}</div></div>
        </div>
      </div>
      <div className="panel tabla-scroll">
        <table>
          <thead>
            <tr>
              <th>Agencia</th><th className="num">Activos</th><th className="num">Capital activo</th><th className="num">Morosos</th>
              <th className="num">Extrajudiciales</th><th className="num">Pagados</th><th className="num">Ingresos del mes</th>
              <th className="num">Ingresos acumulados</th><th className="num">Mora cobrada</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.agencia.id} data-agencia={f.agencia.nombre}>
                <td><b>{f.agencia.nombre}</b></td>
                <td className="num">{f.activos}</td>
                <td className="num">{soles(f.capitalActivo)}</td>
                <td className="num" style={{ color: f.morosos.length ? "var(--rojo)" : undefined }}>{f.morosos.length}</td>
                <td className="num" style={{ color: f.extrajudiciales.length ? "var(--morado)" : undefined }}>{f.extrajudiciales.length}</td>
                <td className="num">{f.pagados}</td>
                <td className="num">{soles(f.ingresosMes)}</td>
                <td className="num">{soles(f.ingresosTotal)}</td>
                <td className="num">{soles(f.moraCobrada)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th>Total</th><th className="num">{tot.activos}</th><th className="num">{soles(tot.capitalActivo)}</th><th className="num">{tot.morosos}</th>
              <th className="num">{tot.extrajudiciales}</th><th className="num">{tot.pagados}</th><th className="num">{soles(tot.ingresosMes)}</th>
              <th className="num">{soles(tot.ingresosTotal)}</th><th className="num">{soles(tot.moraCobrada)}</th>
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="grid2">
        <div className="panel">
          <h2>Clientes en extrajudicial (para la firma de abogados)</h2>
          <table>
            <thead><tr><th>Cliente</th><th>DNI</th><th>Agencia</th><th>Desde</th><th className="num">Deuda</th></tr></thead>
            <tbody>
              {extra.map((p) => (
                <tr key={p.id} className="c-morado">
                  <td><Link href={`/prestamos/${p.id}`}>{p.cliente.nombre}</Link></td>
                  <td>{p.cliente.dni}</td><td>{p.agencia}</td><td>{formatoFecha(p.ev.extrajudicialDesde!)}</td>
                  <td className="num">{soles(p.ev.totalCancelar)}</td>
                </tr>
              ))}
              {extra.length === 0 && <tr><td colSpan={5} className="muted">Ninguno.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="panel">
          <h2>Clientes morosos</h2>
          <table>
            <thead><tr><th>Cliente</th><th>Agencia</th><th className="num">Días</th><th className="num">Vencido + mora</th></tr></thead>
            <tbody>
              {morosos.map((p) => (
                <tr key={p.id} className="c-rojo">
                  <td><Link href={`/prestamos/${p.id}`}>{p.cliente.nombre}</Link></td>
                  <td>{p.agencia}</td><td className="num">{p.ev.diasAtraso}</td>
                  <td className="num">{soles(p.ev.deudaVencida + p.ev.moraPendiente)}</td>
                </tr>
              ))}
              {morosos.length === 0 && <tr><td colSpan={4} className="muted">Ninguno.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
