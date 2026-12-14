import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatoFecha, formatoFechaLarga } from "@/lib/fechas";
import { calcularTcea, soles, TASA_PERIODO, describirCuotas } from "@/lib/negocio";
import { cargarPrestamos } from "@/lib/repositorio";
import { sesionLectura } from "@/lib/sesion";
import BotonImprimir from "../../../componentes/BotonImprimir";

export default async function Cronograma({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const s = await sesionLectura();
  const [p] = await cargarPrestamos(db(), s.hoy, { prestamoId: Number(id) });
  if (!p) notFound();
  const total = p.plan.reduce((a, c) => a + c.cuota, 0);
  const intereses = p.plan.reduce((a, c) => a + c.interes, 0);
  return (
    <>
      <div className="acciones-doc">
        <BotonImprimir />
        <Link href={`/prestamos/${p.id}`} className="boton sec">Volver al préstamo</Link>
      </div>
      <article className="documento">
        <header>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <span className="logo-doc">CN</span>
            <div>
              <div className="empresa">Préstamos Costa Norte</div>
              <div className="muted">Agencia {p.agencia} · préstamos personales a sola firma</div>
            </div>
          </div>
          <div className="derecha">
            <b>CRONOGRAMA INICIAL DE PAGOS</b>
            <div>Préstamo {p.codigo}</div>
          </div>
        </header>
        <div className="resumen-doc">
          <div><span>Monto prestado</span><b>{soles(p.capital)}</b></div>
          <div><span>Cuotas</span><b>{describirCuotas(p.plan)}</b></div>
          <div><span>N.° de cuotas</span><b>{p.plazo}</b></div>
          <div><span>Total a pagar</span><b>{soles(total)}</b></div>
        </div>
        <dl className="dl" style={{ marginBottom: 14 }}>
          {p.cliente.tipo === "empresa" ? (
            <>
              <dt>Titular / Deudor (Empresa)</dt><dd>{p.cliente.nombre}</dd>
              <dt>RUC</dt><dd>{p.cliente.ruc}</dd>
              {p.cliente.representante && (
                <>
                  <dt>Representante legal (firma por la empresa)</dt>
                  <dd>{p.cliente.representante.nombre} · DNI {p.cliente.representante.dni}{p.cliente.representante.cargo ? ` (${p.cliente.representante.cargo})` : ""}</dd>
                </>
              )}
            </>
          ) : (
            <>
              <dt>Cliente</dt><dd>{p.cliente.nombre}</dd>
              <dt>DNI</dt><dd>{p.cliente.dni}</dd>
            </>
          )}
          <dt>Fecha del préstamo</dt><dd>{formatoFechaLarga(p.fecha)}</dd>
          <dt>Monto prestado</dt><dd>{soles(p.capital)}</dd>
          <dt>Plazo</dt><dd>{p.plazo} cuota(s) cada 30 días</dd>
          <dt>Tasa</dt><dd>TEA 30 % · TCEA {(calcularTcea(p.capital, p.plan) * 100).toFixed(2)} % (sin comisiones ni seguros) · tasa efectiva cada 30 días {(TASA_PERIODO * 100).toFixed(4)} %</dd>
          <dt>Total a pagar</dt><dd>{soles(total)} (intereses {soles(intereses)})</dd>
        </dl>
        <div className="tabla-scroll">
        <table>
          <thead>
            <tr><th>N.°</th><th>Fecha de vencimiento</th><th className="num">Cuota a pagar</th><th className="num">Interés</th><th className="num">Capital</th><th className="num">Saldo capital</th></tr>
          </thead>
          <tbody>
            {p.plan.map((c) => (
              <tr key={c.numero}>
                <td>{c.numero}</td>
                <td>{formatoFecha(c.vencimiento)}</td>
                <td className="num"><b>{soles(c.cuota)}</b></td>
                <td className="num">{soles(c.interes)}</td>
                <td className="num">{soles(c.amortizacion)}</td>
                <td className="num">{soles(c.saldo)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th colSpan={2}>Totales</th><th className="num">{soles(total)}</th><th className="num">{soles(intereses)}</th><th className="num">{soles(p.capital)}</th><th /></tr>
          </tfoot>
        </table>
        </div>
        <p style={{ fontSize: 12, marginTop: 14 }}>
          Puede pagar en cualquiera de nuestras agencias (Chimbote, Trujillo, Chiclayo, Piura y Tumbes) en efectivo, por Yape o por
          transferencia, antes o el mismo día del vencimiento. Pasada la fecha, el cliente queda como moroso y la deuda
          atrasada genera una mora de 1 % diario; si amortiza una parte, la mora se detiene el resto de ese mes y desde el
          mes siguiente vuelve a correr sobre el saldo. Mientras esté moroso no podrá acceder a nuevos préstamos. En efectivo se paga en múltiplos de
          S/ 0.10: los céntimos sueltos de una cuota se redondean a su favor. Puede adelantar cuotas;
          no hay refinanciamiento. Con un año de morosidad sin ningún abono la deuda pasa a cobranza extrajudicial (firma de abogados).
        </p>
        <div className="firma">
          <div>
            {p.cliente.tipo === "empresa" ? (
              <>
                {p.cliente.nombre}<br />RUC {p.cliente.ruc}
                {p.cliente.representante ? <><br />Por la empresa: {p.cliente.representante.nombre} (DNI {p.cliente.representante.dni})</> : null}
              </>
            ) : (
              <>{p.cliente.nombre}<br />DNI {p.cliente.dni}</>
            )}
          </div>
          <div>{p.asesor}<br />Agencia {p.agencia}</div>
        </div>
      </article>
    </>
  );
}
