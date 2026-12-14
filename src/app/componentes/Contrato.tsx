import { formatoFecha } from "@/lib/fechas";
import { soles } from "@/lib/negocio";
import type { ContratoArmado } from "@/lib/contrato";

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
      <header>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <span className="logo-doc">CN</span>
          <div>
            <div className="empresa">{d.emisor.razonSocial}</div>
            <div className="muted">RUC {d.emisor.ruc} · Agencia {d.agencia}</div>
            <div className="muted">{d.direccionAgencia}</div>
          </div>
        </div>
        <div className="derecha">
          <b>{c.titulo}</b>
          <div>Contrato N.° <b data-testid="numero-contrato">{c.numero}</b></div>
          {d.codigo && <div>Préstamo {d.codigo}</div>}
          <div>{c.lugarFecha}</div>
        </div>
      </header>

      {c.borrador && (
        <div className="contrato-borrador" data-testid="marca-borrador">
          VISTA PREVIA · sin valor hasta registrar el préstamo y firmar. El número de contrato se asigna al registrar.
        </div>
      )}

      <p className="contrato-intro">
        Conste por el presente documento el contrato de préstamo de dinero (mutuo) que celebran, de una parte,{" "}
        <span data-testid="parte-prestamista">{c.partes.prestamista}</span> Y, de la otra parte,{" "}
        <span data-testid="parte-cliente">{c.partes.cliente}</span> Ambas partes acuerdan lo siguiente:
      </p>

      <section className="hoja-resumen" data-testid="hoja-resumen">
        <h3>Hoja resumen</h3>
        <div className="hr-grid">
          <div><span>Monto del préstamo</span><b>{r.capital}</b><small>{r.capitalLetras}</small></div>
          <div><span>Cuota (cada 30 días)</span><b>{r.cuota}</b><small>{r.numeroCuotas} cuota(s)</small></div>
          <div><span>Total de intereses</span><b>{r.totalIntereses}</b></div>
          <div><span>Total a pagar</span><b>{r.totalPagar}</b><small>{r.totalPagarLetras}</small></div>
          <div><span>TEA (fija)</span><b>{r.tea}</b><small>Tasa por 30 días {r.tasaPeriodo}</small></div>
          <div><span>TCEA</span><b data-testid="tcea">{r.tcea}</b><small>Sin comisiones ni seguros</small></div>
          <div><span>Mora</span><b>{r.moraDiaria} diario</b><small>Sobre la cuota vencida</small></div>
          <div><span>Primera / última cuota</span><b>{r.primeraCuota}</b><small>hasta {r.ultimaCuota}</small></div>
        </div>
      </section>

      <section className="clausulas">
        {c.clausulas.map((cl) => (
          <div key={cl.numero} className="clausula" data-clausula={cl.numero}>
            <h4>{cl.ordinal}. {cl.titulo}</h4>
            {cl.parrafos.map((p, i) => <p key={i}>{p}</p>)}
          </div>
        ))}
      </section>

      <section className="anexo-cronograma">
        <h3>Anexo: cronograma de pagos</h3>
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

      <p className="contrato-cierre">
        En señal de conformidad, las partes firman el presente contrato en dos ejemplares en {c.lugarFecha}.
      </p>

      <div className="contrato-firmas">
        <div className="firma-bloque">
          <div className="huella" aria-label="Huella digital">Huella</div>
          <div className="linea">
            {esEmpresa ? (
              <>
                <b>EL CLIENTE: {cli.nombre}</b><br />RUC {cli.ruc}
                <br />Representante legal: {cli.representante ? `${cli.representante.nombre} · DNI ${cli.representante.dni}` : "______________________ DNI ________"}
                {cli.representante?.cargo ? <><br />{cli.representante.cargo}</> : null}
                <br /><span className="muted">Firma y sello de la empresa</span>
              </>
            ) : (
              <>
                <b>EL CLIENTE: {cli.nombre}</b><br />DNI {cli.dni}
              </>
            )}
          </div>
        </div>
        <div className="firma-bloque">
          <div className="huella sello" aria-label="Sello de la agencia">Sello</div>
          <div className="linea">
            <b>LA EMPRESA: {d.emisor.razonSocial}</b><br />Asesor(a): {d.asesor}<br />Agencia {d.agencia}
          </div>
        </div>
      </div>
    </article>
  );
}
