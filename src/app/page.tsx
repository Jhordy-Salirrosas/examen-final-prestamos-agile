import Link from "next/link";
import { db } from "@/lib/db";
import { diferenciaDias, finDeMes, formatoFecha, inicioDeMes, nombreMes, sumarDias } from "@/lib/fechas";
import { soles, visibleEnVistaInicial, type EstadoPrestamo } from "@/lib/negocio";
import { calcularKpis, carteraPorAgencia, distribucionPorEstado, vencimientosProximos } from "@/lib/indicadores";
import { cargarPrestamos, listarAgencias, type PrestamoCompleto } from "@/lib/repositorio";
import { obtenerSesion } from "@/lib/sesion";
import { Leyenda, TablaPrestamos } from "./componentes/ui";
import { BarrasApiladas, Columnas, Dona, fmtSoles } from "./componentes/graficos";
import { COLOR } from "./componentes/colores";

type Params = Promise<{ q?: string; estado?: string; agencia?: string; reinicio?: string }>;

const ORDEN: Record<string, number> = { rojo: 0, amarillo: 1, verde: 2, ninguno: 3, morado: 4, negro: 5 };
const sinTildes = (t: string) => t.toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "");

export default async function Inicio({ searchParams }: { searchParams: Params }) {
  const sp = await searchParams;
  const s = await obtenerSesion();
  const sql = db();
  const [todos, agencias] = await Promise.all([cargarPrestamos(sql, s.hoy), listarAgencias(sql)]);

  const q = (sp.q ?? "").trim();
  const estado = (sp.estado ?? "") as EstadoPrestamo | "";
  const agencia = sp.agencia ?? "";
  const buscando = Boolean(q || estado || agencia);
  const miAgencia = s.usuario.agencia_id;
  const ambito = miAgencia === null ? todos : todos.filter((p) => p.agenciaId === miAgencia);

  let lista: PrestamoCompleto[];
  if (!buscando) {
    // Vista inicial: préstamos de MI agencia vigentes en el mes actual + morosos.
    lista = ambito.filter((p) => visibleEnVistaInicial(p.ev));
  } else {
    // Búsqueda: cualquier estado y cualquier agencia (pagados, extrajudiciales y otras agencias).
    const qn = sinTildes(q);
    lista = todos.filter((p) => {
      if (estado && p.ev.estado !== estado) return false;
      if (agencia && String(p.agenciaId) !== agencia) return false;
      if (!qn) return true;
      const texto = sinTildes(`${p.cliente.nombre} ${p.cliente.dni} ${p.codigo}`);
      return qn.split(/\s+/).every((t) => texto.includes(t));
    });
  }
  lista.sort((a, b) => ORDEN[a.ev.color] - ORDEN[b.ev.color] || (a.ev.proximaCuota?.vencimiento ?? "9").localeCompare(b.ev.proximaCuota?.vencimiento ?? "9"));
  const ocultos = ambito.length - lista.length;

  // ---------- Indicadores (solo en la vista inicial) ----------
  const pagos = todos.flatMap((p) => p.pagos);
  const k = calcularKpis(todos, pagos, s.hoy, miAgencia);
  const dist = distribucionPorEstado(ambito);
  const venc = vencimientosProximos(ambito, s.hoy, 30);
  const totalVenc = venc.reduce((t, d) => t + d.monto, 0);
  const nombreAmbito = miAgencia ? `la agencia ${s.usuario.agencia}` : "todas las agencias";

  return (
    <>
      {sp.reinicio === "ok" && <div className="alerta ok">Datos de demostración reiniciados en Supabase.</div>}

      {!buscando && (
        <>
          <div className="encabezado">
            <div>
              <h1>Resumen de {nombreAmbito}</h1>
              <p className="subtitulo">Indicadores al {formatoFecha(s.hoy)} calculados en vivo desde Supabase.</p>
            </div>
            <div className="fila">
              <Link href="/cobranza" className="boton sec">Cobranza del día</Link>
              <Link href="/prestamos/nuevo" className="boton">+ Nuevo préstamo</Link>
            </div>
          </div>

          <section className="kpis" aria-label="Indicadores">
            <div className="kpi azul" data-kpi="cartera">
              <div className="t"><i className="punto" />Cartera vigente</div>
              <div className="v">{soles(k.carteraVigente)}</div>
              <div className="s">Capital pendiente de <b>{k.activos}</b> préstamos activos</div>
            </div>
            <div className="kpi rojo" data-kpi="morosos">
              <div className="t"><i className="punto" />Morosos</div>
              <div className="v">{k.morosos}</div>
              <div className="s">Vencido + mora: <b>{soles(k.montoMoroso)}</b></div>
            </div>
            <div className="kpi amarillo" data-kpi="vence-hoy">
              <div className="t"><i className="punto" />Vence hoy</div>
              <div className="v">{k.venceHoy}</div>
              <div className="s">Por cobrar hoy: <b>{soles(k.montoVenceHoy)}</b></div>
            </div>
            <div className="kpi verde" data-kpi="vence-semana">
              <div className="t"><i className="punto" />Vence esta semana</div>
              <div className="v">{k.venceSemana}</div>
              <div className="s">Próximos 7 días: <b>{soles(k.montoVenceSemana)}</b></div>
            </div>
            <div className="kpi verde" data-kpi="recaudado">
              <div className="t"><i className="punto" />Recaudado en {nombreMes(s.hoy)}</div>
              <div className="v">{soles(k.recaudadoMes)}</div>
              <div className="s"><b>{k.pagosMes}</b> pagos recibidos {miAgencia ? "en la agencia" : "en las agencias"}</div>
            </div>
            <div className="kpi rojo" data-kpi="mora">
              <div className="t"><i className="punto" />Mora acumulada</div>
              <div className="v">{soles(k.moraPendiente)}</div>
              <div className="s">
                Por cobrar a morosos · cobrada este mes <b>{soles(k.moraCobradaMes)}</b>
                {k.extrajudiciales > 0 && <> · {k.extrajudiciales} en extrajudicial</>}
              </div>
            </div>
          </section>

          <section className="grid3 separado" aria-label="Gráficos">
            <div className="panel">
              <h2>Distribución por estado</h2>
              <p className="nota">Préstamos de {nombreAmbito}, con los colores de la leyenda.</p>
              <Dona
                titulo="Distribución de préstamos por estado"
                centro={String(ambito.length)}
                subCentro="préstamos"
                segmentos={[
                  { nombre: "Vigente al día", valor: dist.al_dia, color: COLOR.alDia },
                  { nombre: "Vence esta semana", valor: dist.verde, color: COLOR.verde },
                  { nombre: "Vence hoy", valor: dist.amarillo, color: COLOR.amarillo },
                  { nombre: "Moroso", valor: dist.moroso, color: COLOR.rojo },
                  { nombre: "Extrajudicial", valor: dist.extrajudicial, color: COLOR.morado },
                  { nombre: "Pagado", valor: dist.pagado, color: COLOR.negro },
                ]}
              />
            </div>
            <div className="panel">
              <h2>Vencimientos próximos 30 días</h2>
              <p className="nota">{venc.reduce((t, d) => t + d.cuotas, 0)} cuotas por {soles(totalVenc)} · hoy en amarillo, esta semana en verde.</p>
              <Columnas
                titulo="Monto de cuotas que vencen en los próximos 30 días"
                datos={venc.map((d, i) => ({
                  etiqueta: i === 0 ? "Hoy" : formatoFecha(d.fecha).slice(0, 5),
                  valor: d.monto,
                  color: i === 0 ? COLOR.amarillo : i <= 7 ? COLOR.verde : COLOR.alDia,
                  detalle: `${formatoFecha(d.fecha)}: ${d.cuotas} cuota(s) · ${fmtSoles(d.monto)}`,
                }))}
              />
            </div>
            {miAgencia === null ? (
              <div className="panel">
                <h2>Cartera por agencia</h2>
                <p className="nota">Capital pendiente por agencia y situación.</p>
                <BarrasApiladas
                  titulo="Cartera (capital pendiente) por agencia"
                  series={[
                    { nombre: "Al día", color: COLOR.alDia },
                    { nombre: "Moroso", color: COLOR.rojo },
                    { nombre: "Extrajudicial", color: COLOR.morado },
                  ]}
                  filas={carteraPorAgencia(todos, agencias.map((a) => a.id)).map((c) => ({
                    etiqueta: agencias.find((a) => a.id === c.agenciaId)!.nombre,
                    valores: [c.alDia, c.enMora, c.extrajudicial],
                  }))}
                />
              </div>
            ) : (
              <RecaudacionDelMes pagos={pagos.filter((g) => g.agencia_id === miAgencia)} hoy={s.hoy} agencia={s.usuario.agencia!} />
            )}
          </section>
        </>
      )}

      <div className="panel">
        <div className="encabezado" style={{ marginBottom: 12 }}>
          <div>
            <h2 style={{ margin: 0 }}>
              {buscando ? "Resultados de búsqueda" : `Préstamos de ${nombreAmbito}`}
            </h2>
            <p className="subtitulo" style={{ fontSize: 13 }}>
              {buscando
                ? "La búsqueda incluye todas las agencias y todos los estados (pagados y extrajudiciales)."
                : `Vista inicial: vigentes con cuota en ${nombreMes(s.hoy)} y morosos. Pagados, extrajudiciales y préstamos de otras agencias aparecen solo al buscar.`}
            </p>
          </div>
        </div>
        <form className="fila" role="search">
          <div className="campo">
            <label htmlFor="q">Buscar cliente, DNI o código</label>
            <input id="q" name="q" defaultValue={q} placeholder="Ej.: Quispe, 40523187, P-00003" style={{ minWidth: 280 }} />
          </div>
          <div className="campo">
            <label htmlFor="estado">Estado</label>
            <select id="estado" name="estado" defaultValue={estado}>
              <option value="">Todos</option>
              <option value="vigente">Vigente</option>
              <option value="moroso">Moroso</option>
              <option value="pagado">Pagado</option>
              <option value="extrajudicial">Extrajudicial</option>
            </select>
          </div>
          <div className="campo">
            <label htmlFor="agencia">Agencia</label>
            <select id="agencia" name="agencia" defaultValue={agencia}>
              <option value="">Todas</option>
              {agencias.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
            </select>
          </div>
          <button type="submit">Buscar</button>
          {buscando && <Link href="/" className="boton sec">Volver a la vista inicial</Link>}
        </form>
        <div style={{ margin: "14px 0 10px" }}><Leyenda /></div>
        <TablaPrestamos lista={lista} hoy={s.hoy} />
        <p className="muted" style={{ marginBottom: 0, fontSize: 13 }}>
          Mostrando {lista.length} préstamo(s).
          {!buscando && ocultos > 0 && ` Hay ${ocultos} préstamo(s) más de ${miAgencia ? "esta agencia" : "las agencias"} (pagados, extrajudiciales o de otros meses): use la búsqueda para verlos.`}
        </p>
      </div>
    </>
  );
}

function RecaudacionDelMes({ pagos, hoy, agencia }: { pagos: { fecha: string; monto: number }[]; hoy: string; agencia: string }) {
  const ini = inicioDeMes(hoy);
  const dias = diferenciaDias(ini, finDeMes(hoy)) + 1;
  const datos = Array.from({ length: dias }, (_, i) => {
    const f = sumarDias(ini, i);
    const del = pagos.filter((g) => g.fecha === f && f <= hoy);
    const monto = del.reduce((t, g) => t + g.monto, 0);
    return {
      etiqueta: String(i + 1),
      valor: monto,
      color: COLOR.verde,
      detalle: `${formatoFecha(f)}: ${del.length} pago(s) · ${fmtSoles(monto)}`,
    };
  });
  const total = datos.reduce((t, d) => t + d.valor, 0);
  return (
    <div className="panel">
      <h2>Recaudación de {nombreMes(hoy)}</h2>
      <p className="nota">Pagos recibidos por día en la agencia {agencia}: {soles(total)}. (La cartera por agencia la ve solo el gerente.)</p>
      <Columnas titulo={`Recaudación diaria de ${nombreMes(hoy)}`} datos={datos} etiquetaCada={5} />
    </div>
  );
}
