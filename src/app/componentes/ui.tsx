import { ETIQUETA_ESTADO, type Color, type EstadoPrestamo } from "@/lib/negocio";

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

export function Errores({ errores }: { errores: string[] }) {
  if (!errores.length) return null;
  return (
    <div className="alerta error" role="alert">
      <b>No se puede continuar:</b>
      <ul>{errores.map((e) => <li key={e}>{e}</li>)}</ul>
    </div>
  );
}
