import Link from "next/link";
import { formatoFecha } from "@/lib/fechas";
import { soles, type Arqueo } from "@/lib/negocio";
import { ETIQUETA_MOVIMIENTO, precintoHermes, type Caja, type Movimiento } from "@/lib/caja";

const MEDIO: Record<string, string> = { efectivo: "Efectivo", yape: "Yape", transferencia: "Transferencia" };
const SUMA = new Set(["apertura", "remesa_ingreso", "cobro"]);

export const hora = (ts: string) =>
  new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ts));

export function EtiquetaHermes({ codigoRemesa, responsable }: { codigoRemesa: string; responsable: string }) {
  const precinto = precintoHermes(codigoRemesa);
  return (
    <div className="etiqueta-hermes" data-testid="etiqueta-hermes">
      <span className="etiqueta e-hermes">Hermes</span>
      <span><b>Remesa:</b> <code>{codigoRemesa}</code></span>
      <span><b>Precinto:</b> <code>{precinto}</code></span>
      <span><b>Responsable:</b> {responsable}</span>
    </div>
  );
}

export function ResumenArqueo({ a, caja }: { a: Arqueo; caja?: Caja }) {
  const cerrada = caja?.estado === "cerrada";
  return (
    <section className="kpis" aria-label="Arqueo">
      <div className="kpi azul">
        <div className="t"><i className="punto" />Saldo inicial</div>
        <div className="v">{soles(a.saldoInicial)}</div>
        <div className="s">
          {caja ? <>Hermes · Remesa {caja.codigo_remesa} · Precinto {precintoHermes(caja.codigo_remesa)}</> : "Remesa de apertura"}
        </div>
      </div>
      <div className="kpi azul"><div className="t"><i className="punto" />Remesas</div><div className="v">{soles(a.remesasIngreso - a.remesasSalida)}</div><div className="s">+{soles(a.remesasIngreso)} / −{soles(a.remesasSalida)}</div></div>
      <div className="kpi verde"><div className="t"><i className="punto" />Cobros en efectivo</div><div className="v">{soles(a.cobrosEfectivo)}</div><div className="s">Yape/transferencia: <b>{soles(a.cobrosDigitales)}</b> (no entra a caja)</div></div>
      <div className="kpi rojo"><div className="t"><i className="punto" />Desembolsos</div><div className="v">{soles(a.desembolsos)}</div><div className="s">Préstamos entregados en efectivo</div></div>
      <div className="kpi negro" data-kpi="esperado"><div className="t"><i className="punto" />Efectivo esperado</div><div className="v">{soles(cerrada ? caja!.esperado! : a.esperado)}</div><div className="s">Inicial + remesas + cobros − desembolsos</div></div>
      {cerrada && (
        <div className={`kpi ${caja!.diferencia === 0 ? "verde" : "rojo"}`} data-kpi="diferencia">
          <div className="t"><i className="punto" />Declarado / diferencia</div>
          <div className="v">{soles(caja!.declarado!)}</div>
          <div className="s">Diferencia <b>{caja!.diferencia! > 0 ? "+" : ""}{soles(caja!.diferencia!)}</b> · {caja!.diferencia === 0 ? "cuadra" : caja!.diferencia! > 0 ? "sobrante" : "faltante"}</div>
        </div>
      )}
    </section>
  );
}

export function TablaMovimientos({ movs, enlaces = true }: { movs: Movimiento[]; enlaces?: boolean }) {
  let saldo = 0;
  return (
    <div className="tabla-marco"><div className="tabla-scroll">
      <table data-testid="movimientos-caja">
        <thead>
          <tr><th>Hora</th><th>Movimiento</th><th>Referencia</th><th>Medio</th><th className="num">Ingreso</th><th className="num">Egreso</th><th className="num">Efectivo en caja</th></tr>
        </thead>
        <tbody>
          {movs.map((m) => {
            const suma = SUMA.has(m.tipo);
            if (m.medio === "efectivo") saldo += suma ? m.monto : -m.monto;
            const ref = enlaces && m.pago_id ? <Link href={`/comprobantes/${m.pago_id}`}>{m.referencia}</Link>
              : enlaces && m.prestamo_id ? <Link href={`/prestamos/${m.prestamo_id}`}>{m.referencia}</Link>
              : m.referencia ?? "—";
            return (
              <tr key={m.id} data-tipo={m.tipo}>
                <td>{hora(m.creado_en)}</td>
                <td>{ETIQUETA_MOVIMIENTO[m.tipo]}</td>
                <td>{ref}</td>
                <td>{MEDIO[m.medio]}</td>
                <td className="num">{suma ? soles(m.monto) : ""}</td>
                <td className="num">{suma ? "" : soles(m.monto)}</td>
                <td className="num">{m.medio === "efectivo" ? soles(saldo) : <span className="mini">no afecta</span>}</td>
              </tr>
            );
          })}
          {movs.length === 0 && <tr><td colSpan={7} className="muted" style={{ textAlign: "center" }}>Sin movimientos.</td></tr>}
        </tbody>
      </table>
    </div></div>
  );
}

export function Denominaciones({ caja }: { caja: Caja }) {
  if (!caja.denominaciones) return null;
  const filas = Object.entries(caja.denominaciones).sort((a, b) => Number(b[0]) - Number(a[0]));
  return (
    <table className="tabla-mini">
      <thead><tr><th>Denominación</th><th className="num">Cantidad</th><th className="num">Importe</th></tr></thead>
      <tbody>
        {filas.map(([v, n]) => <tr key={v}><td>S/ {v}</td><td className="num">{n}</td><td className="num">{soles(Math.round(Number(v) * 100) * n)}</td></tr>)}
      </tbody>
      <tfoot><tr><td colSpan={2}><b>Total declarado</b></td><td className="num"><b>{soles(caja.declarado ?? 0)}</b></td></tr></tfoot>
    </table>
  );
}

export const tituloCaja = (c: Caja) => `Caja ${c.agencia} · ${formatoFecha(c.fecha)}`;
