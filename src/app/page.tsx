import Link from "next/link";
import { db } from "@/lib/db";
import { formatoFecha, nombreMes } from "@/lib/fechas";
import { soles, visibleEnVistaInicial, type EstadoPrestamo } from "@/lib/negocio";
import { cargarPrestamos, listarAgencias, type PrestamoCompleto } from "@/lib/repositorio";
import { obtenerSesion } from "@/lib/sesion";
import { Aviso, Estado, Leyenda } from "./componentes/ui";

type Params = Promise<{ q?: string; estado?: string; agencia?: string; reinicio?: string }>;

const ORDEN: Record<string, number> = { rojo: 0, amarillo: 1, verde: 2, ninguno: 3, morado: 4, negro: 5 };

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

  let lista: PrestamoCompleto[];
  if (!buscando) {
    // Vista inicial: préstamos de MI agencia vigentes en el mes actual + morosos.
    lista = todos.filter((p) => (miAgencia === null || p.agenciaId === miAgencia) && visibleEnVistaInicial(p.ev));
  } else {
    // Búsqueda: cualquier estado y cualquier agencia (pagados, extrajudiciales y otras agencias).
    const qn = q.toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "");
    lista = todos.filter((p) => {
      if (estado && p.ev.estado !== estado) return false;
      if (agencia && String(p.agenciaId) !== agencia) return false;
      if (!qn) return true;
      const texto = `${p.cliente.nombre} ${p.cliente.dni} ${p.codigo}`.toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "");
      return qn.split(/\s+/).every((t) => texto.includes(t));
    });
  }
  lista.sort((a, b) => ORDEN[a.ev.color] - ORDEN[b.ev.color] || (a.ev.proximaCuota?.vencimiento ?? "9").localeCompare(b.ev.proximaCuota?.vencimiento ?? "9"));

  const delAmbito = miAgencia === null ? todos : todos.filter((p) => p.agenciaId === miAgencia);
  const ocultos = delAmbito.length - lista.length;

  return (
    <>
      {sp.reinicio === "ok" && <div className="alerta ok">Datos de demostración reiniciados en Supabase.</div>}
      <div className="panel">
        <div className="fila" style={{ justifyContent: "space-between" }}>
          <div>
            <h1>
              {buscando ? "Resultados de búsqueda" : `Préstamos de ${miAgencia ? `la agencia ${s.usuario.agencia}` : "todas las agencias"}`}
            </h1>
            <p className="muted" style={{ margin: 0 }}>
              {buscando
                ? "La búsqueda incluye todas las agencias y todos los estados (pagados y extrajudiciales)."
                : `Vista inicial: vigentes con cuota en ${nombreMes(s.hoy)} y morosos. Pagados, extrajudiciales y préstamos de otras agencias aparecen solo al buscar.`}
            </p>
          </div>
          <Link href="/prestamos/nuevo" className="boton">+ Nuevo préstamo</Link>
        </div>
        <form className="fila" style={{ marginTop: 14 }} role="search">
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
      </div>

      <div className="panel">
        <Leyenda />
      </div>

      <div className="panel">
        <div className="tabla-scroll">
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Cliente</th>
                <th>Agencia</th>
                <th>Desembolso</th>
                <th className="num">Capital</th>
                <th>Próx. vencimiento</th>
                <th className="num">Cuota pendiente</th>
                <th className="num">Mora</th>
                <th className="num">Deuda total</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => {
                const prox = p.ev.proximaCuota;
                const href = `/prestamos/${p.id}`;
                return (
                  <tr key={p.id} className={`c-${p.ev.color} enlace`} data-estado={p.ev.estado} data-color={p.ev.color}>
                    <td><Link className="cel" href={href}><b>{p.codigo}</b></Link></td>
                    <td><Link className="cel" href={href}>{p.cliente.nombre}<br /><span className="muted">DNI {p.cliente.dni}</span></Link></td>
                    <td>{p.agencia}</td>
                    <td>{formatoFecha(p.fecha)}</td>
                    <td className="num">{soles(p.capital)}</td>
                    <td>
                      {prox ? <>Cuota {prox.numero}/{p.plazo} · {formatoFecha(prox.vencimiento)}</> : "—"}
                      {p.ev.diasAtraso > 0 && <><br /><b style={{ color: "var(--rojo)" }}>{p.ev.diasAtraso} días de atraso</b></>}
                    </td>
                    <td className="num">{prox ? soles(prox.pendiente) : "—"}</td>
                    <td className="num">{p.ev.moraPendiente ? soles(p.ev.moraPendiente) : "—"}</td>
                    <td className="num">{soles(p.ev.totalCancelar)}</td>
                    <td><Estado estado={p.ev.estado} /> <Aviso color={p.ev.color === "rojo" || p.ev.color === "negro" || p.ev.color === "morado" ? "ninguno" : p.ev.color} /></td>
                  </tr>
                );
              })}
              {lista.length === 0 && (
                <tr><td colSpan={10} className="muted" style={{ textAlign: "center", padding: 24 }}>No hay préstamos para mostrar.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          Mostrando {lista.length} préstamo(s).
          {!buscando && ocultos > 0 && ` Hay ${ocultos} préstamo(s) más de ${miAgencia ? "esta agencia" : "las agencias"} (pagados, extrajudiciales o de otros meses): use la búsqueda para verlos.`}
        </p>
      </div>
    </>
  );
}
