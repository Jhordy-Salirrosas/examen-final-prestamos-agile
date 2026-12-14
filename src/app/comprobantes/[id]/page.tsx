import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatoFecha } from "@/lib/fechas";
import { codigoPrestamo, obtenerComprobante } from "@/lib/repositorio";
import { ETIQUETA_ESTADO, soles, type EstadoPrestamo } from "@/lib/negocio";
import BotonImprimir from "../../componentes/BotonImprimir";
import { sesionLectura } from "@/lib/sesion";
import { ETIQUETA_MEDIO } from "@/lib/negocio";

const MEDIO = ETIQUETA_MEDIO;

export default async function ComprobantePago({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ nuevo?: string; mp?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  await sesionLectura();
  const c = await obtenerComprobante(db(), Number(id));
  if (!c) notFound();
  const d = c.detalle;
  const otraAgencia = c.agencia_pago !== c.agencia_prestamo;
  return (
    <>
      {sp.nuevo && <div className="alerta ok no-imprimir" style={{ maxWidth: 430, margin: "0 auto 12px" }}>{sp.mp === "aprobado" ? "Pago aprobado por Mercado Pago y registrado. " : "Pago registrado. "}Entregue este comprobante al cliente.</div>}
      <div className="acciones-doc" style={{ maxWidth: 430 }}>
        <BotonImprimir texto="Imprimir comprobante" />
        <Link href={`/prestamos/${c.prestamo_id}`} className="boton sec">Volver al préstamo</Link>
      </div>
      <article className="recibo" style={{ marginTop: 22, marginBottom: 22 }}>
        <div className="cab">
          <div className="logo">CN</div>
          <div className="empresa">Préstamos Costa Norte</div>
          <div className="muted" style={{ fontSize: 12 }}>Agencia {c.agencia_pago} · Préstamos personales a sola firma</div>
          <div className="tipo">COMPROBANTE DE PAGO</div>
          <div className="numero" data-testid="nro-comprobante">{c.comprobante}</div>
        </div>

        <div className="bloque">
          <div className="par"><span>Fecha</span><span>{formatoFecha(c.fecha)}</span></div>
          <div className="par"><span>Cliente</span><span>{c.cliente}</span></div>
          <div className="par"><span>DNI</span><span>{c.dni}</span></div>
          <div className="par"><span>Préstamo</span><span>{codigoPrestamo(c.prestamo_id)} · agencia {c.agencia_prestamo}</span></div>
          <div className="par"><span>Medio de pago</span><span>{MEDIO[c.medio]}{c.nro_operacion ? ` · Op. ${c.nro_operacion}` : ""}</span></div>
          <div className="par"><span>Atendido por</span><span>{c.usuario}</span></div>
          {otraAgencia && <div className="par"><span>Nota</span><span>Pagado en una agencia distinta a la del préstamo</span></div>}
        </div>

        <div className="bloque">
          <table>
            <thead><tr><th>Concepto</th><th className="num">Importe</th></tr></thead>
            <tbody>
              {d.cuotas.map((q) => (
                <tr key={q.numero}>
                  <td>
                    Cuota {q.numero} (vence {formatoFecha(q.vencimiento)}){" "}
                    {q.completa
                      ? q.monto < q.cuota ? `— saldo final de la cuota de ${soles(q.cuota)} (cancelada)` : "— cancelada"
                      : `— pago parcial de la cuota de ${soles(q.cuota)}`}
                  </td>
                  <td className="num">{soles(q.monto)}</td>
                </tr>
              ))}
              {(d.redondeo ?? 0) > 0 && (
                <tr data-testid="comprobante-redondeo"><td>Redondeo a favor del cliente (efectivo, céntimos sueltos)</td><td className="num">-{soles(d.redondeo!)}</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="total">
          <span style={{ fontWeight: 800, letterSpacing: ".06em" }}>TOTAL PAGADO</span>
          <b>{soles(c.monto)}</b>
        </div>

        <div className="bloque" style={{ borderBottom: 0 }}>
          <div className="par"><span>Deuda antes del pago</span><span>{soles(d.deudaAntes)}</span></div>
          <div className="par"><span>Saldo pendiente</span><span>{soles(d.saldoDespues)}</span></div>
          <div className="par"><span>Estado del préstamo</span><span>{ETIQUETA_ESTADO[d.estadoDespues as EstadoPrestamo] ?? d.estadoDespues}</span></div>
          {d.proximaCuota && (
            <div className="par">
              <span>{d.proximaCuota.vencimiento < c.fecha ? "Cuota vencida pendiente" : "Próximo pago"}</span>
              <span>Cuota {d.proximaCuota.numero}: {soles(d.proximaCuota.pendiente)} (vence {formatoFecha(d.proximaCuota.vencimiento)})</span>
            </div>
          )}
        </div>
        <div className="sello">{d.estadoDespues === "pagado" ? "CANCELADO" : "PAGADO"}</div>
        <p className="gracias">Gracias por su pago. Conserve este comprobante.<br />Préstamos Costa Norte · Chimbote · Trujillo · Chiclayo · Piura · Tumbes</p>
      </article>
    </>
  );
}
