import Link from "next/link";
import { notFound } from "next/navigation";
import { createHash } from "crypto";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { formatoFecha } from "@/lib/fechas";
import { codigoPrestamo, obtenerComprobante } from "@/lib/repositorio";
import { ETIQUETA_ESTADO, ETIQUETA_MEDIO, soles, type EstadoPrestamo } from "@/lib/negocio";
import {
  establecimiento,
  cadenaQrSunat,
  domicilioEstablecimiento,
  emisor,
  fechaHoraEmision,
  desglosarPago,
  montoEnLetras,
  separarIgv,
  serieCorrelativo,
} from "@/lib/boleta";
import BotonImprimir from "../../componentes/BotonImprimir";
import { sesionLectura } from "@/lib/sesion";

export default async function ComprobantePago({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ nuevo?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  await sesionLectura();
  if (/^\d+$/.test(id) === false) notFound();
  const c = await obtenerComprobante(db(), Number(id));
  if (c === null) notFound();
  const d = c.detalle;
  const otraAgencia = c.agencia_pago !== c.agencia_prestamo;

  // SUNAT: Factura Electrónica (tipo 01, serie F) para RUC 20; Boleta de Venta Electrónica (tipo 03, serie B) para DNI/RUC 10.
  const e = emisor();
  const { tipo, codigoTipo, serie, correlativo } = serieCorrelativo(c.comprobante);
  const esFactura = tipo === "factura" || c.tipo_cliente === "empresa";
  const tipoDocCliente: "6" | "1" = esFactura ? "6" : "1";
  const docCliente = esFactura ? (c.ruc ?? "") : (c.dni ?? "");
  const emision = fechaHoraEmision(c.creado_en);
  // SUNAT: el capital devuelto no es venta (no afecto a IGV); solo el interés es el servicio gravado (o exonerado si es entidad SBS).
  const dg = desglosarPago(d.cuotas, c.interesPorCuota, c.pagadoAntes, c.redondeo, undefined, d.mora ?? 0);
  const { gravada, igv, total } = dg;
  const baseHash =
    e.ruc + "|" + codigoTipo + "|" + serie + "|" + correlativo + "|" + docCliente + "|" +
    total + "|" + emision.fechaIso + " " + emision.hora;
  const hash = createHash("sha256").update(baseHash).digest("base64");
  const cadenaQr = cadenaQrSunat({
    ruc: e.ruc,
    tipoComprobante: codigoTipo,
    serie,
    correlativo,
    igvCentimos: igv,
    totalCentimos: total,
    fechaIso: emision.fechaIso,
    tipoDocCliente,
    docCliente,
    hash,
  });
  const qr = await QRCode.toDataURL(cadenaQr, { margin: 1, width: 176 });

  const items = [
    ...(dg.mora > 0
      ? [{
          descripcion: "Mora (1 % diario sobre la deuda atrasada) — no afecta a IGV",
          valorUnitario: dg.mora,
          precioUnitario: dg.mora,
          importe: dg.mora,
        }]
      : []),
    ...d.cuotas.flatMap((q) => {
      const l = dg.lineas.find((x) => x.numero === q.numero)!;
      const ref = "cuota N.° " + q.numero + " de " + c.plazo + " — Préstamo " + codigoPrestamo(c.prestamo_id) +
        " (venc. " + formatoFecha(q.vencimiento) + ")" + (q.completa ? "" : " — pago parcial");
      const valorInteres = dg.exonerada ? l.interes : separarIgv(l.interes).gravada;
      return [
        ...(l.interes > 0
          ? [{
              descripcion: "Intereses compensatorios, " + ref + (dg.exonerada ? " (exonerado de IGV)" : " (gravado, IGV incluido)"),
              valorUnitario: valorInteres,
              precioUnitario: l.interes,
              importe: l.interes,
            }]
          : []),
        ...(l.capital > 0
          ? [{
              descripcion: "Amortización de capital, " + ref + " (no afecto a IGV)",
              valorUnitario: l.capital,
              precioUnitario: l.capital,
              importe: l.capital,
            }]
          : []),
      ];
    }),
  ];
  if (items.length === 0) {
    items.push({
      descripcion: "Pago de cuota — Préstamo " + codigoPrestamo(c.prestamo_id),
      valorUnitario: c.monto_cuotas,
      precioUnitario: c.monto_cuotas,
      importe: c.monto_cuotas,
    });
  }

  return (
    <main className="contenedor">
      {sp.nuevo === "1" ? (
        <div className="aviso-ok no-imprimir">
          Pago registrado. Entrega {esFactura ? "esta factura electrónica" : "este comprobante"} al cliente.
        </div>
      ) : null}

      {(e.demo || establecimiento(c.agencia_pago).demo) && (
        <div className="aviso-demo" data-testid="aviso-demo-emisor">
          DATOS DE DEMOSTRACIÓN: razón social, RUC o domicilio del emisor no configurados (variables EMISOR_* y AGENCIA_*_DIRECCION). Sin validez tributaria.
        </div>
      )}
      <div className="recibo boleta" data-testid="boleta" data-tipo-comprobante={esFactura ? "factura" : "boleta"}>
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
            <div className="tipo" data-testid="tipo-comprobante">
              {esFactura ? "FACTURA ELECTRÓNICA" : "BOLETA DE VENTA ELECTRÓNICA"}
            </div>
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

        <div className="bloque" data-testid="datos-adquirente">
          {esFactura ? (
            <>
              <div className="par"><span>Razón social</span><span>{c.cliente}</span></div>
              <div className="par"><span>RUC</span><span>{c.ruc}</span></div>
              <div className="par"><span>Dirección</span><span>{c.direccion_cliente ?? "—"}</span></div>
            </>
          ) : (
            <>
              <div className="par"><span>Cliente</span><span>{c.cliente}</span></div>
              <div className="par"><span>DNI</span><span>{c.dni}</span></div>
            </>
          )}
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
              {esFactura ? <th className="der">Valor unitario</th> : null}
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
                {esFactura ? <td className="der">{soles(item.valorUnitario)}</td> : null}
                <td className="der">{soles(item.precioUnitario)}</td>
                <td className="der">{soles(item.importe)}</td>
              </tr>
            ))}
            {c.redondeo > 0 ? (
              <tr>
                <td>1</td>
                <td>ZZ (servicio)</td>
                <td>Descuento por redondeo en efectivo</td>
                {esFactura ? <td className="der">-{soles(c.redondeo)}</td> : null}
                <td className="der">-{soles(c.redondeo)}</td>
                <td className="der">-{soles(c.redondeo)}</td>
              </tr>
            ) : null}
          </tbody>
        </table>

        <div className="totales">
          <div className="par"><span>Op. no afecta (capital{dg.mora > 0 ? " y mora" : ""})</span><span data-testid="op-inafecta">{soles(dg.inafecta)}</span></div>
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
            <div className="muted cadena-qr" data-testid="cadena-qr">{cadenaQr}</div>
            <p className="leyenda">
              Representación impresa de la {esFactura ? "factura electrónica" : "boleta de venta electrónica"},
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
