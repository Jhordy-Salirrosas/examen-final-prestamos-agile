import { formatoFecha } from "@/lib/fechas";
import { soles } from "@/lib/negocio";
import { MARCA_BORRADOR, POR_COMPLETAR, type ContratoArmado } from "@/lib/contrato";

/** Resalta los campos que deben completarse a mano antes de firmar. */
function Texto({ t }: { t: string }) {
  const partes = t.split(POR_COMPLETAR);
  return (
    <>
      {partes.map((p, i) => (
        <span key={i}>
          {p}
          {i < partes.length - 1 && <mark className="por-completar" data-testid="por-completar">{POR_COMPLETAR}</mark>}
        </span>
      ))}
    </>
  );
}

/** Contrato de préstamo imprimible (vista previa antes de registrar o contrato del préstamo registrado). */
export default function Contrato({ c }: { c: ContratoArmado }) {
  const d = c.datos;
  const cli = d.cliente;
  const esEmpresa = cli.tipo === "empresa";
  const r = c.resumen;
  const totalCuotas = d.plan.reduce((a, x) => a + x.cuota, 0);
  const totalInteres = d.plan.reduce((a, x) => a + x.interes, 0);
  return (
    <article className="documento contrato" data-testid="contrato" data-borrador={c.borrador ? "si" : "no"}>
      <header className="membrete">
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <span className="logo-doc">CN</span>
          <div>
            <div className="empresa">{d.emisor.razonSocial}</div>
            <div className="muted">RUC {d.emisor.ruc} · Domicilio fiscal: {d.emisor.domicilioFiscal}</div>
            <div className="muted">Agencia {d.agencia}: {d.direccionAgencia}</div>
          </div>
        </div>
        <div className="derecha">
          <b>{c.titulo}</b>
          {c.numero ? (
            <>
              <div>Contrato N.° <b data-testid="numero-contrato">{c.numero}</b></div>
              <div>Préstamo {d.codigo}</div>
              <div>Fecha de desembolso: <b data-testid="fecha-desembolso">{c.fechaDesembolso}</b></div>
            </>
          ) : (
            <div data-testid="numero-contrato">Sin número: se asigna al registrar</div>
          )}
          <div>{c.lugarFecha}</div>
        </div>
      </header>

      {c.datosDemo && (
        <div className="aviso-demo" data-testid="aviso-demo-emisor">
          DATOS DE DEMOSTRACIÓN: razón social, RUC o domicilio del prestamista o de la agencia no configurados
          (variables EMISOR_* y AGENCIA_*_DIRECCION). Configúrelos antes de usar el contrato.
        </div>
      )}
      {c.borrador && <div className="contrato-borrador" data-testid="marca-borrador">{MARCA_BORRADOR}</div>}
      {c.domicilioPorCompletar && (
        <div className="aviso-completar" data-testid="aviso-domicilio">
          El domicilio de EL CLIENTE no está registrado en el sistema: complételo a mano antes de firmar.
        </div>
      )}

      <p className="contrato-intro">
        Conste por el presente documento el contrato de préstamo de dinero (mutuo) que celebran las partes identificadas en la
        cláusula primera, con la hoja resumen y el cronograma de pagos que forman parte de él, en los términos siguientes:
      </p>

      <section className="hoja-resumen" data-testid="hoja-resumen">
        <h3>Hoja resumen</h3>
        <table>
          <tbody>
            {r.filas.map((f) => (
              <tr key={f.concepto} className={f.destacada ? "destacada" : undefined}>
                <th>{f.concepto}</th>
                <td><b>{f.valor}</b>{f.detalle && <span className="detalle"> · {f.detalle}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="clausulas">
        {c.clausulas.map((cl) => (
          <div key={cl.numero} className="clausula" data-clausula={cl.numero}>
            <h4>{cl.ordinal}. {cl.titulo}</h4>
            {cl.parrafos.map((p, i) => <p key={i} data-testid={cl.numero === 1 ? (i === 0 ? "parte-prestamista" : "parte-cliente") : undefined}><Texto t={p} /></p>)}
          </div>
        ))}
      </section>

      <section className="anexo-cronograma">
        <h3>Anexo: cronograma de pagos</h3>
        <p className="muted" style={{ margin: "0 0 4px" }}>
          {r.numeroCuotas} cuota(s) cada 30 días · TEA {r.tea} · TCEA <span data-testid="tcea">{r.tcea}</span> · sin comisiones ni gastos
        </p>
        <table>
          <thead>
            <tr><th>N.°</th><th>Vencimiento</th><th className="num">Capital</th><th className="num">Interés</th><th className="num">Cuota</th><th className="num">Saldo</th></tr>
          </thead>
          <tbody>
            {d.plan.map((x) => (
              <tr key={x.numero}>
                <td>{x.numero}</td>
                <td>{formatoFecha(x.vencimiento)}</td>
                <td className="num">{soles(x.amortizacion)}</td>
                <td className="num">{soles(x.interes)}</td>
                <td className="num"><b>{soles(x.cuota)}</b></td>
                <td className="num">{soles(x.saldo)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th colSpan={2}>Totales</th><th className="num">{soles(d.capital)}</th><th className="num">{soles(totalInteres)}</th><th className="num">{soles(totalCuotas)}</th><th /></tr>
          </tfoot>
        </table>
      </section>

      <section className="cierre-firmas" data-testid="firmas">
        <p className="contrato-cierre">
          En señal de conformidad, las partes firman el presente contrato en dos ejemplares, en <b data-testid="lugar-fecha-firma">{c.lugarFecha}</b>.
        </p>
        <div className="contrato-firmas">
          <div className="firma-bloque" data-testid="firma-cliente">
            <div className="espacios">
              {esEmpresa && <div className="huella sello" aria-label="Sello de la empresa">Sello de la empresa</div>}
              <div className="huella" aria-label="Huella digital">Huella</div>
            </div>
            <div className="linea">
              {esEmpresa ? (
                <>
                  <b>EL CLIENTE (titular y deudor): {cli.nombre}</b><br />RUC {cli.ruc}
                  <br />Firma su representante legal: {cli.representante ? `${cli.representante.nombre} · DNI ${cli.representante.dni}` : "__________________ DNI ________"}
                  {cli.representante?.cargo ? <><br />{cli.representante.cargo}</> : null}
                  <br /><span className="muted">En representación de la empresa, no a título personal</span>
                </>
              ) : (
                <><b>EL CLIENTE: {cli.nombre}</b><br />DNI {cli.dni}</>
              )}
            </div>
          </div>
          <div className="firma-bloque" data-testid="firma-asesor">
            <div className="espacios"><div className="huella sello" aria-label="Sello de la agencia">Sello de la agencia</div></div>
            <div className="linea">
              <b>LA EMPRESA: {d.emisor.razonSocial}</b><br />Asesor(a): {d.asesor}<br />Agencia {d.agencia}
            </div>
          </div>
        </div>
      </section>
    </article>
  );
}
