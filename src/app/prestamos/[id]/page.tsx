import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatoFecha } from "@/lib/fechas";
import { MORA_DIARIA, resumirCliente, soles, TASA_PERIODO } from "@/lib/negocio";
import { cargarPrestamos, listarAgencias } from "@/lib/repositorio";
import { obtenerSesion } from "@/lib/sesion";
import { Aviso, Estado } from "../../componentes/ui";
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
  const s = await obtenerSesion();
  const sql = db();
  const [p] = await cargarPrestamos(sql, s.hoy, { prestamoId: Number(id) });
  if (!p) notFound();
  const [delCliente, agencias] = await Promise.all([cargarPrestamos(sql, s.hoy, { clienteId: p.cliente.id }), listarAgencias(sql)]);
  const cliente = resumirCliente(delCliente);
  const ev = p.ev;
  const totalCuotas = p.plan.reduce((a, c) => a + c.cuota, 0);

  return (
    <>
      {sp.nuevo && (
        <div className="alerta ok">
          Préstamo registrado. Entregue al cliente su <Link href={`/prestamos/${p.id}/cronograma`}>cronograma de pagos</Link>.
        </div>
      )}
      <div className="fila" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>
          Préstamo {p.codigo} <Estado estado={ev.estado} /> <Aviso color={ev.estado === "vigente" ? ev.color : "ninguno"} />
        </h1>
        <div className="fila">
          <Link className="boton" href={`/prestamos/${p.id}/cronograma`}>Cronograma para el cliente</Link>
          <Link className="boton sec" href="/">Volver</Link>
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
                : cliente.estado === "extrajudicial" ? <span className="etiqueta e-extrajudicial">Extrajudicial</span>
                : <span className="etiqueta e-al_dia">Al día</span>}
            </dd>
            <dt>Capital vigente</dt><dd>{soles(cliente.capitalVigente)} (cupo disponible {soles(cliente.cupoDisponible)})</dd>
            <dt>Otros préstamos</dt>
            <dd>
              {delCliente.filter((x) => x.id !== p.id).map((x) => (
                <span key={x.id}><Link href={`/prestamos/${x.id}`}>{x.codigo}</Link> ({x.agencia}, {x.ev.estado}) </span>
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
        <div className="tarjetas">
          <div className="tarjeta"><div className="t">Pagado</div><div className="v">{soles(ev.totalPagado)}</div></div>
          <div className={`tarjeta ${ev.deudaVencida ? "rojo" : ""}`}><div className="t">Cuotas vencidas</div><div className="v">{soles(ev.deudaVencida)}</div></div>
          <div className={`tarjeta ${ev.moraPendiente ? "rojo" : ""}`}><div className="t">Mora pendiente</div><div className="v">{soles(ev.moraPendiente)}</div></div>
          <div className="tarjeta"><div className="t">Días de atraso</div><div className="v">{ev.diasAtraso}</div></div>
          <div className="tarjeta"><div className="t">Saldo de cuotas</div><div className="v">{soles(ev.saldoCuotas)}</div></div>
          <div className="tarjeta"><div className="t">Para cancelar hoy</div><div className="v">{soles(ev.totalCancelar)}</div></div>
        </div>
        {ev.moraDetenidaHasta && (
          <div className="alerta warn">
            El cliente amortizó una parte de la deuda atrasada: la mora está <b>detenida hasta el {formatoFecha(ev.moraDetenidaHasta)}</b> (fin de mes).
            Desde el día siguiente vuelve a correr el 1 % diario sobre el saldo atrasado.
          </div>
        )}
        {ev.estado === "extrajudicial" && (
          <div className="alerta error">
            Préstamo en <b>EXTRAJUDICIAL</b> desde el {formatoFecha(ev.extrajudicialDesde!)}: un año de morosidad sin ningún abono.
            La cobranza la realiza la firma de abogados; el cliente no puede recibir nuevos préstamos.
          </div>
        )}
      </div>

      <div className="grid2" style={{ gridTemplateColumns: "minmax(0, 3fr) minmax(320px, 2fr)" }}>
        <div className="panel">
          <h2>Cronograma y estado de cuotas</h2>
          <div className="tabla-scroll">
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
          </div>
        </div>
        <div>
          <div className="panel">
            <h2>Registrar pago</h2>
            <FormPago
              prestamoId={p.id}
              plan={p.plan}
              pagos={p.pagos.map((x) => ({ id: x.id, fecha: x.fecha, monto: x.monto }))}
              hoy={s.hoy}
              agencias={agencias}
              agenciaUsuario={s.usuario.agencia_id}
              agenciaPrestamo={p.agencia}
            />
          </div>
          <div className="panel">
            <h2>Pagos registrados</h2>
            {p.pagos.length === 0 ? <p className="muted">Sin pagos.</p> : (
              <table>
                <thead><tr><th>Fecha</th><th>Comprobante</th><th>Agencia</th><th>Medio</th><th className="num">Monto</th></tr></thead>
                <tbody>
                  {p.pagos.map((g) => (
                    <tr key={g.id}>
                      <td>{formatoFecha(g.fecha)}</td>
                      <td><Link href={`/comprobantes/${g.id}`}>{g.comprobante}</Link></td>
                      <td>{g.agencia}{g.agencia_id !== p.agenciaId && " *"}</td>
                      <td>{MEDIO[g.medio]}</td>
                      <td className="num">{soles(g.monto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {p.pagos.some((g) => g.agencia_id !== p.agenciaId) && <p className="muted">* Pagado en una agencia distinta a la del préstamo.</p>}
          </div>
        </div>
      </div>
    </>
  );
}
