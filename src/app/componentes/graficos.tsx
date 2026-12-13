// Gráficos SVG propios (sin librerías). Se dibujan en el servidor con los datos de Supabase.
// Cada marca lleva <title> (tooltip al pasar el mouse) y cada gráfico su leyenda y etiquetas de valor.

export interface Serie { nombre: string; color: string }

const fmtCorto = (centimos: number) => {
  const s = centimos / 100;
  if (s >= 1000) return `S/ ${(s / 1000).toLocaleString("es-PE", { maximumFractionDigits: 1 })} mil`;
  return `S/ ${Math.round(s).toLocaleString("es-PE")}`;
};
const fmtSoles = (centimos: number) =>
  `S/ ${(centimos / 100).toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Escala "bonita" para el eje: 1, 2 o 5 × 10^n. */
function maximoEje(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export function Leyenda({ series }: { series: Serie[] }) {
  return (
    <div className="leyenda" style={{ marginBottom: 10 }}>
      {series.map((s) => (
        <span key={s.nombre}><i className="muestra" style={{ background: s.color }} />{s.nombre}</span>
      ))}
    </div>
  );
}

/** Barras horizontales apiladas (una fila por categoría). Valores en céntimos. */
export function BarrasApiladas({
  titulo,
  series,
  filas,
}: {
  titulo: string;
  series: Serie[];
  filas: { etiqueta: string; valores: number[] }[];
}) {
  const W = 380, etiquetaW = 70, totalW = 70, alto = 24, gap = 12, top = 4;
  const plotW = W - etiquetaW - totalW;
  const max = maximoEje(Math.max(1, ...filas.map((f) => f.valores.reduce((a, b) => a + b, 0))));
  const H = top + filas.length * (alto + gap);
  return (
    <figure style={{ margin: 0 }}>
      {series.length > 1 && <Leyenda series={series} />}
      <svg className="grafico" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titulo}>
        {[0, 0.5, 1].map((t) => (
          <line key={t} className="rejilla" x1={etiquetaW + t * plotW} x2={etiquetaW + t * plotW} y1={0} y2={H - gap / 2} />
        ))}
        {filas.map((f, i) => {
          const y = top + i * (alto + gap);
          let x = etiquetaW;
          const total = f.valores.reduce((a, b) => a + b, 0);
          return (
            <g key={f.etiqueta}>
              <text x={etiquetaW - 8} y={y + alto / 2 + 4} textAnchor="end" style={{ fill: "var(--texto)", fontWeight: 600, fontSize: 12 }}>{f.etiqueta}</text>
              {f.valores.map((v, k) => {
                if (v <= 0) return null;
                const w = Math.max(2, (v / max) * plotW);
                const r = (
                  <rect key={k} className="marca" x={x} y={y} width={Math.max(1, w - 2)} height={alto} rx={4} style={{ fill: series[k].color }}>
                    <title>{`${f.etiqueta} · ${series[k].nombre}: ${fmtSoles(v)}`}</title>
                  </rect>
                );
                x += w;
                return r;
              })}
              <text className="valor" x={etiquetaW + (total / max) * plotW + 6} y={y + alto / 2 + 4}>{total ? fmtCorto(total) : "S/ 0"}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

/** Dona de participación con total al centro y leyenda con cantidades. */
export function Dona({
  titulo,
  segmentos,
  centro,
  subCentro,
}: {
  titulo: string;
  segmentos: { nombre: string; valor: number; color: string }[];
  centro: string;
  subCentro: string;
}) {
  const total = segmentos.reduce((a, s) => a + s.valor, 0);
  const R = 70, r = 46, C = 80;
  let ang = -Math.PI / 2;
  const punto = (a: number, rad: number) => `${C + rad * Math.cos(a)} ${C + rad * Math.sin(a)}`;
  return (
    <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
      <svg className="grafico" viewBox="0 0 160 160" style={{ width: 160, flex: "none" }} role="img" aria-label={titulo}>
        {total === 0 && <circle cx={C} cy={C} r={(R + r) / 2} fill="none" stroke="#e9edf4" strokeWidth={R - r} />}
        {segmentos.filter((s) => s.valor > 0).map((s) => {
          const a0 = ang;
          const a1 = ang + (s.valor / total) * Math.PI * 2;
          ang = a1;
          const grande = a1 - a0 > Math.PI ? 1 : 0;
          const d = s.valor === total
            ? `M ${punto(0, R)} A ${R} ${R} 0 1 1 ${punto(Math.PI, R)} A ${R} ${R} 0 1 1 ${punto(0, R)} M ${punto(0, r)} A ${r} ${r} 0 1 0 ${punto(Math.PI, r)} A ${r} ${r} 0 1 0 ${punto(0, r)} Z`
            : `M ${punto(a0, R)} A ${R} ${R} 0 ${grande} 1 ${punto(a1, R)} L ${punto(a1, r)} A ${r} ${r} 0 ${grande} 0 ${punto(a0, r)} Z`;
          return (
            <path key={s.nombre} className="marca" d={d} style={{ fill: s.color, stroke: "#fff", strokeWidth: 2 }} fillRule="evenodd">
              <title>{`${s.nombre}: ${s.valor} (${Math.round((s.valor / total) * 100)} %)`}</title>
            </path>
          );
        })}
        <text x={C} y={C + 2} textAnchor="middle" style={{ fill: "var(--texto)", fontSize: 26, fontWeight: 800 }}>{centro}</text>
        <text x={C} y={C + 20} textAnchor="middle" style={{ fontSize: 11 }}>{subCentro}</text>
      </svg>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, flex: 1, minWidth: 150, fontSize: 13 }}>
        {segmentos.map((s) => (
          <li key={s.nombre} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "4px 0", borderBottom: "1px solid #eef1f6" }}>
            <span><i className="muestra" style={{ background: s.color, border: s.color === "#fff" ? "1px solid #aab" : undefined }} />{s.nombre}</span>
            <b style={{ fontVariantNumeric: "tabular-nums" }}>{s.valor}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Columnas verticales (una serie). `datos[i].color` marca la urgencia de cada día. */
export function Columnas({
  titulo,
  datos,
  etiquetaCada = 5,
}: {
  titulo: string;
  datos: { etiqueta: string; valor: number; color: string; detalle: string }[];
  etiquetaCada?: number;
}) {
  const W = 380, H = 200, izq = 54, abajo = 22, arriba = 14;
  const plotW = W - izq - 4, plotH = H - abajo - arriba;
  const max = maximoEje(Math.max(1, ...datos.map((d) => d.valor)));
  const paso = plotW / Math.max(1, datos.length);
  const ancho = Math.max(3, Math.min(14, paso - 3));
  return (
    <svg className="grafico" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titulo}>
      {[0, 0.5, 1].map((t) => {
        const y = arriba + plotH - t * plotH;
        return (
          <g key={t}>
            <line className={t === 0 ? "eje" : "rejilla"} x1={izq} x2={W} y1={y} y2={y} />
            <text x={izq - 6} y={y + 4} textAnchor="end">{fmtCorto(max * t)}</text>
          </g>
        );
      })}
      {datos.map((d, i) => {
        const h = (d.valor / max) * plotH;
        const x = izq + i * paso + (paso - ancho) / 2;
        return (
          <g key={i}>
            <rect x={izq + i * paso} y={arriba} width={paso} height={plotH} fill="transparent">
              <title>{d.detalle}</title>
            </rect>
            {d.valor > 0 && (
              <rect className="marca" x={x} y={arriba + plotH - h} width={ancho} height={Math.max(2, h)} rx={Math.min(4, ancho / 2)} style={{ fill: d.color, stroke: d.color === "#f2c200" ? "#a88600" : "none", strokeWidth: 1 }}>
                <title>{d.detalle}</title>
              </rect>
            )}
            {i % etiquetaCada === 0 && (
              <text x={izq + i * paso + paso / 2} y={H - 6} textAnchor="middle">{d.etiqueta}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** Barras horizontales agrupadas para comparar cantidades (misma unidad, un solo eje). */
export function BarrasAgrupadas({
  titulo,
  series,
  filas,
  formato = (v: number) => String(v),
}: {
  titulo: string;
  series: Serie[];
  filas: { etiqueta: string; valores: number[] }[];
  formato?: (v: number) => string;
}) {
  const W = 380, etiquetaW = 70, valorW = 78, barra = 11, gapSerie = 3, gapFila = 12;
  const plotW = W - etiquetaW - valorW;
  const max = maximoEje(Math.max(1, ...filas.flatMap((f) => f.valores)));
  const altoFila = series.length * (barra + gapSerie);
  const H = filas.length * (altoFila + gapFila);
  return (
    <figure style={{ margin: 0 }}>
      {series.length > 1 && <Leyenda series={series} />}
      <svg className="grafico" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titulo}>
        {filas.map((f, i) => {
          const y0 = i * (altoFila + gapFila);
          return (
            <g key={f.etiqueta}>
              <text x={etiquetaW - 8} y={y0 + altoFila / 2 + 3} textAnchor="end" style={{ fill: "var(--texto)", fontWeight: 600, fontSize: 12 }}>{f.etiqueta}</text>
              {f.valores.map((v, k) => {
                const y = y0 + k * (barra + gapSerie);
                const w = (v / max) * plotW;
                return (
                  <g key={k}>
                    {v > 0 && (
                      <rect className="marca" x={etiquetaW} y={y} width={Math.max(2, w)} height={barra} rx={4} style={{ fill: series[k].color }}>
                        <title>{`${f.etiqueta} · ${series[k].nombre}: ${formato(v)}`}</title>
                      </rect>
                    )}
                    <text className="valor" x={etiquetaW + Math.max(0, w) + 6} y={y + barra - 2} style={{ fontSize: 10.5 }}>{formato(v)}</text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export { fmtCorto, fmtSoles };
