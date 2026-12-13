import Link from "next/link";
import { formatoFecha } from "@/lib/fechas";
import { ETIQUETA_ESTADO, soles, type Color, type EstadoPrestamo, type Evaluacion } from "@/lib/negocio";
import type { PrestamoCompleto } from "@/lib/repositorio";

export function Leyenda() {
  return (
    <div className="leyenda" aria-label="Leyenda de colores">
      <b>Leyenda:</b>
      <span><i className="muestra m-rojo" />Moroso (cuota vencida sin pagar)</span>
      <span><i className="muestra m-amarillo" />Vence hoy</span>
      <span><i className="muestra m-verde" />Vence esta semana (próximos 7 días)</span>
      <span><i className="muestra m-negro" />Pagado</span>
      <span><i className="muestra m-morado" />Extrajudicial</span>
      <span><i className="muestra m-ninguno" />Vigente al día</span>
    </div>
  );
}

export function Estado({ estado }: { estado: EstadoPrestamo }) {
  return <span className={`etiqueta e-${estado}`}>{ETIQUETA_ESTADO[estado]}</span>;
}

const TEXTO_COLOR: Record<Color, string> = {
  rojo: "Moroso",
  amarillo: "Vence hoy",
  verde: "Vence esta semana",
  negro: "Pagado",
  morado: "Extrajudicial",
  ninguno: "",
};

export function Aviso({ color }: { color: Color }) {
  if (color === "ninguno") return null;
  return <span className={`etiqueta e-${color}`}>{TEXTO_COLOR[color]}</span>;
}

/** Días que faltan para extrajudicial: se avisa cuando quedan 30 días o menos. */
export const AVISO_EXTRAJUDICIAL_DIAS = 30;

/** Estado + aviso de vencimiento + «Mora detenida» + cuenta regresiva a extrajudicial. */
export function Badges({ ev }: { ev: Evaluacion }) {
  const aviso = ev.color === "amarillo" || ev.color === "verde" ? ev.color : "ninguno";
  return (
    <span className="badges">
      <Estado estado={ev.estado} />
      <Aviso color={aviso} />
      {ev.moraDetenidaHasta && (
        <span className="etiqueta detenida" data-badge="mora-detenida" title={`Amortizó parte de lo atrasado: no corre mora hasta el ${formatoFecha(ev.moraDetenidaHasta)}`}>
          Mora detenida
        </span>
      )}
      {ev.moraTopada && (
        <span className="etiqueta detenida" data-badge="mora-topada" title="La mora acumulada llegó al capital pendiente: ya no aumenta">
          Mora en tope
        </span>
      )}
      {ev.diasParaExtrajudicial !== null && ev.diasParaExtrajudicial <= AVISO_EXTRAJUDICIAL_DIAS && (
        <span className="etiqueta cuenta" data-badge="dias-extrajudicial">
          Extrajudicial en {ev.diasParaExtrajudicial} d
        </span>
      )}
    </span>
  );
}

/** Deuda total desglosada: capital pendiente + interés pendiente + mora. */
export function Desglose({ ev }: { ev: Evaluacion }) {
  return (
    <span className="desglose">
      Cap. {soles(ev.capitalPendiente)} · Int. {soles(ev.interesPendiente)}
      {ev.moraPendiente > 0 && <> · <b style={{ color: "var(--rojo)" }}>Mora {soles(ev.moraPendiente)}</b></>}
    </span>
  );
}

export function TablaPrestamos({ lista, hoy }: { lista: PrestamoCompleto[]; hoy: string }) {
  return (
    <div className="tabla-marco">
      <div className="tabla-scroll">
        <table>
          <thead>
            <tr>
              <th>Préstamo</th>
              <th>Cliente</th>
              <th className="num">Capital</th>
              <th>Próximo vencimiento</th>
              <th className="num">Cuota pendiente</th>
              <th className="num" title="Capital pendiente + interés pendiente + mora">Deuda total</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((p) => {
              const prox = p.ev.proximaCuota;
              const href = `/prestamos/${p.id}`;
              return (
                <tr key={p.id} className={`c-${p.ev.color} enlace`} data-estado={p.ev.estado} data-color={p.ev.color} data-codigo={p.codigo}>
                  <td><Link className="cel" href={href}><b>{p.codigo}</b><span className="mini" style={{ display: "block" }}>{p.agencia} · {formatoFecha(p.fecha)}</span></Link></td>
                  <td><Link className="cel cliente-celda" href={href}><b>{p.cliente.nombre}</b><span className="mini">DNI {p.cliente.dni}</span></Link></td>
                  <td className="num">{soles(p.capital)}<span className="mini" style={{ display: "block" }}>{p.plazo} cuotas</span></td>
                  <td>
                    {prox ? <>Cuota {prox.numero}/{p.plazo} · {formatoFecha(prox.vencimiento)}</> : "—"}
                    {p.ev.diasAtraso > 0 && <span style={{ display: "block", color: "var(--rojo)", fontWeight: 700, fontSize: 12.5 }}>{p.ev.diasAtraso} días de atraso</span>}
                    {prox && prox.vencimiento === hoy && <span className="mini" style={{ display: "block" }}>Vence hoy</span>}
                  </td>
                  <td className="num">{prox ? soles(prox.pendiente) : "—"}</td>
                  <td className="num"><b>{soles(p.ev.totalCancelar)}</b><span style={{ display: "block" }}><Desglose ev={p.ev} /></span></td>
                  <td><Badges ev={p.ev} /></td>
                </tr>
              );
            })}
            {lista.length === 0 && (
              <tr><td colSpan={7} className="muted" style={{ textAlign: "center", padding: 24 }}>No hay préstamos para mostrar.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function Errores({ errores }: { errores: string[] }) {
  if (!errores.length) return null;
  return (
    <div className="alerta error" role="alert">
      <b>No se puede continuar:</b>
      <ul>{errores.map((e) => <li key={e}>{e}</li>)}</ul>
    </div>
  );
}
