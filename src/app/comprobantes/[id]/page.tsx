import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatoFecha } from "@/lib/fechas";
import { codigoPrestamo, obtenerComprobante } from "@/lib/repositorio";
import { ETIQUETA_ESTADO, soles, type EstadoPrestamo } from "@/lib/negocio";
import BotonImprimir from "../../componentes/BotonImprimir";

const MEDIO: Record<string, string> = { efectivo: "Efectivo", yape: "Yape", transferencia: "Transferencia bancaria" };

export default async function ComprobantePago({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ nuevo?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const c = await obtenerComprobante(db(), Number(id));
  if (!c) notFound();
  const d = c.detalle;
  return (
    <>
      {sp.nuevo && <div className="alerta ok no-imprimir" style={{ maxWidth: 440, margin: "0 auto 12px" }}>Pago registrado. Entregue este comprobante al cliente.</div>}
      <div className="acciones-doc" style={{ maxWidth: 440 }}>
        <BotonImprimir texto="Imprimir comprobante" />
        <Link href={`/prestamos/${c.prestamo_id}`} className="boton sec">Volver al préstamo</Link>
      </div>
      <article className="documento ticket">
        <header>
          <div>
            <div className="empresa">Préstamos Costa Norte</div>
            <div className="muted">Agencia {c.agencia_pago}</div>
          </div>
          <div className="derecha">
            <b>COMPROBANTE DE PAGO</b>
            <div data-testid="nro-comprobante">{c.comprobante}</div>
          </div>
        </header>
        <dl className="dl">
          <dt>Fecha</dt><dd>{formatoFecha(c.fecha)}</dd>
          <dt>Cliente</dt><dd>{c.cliente}</dd>
          <dt>DNI</dt><dd>{c.dni}</dd>
          <dt>Préstamo</dt><dd>{codigoPrestamo(c.prestamo_id)} (agencia {c.agencia_prestamo})</dd>
          <dt>Medio de pago</dt><dd>{MEDIO[c.medio]}{c.nro_operacion ? ` · Op. ${c.nro_operacion}` : ""}</dd>
          <dt>Atendido por</dt><dd>{c.usuario}</dd>
        </dl>
        <table style={{ marginTop: 12 }}>
          <thead><tr><th>Concepto</th><th className="num">Importe</th></tr></thead>
          <tbody>
            {d.mora > 0 && <tr><td>Mora (1 % diario)</td><td className="num">{soles(d.mora)}</td></tr>}
            {d.cuotas.map((q) => (
              <tr key={q.numero}>
                <td>Cuota {q.numero} (vence {formatoFecha(q.vencimiento)}) {q.completa ? "— cancelada" : "— pago parcial"}</td>
                <td className="num">{soles(q.monto)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th>TOTAL PAGADO</th><th className="num">{soles(c.monto)}</th></tr>
          </tfoot>
        </table>
        <dl className="dl" style={{ marginTop: 12 }}>
          <dt>Deuda antes del pago</dt><dd>{soles(d.deudaAntes)}</dd>
          <dt>Saldo pendiente</dt><dd>{soles(d.saldoDespues)}</dd>
          <dt>Estado del préstamo</dt><dd>{ETIQUETA_ESTADO[d.estadoDespues as EstadoPrestamo] ?? d.estadoDespues}</dd>
          {d.proximaCuota && <><dt>{d.proximaCuota.vencimiento < c.fecha ? "Cuota vencida pendiente" : "Próximo pago"}</dt><dd>Cuota {d.proximaCuota.numero}: {soles(d.proximaCuota.pendiente)} (vence {formatoFecha(d.proximaCuota.vencimiento)})</dd></>}
        </dl>
        {d.moraDetenidaHasta && (
          <p style={{ fontSize: 12 }}>Amortización parcial de deuda atrasada: la mora queda detenida hasta el {formatoFecha(d.moraDetenidaHasta)}.</p>
        )}
        <p className="muted" style={{ fontSize: 11, marginTop: 16, textAlign: "center" }}>Gracias por su pago. Conserve este comprobante.</p>
      </article>
    </>
  );
}
