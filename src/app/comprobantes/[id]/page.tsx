import Link from "next/link";
import { notFound } from "next/navigation";
import { createHash } from "crypto";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { formatoFecha } from "@/lib/fechas";
import { codigoPrestamo, obtenerComprobante } from "@/lib/repositorio";
import { ETIQUETA_ESTADO, ETIQUETA_MEDIO, soles, type EstadoPrestamo } from "@/lib/negocio";
import {
  cadenaQrSunat,
  domicilioEstablecimiento,
  emisor,
  fechaHoraEmision,
  desglosarPago,
  montoEnLetras,
  serieCorrelativo,
} from "@/lib/boleta";
import BotonImprimir from "../../componentes/BotonImprimir";
import { sesionLectura } from "@/lib/sesion";

export default async function ComprobantePago({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ nuevo?: string; mp?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  await sesionLectura();
  if (/^\d+$/.test(id) === false) notFound();
  const c = await obtenerComprobante(db(), Number(id));
  if (c === null) notFound();
  const d = c.detalle;
  const otraAgencia = c.agencia_pago !== c.agencia_prestamo;

  // Boleta de venta electrónica SUNAT (tipo 03), serie B de la agencia.
  const e = emisor();
  const { serie, correlativo } = serieCorrelativo(c.comprobante);
  const emision = fechaHoraEmision(c.creado_en);
  // SUNAT: el capital devuelto no es venta (no afecto a IGV); solo el interés es el servicio gravado (o exonerado si es entidad SBS).
  const dg = desglosarPago(d.cuotas, c.interesPorCuota, c.pagadoAntes, c.redondeo);
  const { gravada, igv, total } = dg;
  const baseHash =
    e.ruc + "|03|" + serie + "|" + correlativo + "|" + c.dni + "|" +
    total + "|" + emision.fechaIso + " " + emision.hora;
  const hash = createHash("sha256").update(baseHash).digest("base64");
  const cadenaQr = cadenaQrSunat({
    ruc: e.ruc, serie, correlativo,
    igvCentimos: igv, totalCentimos: total,
    fechaIso: emision.fechaIso, dniCliente: c.dni, hash,
  });
  const qr = await QRCode.toDataURL(cadenaQr, { margin: 1, width: 176 });

  const items = d.cuotas.flatMap((q) => {
    const l = dg.lineas.find((x) => x.numero === q.numero)!;
    const ref = "cuota N.° " + q.numero + " de " + c.plazo + " — Préstamo " + codigoPrestamo(c.prestamo_id) +
      " (venc. " + formatoFecha(q.vencimiento) + ")" + (q.completa ? "" : " — pago parcial");
    return [
      ...(l.interes > 0 ? [{ descripcion: "Intereses compensatorios, " + ref + (dg.exonerada ? " (exonerado de IGV)" : " (gravado, IGV incluido)"), importe: l.interes }] : []),
      ...(l.capital > 0 ? [{ descripcion: "Amortización de capital, " + ref + " (no afecto a IGV)", importe: l.capital }] : []),
    ];
  });
  if (items.length === 0) {
    items.push({
      descripcion: "Pago de cuota — Préstamo " + codigoPrestamo(c.prestamo_id),
      importe: c.monto_cuotas,
    });
  }

  return (
    <main className="contenedor">
      {sp.nuevo === "1" ? (
        <div className="aviso-ok no-imprimir">
          Pago registrado. Entrega este comprobante al cliente.
        </div>
      ) : null}
      {sp.mp === "1" ? (
        <div className="aviso-ok no-imprimir">
          Pago con Mercado Pago confirmado. Entrega este comprobante al cliente.
        </div>
      ) : null}

      <div className="recibo boleta" data-testid="boleta">
        <div className="cabecera">
          <div>
            <div className="empresa">{e.razonSocial}</div>
            <div className="muted" style={{ fontSize: 12 }}>
              Nombre comercial: {e.nombreComercial}
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              Domicilio fiscal: {e.domicilioFiscal}
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              Establecimiento: Agencia {c.agencia_pago} —{" "}
              {domicilioEstablecimiento(c.agencia_pago)}
            </div>
          </div>
          <div className="caja-ruc">
            <div>RUC {e.ruc}</div>
            <div className="tipo">BOLETA DE VENTA ELECTRÓNICA</div>
            <div className="numero" data-testid="nro-comprobante">
              {serie}-{correlativo}
            </div>
          </div>
        </div>

        <div className="bloque">
          <div className="par"><span>Fecha de emisión</span><span>{emision.fecha}</span></div>
          <div className="par"><span>Hora de emisión</span><span>{emision.hora}</span></div>
          <div className="par"><span>Moneda</span><span>SOL (PEN)</span></div>
          <div className="par"><span>Forma de pago</span><span>Contado</span></div>
          <div className="par">
            <span>Medio de pago</span>
            <span>
              {ETIQUETA_MEDIO[c.medio] ?? c.medio}
              {d.bancoOrigen ? " desde " + d.bancoOrigen : ""}
              {c.nro_operacion ? " · Op. " + c.nro_operacion : ""}
            </span>
          </div>
        </div>

        <div className="bloque">
          <div className="par"><span>Cliente</span><span>{c.cliente}</span></div>
          <div className="par"><span>DNI</span><span>{c.dni}</span></div>
          <div className="par">
            <span>Préstamo</span>
            <span>{codigoPrestamo(c.prestamo_id)} · Capital {soles(c.capital)} · {c.plazo} meses</span>
          </div>
          <div className="par">
            <span>Agencia del préstamo</span>
            <span>
              {c.agencia_prestamo}
              {otraAgencia ? " (pagado en " + c.agencia_pago + ")" : ""}
            </span>
          </div>
          <div className="par"><span>Atendido por</span><span>{c.usuario}</span></div>
        </div>

        <table className="tabla detalle-boleta">
          <thead>
            <tr>
              <th>Cantidad</th>
              <th>Unidad</th>
              <th>Descripción</th>
              <th className="der">Precio unitario</th>
              <th className="der">Importe</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, i) => (
              <tr key={i}>
                <td>1</td>
                <td>ZZ (servicio)</td>
                <td>{item.descripcion}</td>
                <td className="der">{soles(item.importe)}</td>
                <td className="der">{soles(item.importe)}</td>
              </tr>
            ))}
            {c.redondeo > 0 ? (
              <tr>
                <td>1</td>
                <td>ZZ (servicio)</td>
                <td>Descuento por redondeo en efectivo</td>
                <td className="der">-{soles(c.redondeo)}</td>
                <td className="der">-{soles(c.redondeo)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>

        <div className="totales">
          <div className="par"><span>Op. no afecta (amortización de capital)</span><span data-testid="op-inafecta">{soles(dg.inafecta)}</span></div>
          {dg.exonerada > 0 ? <div className="par"><span>Op. exonerada (intereses)</span><span>{soles(dg.exonerada)}</span></div> : null}
          <div className="par"><span>Op. gravada (intereses)</span><span data-testid="op-gravada">{soles(gravada)}</span></div>
          <div className="par"><span>IGV (18 %)</span><span>{soles(igv)}</span></div>
          <div className="par total">
            <span>Importe total (PEN)</span>
            <span data-testid="total-comprobante">{soles(total)}</span>
          </div>
        </div>
        <div className="letras">{montoEnLetras(total)}</div>

        <div className="bloque">
          <div className="par"><span>Deuda antes del pago</span><span>{soles(d.deudaAntes)}</span></div>
          <div className="par"><span>Saldo después del pago</span><span>{soles(d.saldoDespues)}</span></div>
          <div className="par">
            <span>Estado del préstamo</span>
            <span>{ETIQUETA_ESTADO[d.estadoDespues as EstadoPrestamo] ?? d.estadoDespues}</span>
          </div>
          {d.proximaCuota ? (
            <div className="par">
              <span>Próxima cuota</span>
              <span>
                N.° {d.proximaCuota.numero} · vence {formatoFecha(d.proximaCuota.vencimiento)} ·{" "}
                {soles(d.proximaCuota.pendiente)}
              </span>
            </div>
          ) : null}
        </div>

        <div className="pie-boleta">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={"Código QR SUNAT " + serie + "-" + correlativo} width={132} height={132} />
          <div>
            <div className="hash">Resumen (hash): {hash}</div>
            <div className="muted cadena-qr">{cadenaQr}</div>
            <p className="leyenda">
              Representación impresa de la boleta de venta electrónica,
              autorizada por la SUNAT mediante la Resolución de
              Superintendencia N.° 097-2012/SUNAT. Consulte su comprobante
              con el RUC, la serie y el correlativo indicados.
            </p>
          </div>
        </div>
      </div>

      <div className="acciones no-imprimir" style={{ marginTop: 16 }}>
        <BotonImprimir />
        <Link className="btn secundario" href={"/prestamos/" + c.prestamo_id}>
          Volver al préstamo
        </Link>
        <Link className="btn secundario" href="/cobranza">
          Cobranza del día
        </Link>
      </div>
    </main>
  );
}
