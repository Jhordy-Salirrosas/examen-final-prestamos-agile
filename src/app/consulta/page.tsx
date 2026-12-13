import Link from "next/link";
import { db } from "@/lib/db";
import { cargarPrestamos } from "@/lib/repositorio";
import { sesionAsesor } from "@/lib/sesion";
import { Leyenda, TablaPrestamos } from "../componentes/ui";

const sinTildes = (t: string) => t.toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Consulta expresa por DNI, código o nombre en TODAS las agencias: solo para cobro interagencia. */
export default async function Consulta({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const sp = await searchParams;
  const s = await sesionAsesor();
  const q = (sp.q ?? "").trim();
  const valida = q.replace(/\s/g, "").length >= 4;
  let lista: Awaited<ReturnType<typeof cargarPrestamos>> = [];
  if (valida) {
    const sql = db();
    const todos = /^\d{8}$/.test(q) ? await cargarPrestamos(sql, s.hoy, { dni: q }) : await cargarPrestamos(sql, s.hoy);
    const qn = sinTildes(q);
    lista = todos.filter((p) => qn.split(/\s+/).every((t) => sinTildes(`${p.cliente.nombre} ${p.cliente.dni} ${p.codigo}`).includes(t)));
  }
  const otras = lista.filter((p) => p.agenciaId !== s.usuario.agencia_id).length;
  return (
    <>
      <div className="encabezado">
        <div>
          <div className="fila" style={{ alignItems: "center", gap: 10 }}>
            <h1 style={{ margin: 0 }}>Consulta de préstamos</h1>
            <span className="etiqueta suave" data-testid="badge-solo-lectura">Solo lectura</span>
          </div>
          <p className="subtitulo">
            Vista de consulta de <b>solo lectura</b>: búsqueda expresa por DNI, código de préstamo o nombre en <b>todas las agencias</b> (sin edición ni registro directo).
            La cartera de otras agencias no se muestra sin una búsqueda; para cobrar una cuota interagencia, abra el préstamo desde los resultados.
          </p>
        </div>
        <Link href="/padron" className="boton sec">Padrón local (respaldo RENIEC)</Link>
      </div>
      <div className="panel">
        <form className="fila" role="search">
          <div className="campo">
            <label htmlFor="q">DNI, código o nombre del cliente</label>
            <input id="q" name="q" defaultValue={q} placeholder="Ej.: 46789012, P-00011 o Torres Vega" style={{ minWidth: 300 }} autoFocus />
          </div>
          <button type="submit">Buscar en todas las agencias</button>
          {q && <Link href="/consulta" className="boton sec">Limpiar</Link>}
        </form>
        {q && !valida && <div className="alerta warn" style={{ marginTop: 12 }}>Escriba al menos 4 caracteres (DNI, código o nombre).</div>}
        {valida && (
          <>
            {otras > 0 && (
              <div className="alerta info" style={{ marginTop: 12 }} data-testid="aviso-interagencia">
                {otras} préstamo(s) de otra agencia: puede registrar el cobro aquí; el pago entra a la caja de la agencia {s.usuario.agencia} y el
                comprobante sale con su serie.
              </div>
            )}
            <div style={{ margin: "14px 0 10px" }}><Leyenda /></div>
            <TablaPrestamos lista={lista} hoy={s.hoy} />
            <p className="muted" style={{ marginBottom: 0, fontSize: 13 }}>{lista.length} resultado(s).</p>
          </>
        )}
      </div>
    </>
  );
}
