import Link from "next/link";
import { db } from "@/lib/db";
import { diferenciaDias, formatoFecha, formatoFechaLarga } from "@/lib/fechas";
import { soles } from "@/lib/negocio";
import { listaCobranza } from "@/lib/indicadores";
import { cargarPrestamos } from "@/lib/repositorio";
import { sesionAsesor } from "@/lib/sesion";
import Contacto from "../componentes/Contacto";
import { Badges } from "../componentes/ui";
import BotonImprimir from "../componentes/BotonImprimir";

export default async function Cobranza() {
  const s = await sesionAsesor();
  const todos = await cargarPrestamos(db(), s.hoy);
  // Solo la cartera de la agencia del asesor.
  const ambito = todos.filter((p) => p.agenciaId === s.usuario.agencia_id);
  const filas = listaCobranza(ambito);
  const total = filas.reduce((t, f) => t + f.aCobrar, 0);
  const totalMora = filas.reduce((t, f) => t + f.p.ev.moraPendiente, 0);
  const proximos = ambito
    .filter((p) => p.ev.color === "verde")
    .sort((a, b) => a.ev.proximaCuota!.vencimiento.localeCompare(b.ev.proximaCuota!.vencimiento));
  const nombre = `Agencia ${s.usuario.agencia}`;
  const totalVencido = filas.reduce((t, f) => t + f.p.ev.deudaVencida, 0);
  const totalHoy = filas.reduce((t, f) => t + f.cuotaHoy, 0);

  return (
    <>
      <div className="encabezado no-imprimir">
        <div>
          <h1>Cobranza del día</h1>
          <p className="subtitulo">Cuotas vencidas y que vencen hoy, ordenadas por el vencimiento más antiguo. Imprima la lista para la ruta de cobranza.</p>
        </div>
        <div className="fila">
          <BotonImprimir texto="Imprimir lista" />
        </div>
      </div>

      <article className="panel">
        <div className="encabezado" style={{ marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0 }}>Lista de cobranza · {nombre}</h2>
            <p className="subtitulo" style={{ fontSize: 13 }}>{formatoFechaLarga(s.hoy)} · Préstamos Costa Norte</p>
          </div>
          <div className="tarjetas" style={{ minWidth: 420 }}>
            <div className="tarjeta"><div className="t">Vencido + cuotas de hoy</div><div className="v">{soles(totalVencido + totalHoy)}</div></div>
            <div className="tarjeta"><div className="t">Clientes a visitar</div><div className="v" data-testid="cobranza-cantidad">{filas.length}</div></div>
            <div className="tarjeta rojo"><div className="t">Mora incluida</div><div className="v">{soles(totalMora)}</div></div>
            <div className="tarjeta verde"><div className="t">Total a cobrar hoy</div><div className="v" data-testid="cobranza-total">{soles(total)}</div></div>
          </div>
        </div>
        <div className="tabla-marco"><div className="tabla-scroll">
          <table>
            <thead>
              <tr>
                <th>#</th><th className="col-cliente">Cliente</th><th>Teléfono</th><th>Préstamo</th><th>Vence desde</th><th className="num">Cuotas</th>
                <th className="num">Vencido</th><th className="num">Cuota de hoy</th><th className="num">Mora</th><th className="num">A cobrar</th>
                <th>Estado</th><th style={{ minWidth: 110 }}>Observación</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={f.p.id} className={`c-${f.p.ev.color}`} data-codigo={f.p.codigo}>
                  <td>{i + 1}</td>
                  <td><Link href={`/prestamos/${f.p.id}`}><b>{f.p.cliente.nombre}</b></Link><span className="mini" style={{ display: "block" }}>DNI {f.p.cliente.dni}</span></td>
                  <td><Contacto telefono={f.p.cliente.telefono} nombre={f.p.cliente.nombre} monto={f.aCobrar} codigo={f.p.codigo} /></td>
                  <td>{f.p.codigo}<span className="mini" style={{ display: "block" }}>{f.p.agencia}</span></td>
                  <td>
                    {formatoFecha(f.vencimiento)}
                    <span className="mini" style={{ display: "block" }}>
                      {f.vencimiento === s.hoy ? "vence hoy" : `${diferenciaDias(f.vencimiento, s.hoy)} días de atraso`}
                    </span>
                  </td>
                  <td className="num">{f.cuotasVencidas + (f.cuotaHoy > 0 ? 1 : 0)}</td>
                  <td className="num">{f.p.ev.deudaVencida ? soles(f.p.ev.deudaVencida) : "—"}</td>
                  <td className="num">{f.cuotaHoy ? soles(f.cuotaHoy) : "—"}</td>
                  <td className="num">{f.p.ev.moraPendiente ? soles(f.p.ev.moraPendiente) : "—"}</td>
                  <td className="num"><b>{soles(f.aCobrar)}</b></td>
                  <td><Badges ev={f.p.ev} /></td>
                  <td style={{ borderBottom: "1px solid #c9d1dd" }}></td>
                </tr>
              ))}
              {filas.length === 0 && <tr><td colSpan={12} className="muted" style={{ textAlign: "center", padding: 24 }}>No hay cuotas por cobrar hoy.</td></tr>}
            </tbody>
            {filas.length > 0 && (
              <tfoot>
                <tr className="total-dia"><th colSpan={6}>Total a cobrar del día ({filas.length} clientes)</th><th className="num">{soles(totalVencido)}</th><th className="num">{soles(totalHoy)}</th><th className="num">{soles(totalMora)}</th><th className="num" data-testid="cobranza-total-pie">{soles(total)}</th><th colSpan={2}></th></tr>
              </tfoot>
            )}
          </table>
        </div></div>
        <p className="muted" style={{ fontSize: 12, marginBottom: 0 }}>
          «A cobrar» = cuotas vencidas + cuota que vence hoy + mora. El pago se aplica primero a la mora y luego a la cuota más antigua.
          Los préstamos en proceso judicial no se cobran en agencia (los gestiona la firma de abogados).
        </p>
      </article>

      <div className="panel">
        <h2>Próximos 7 días (recordatorio)</h2>
        <div className="tabla-marco"><div className="tabla-scroll">
          <table>
            <thead><tr><th>Cliente</th><th>Teléfono</th><th>Préstamo</th><th>Vence</th><th className="num">Cuota</th></tr></thead>
            <tbody>
              {proximos.map((p) => (
                <tr key={p.id} className="c-verde">
                  <td><Link href={`/prestamos/${p.id}`}><b>{p.cliente.nombre}</b></Link></td>
                  <td><Contacto telefono={p.cliente.telefono} nombre={p.cliente.nombre} monto={p.ev.proximaCuota!.pendiente} codigo={p.codigo} /></td>
                  <td>{p.codigo} · {p.agencia}</td>
                  <td>{formatoFecha(p.ev.proximaCuota!.vencimiento)} (en {diferenciaDias(s.hoy, p.ev.proximaCuota!.vencimiento)} d)</td>
                  <td className="num">{soles(p.ev.proximaCuota!.pendiente)}</td>
                </tr>
              ))}
              {proximos.length === 0 && <tr><td colSpan={5} className="muted">Ninguno.</td></tr>}
            </tbody>
          </table>
        </div></div>
      </div>
    </>
  );
}
