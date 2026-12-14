import { db } from "@/lib/db";
import { formatoFecha } from "@/lib/fechas";
import { nombreCompleto, verificarIdentidad } from "@/lib/negocio";
import { listarPadron } from "@/lib/repositorio";
import { sesionAsesor } from "@/lib/sesion";
import { reiniciarDemo } from "../acciones";
import FormPersona from "./FormPersona";

const sinTildes = (t: string) => t.toLocaleLowerCase("es").normalize("NFD").replace(/[̀-ͯ]/g, "");

export default async function Padron({ searchParams }: { searchParams: Promise<{ reinicio?: string; q?: string }> }) {
  const sp = await searchParams;
  const s = await sesionAsesor();
  const todas = await listarPadron(db());
  const q = sinTildes((sp.q ?? "").trim());
  const personas = q ? todas.filter((p) => sinTildes(`${p.dni} ${nombreCompleto(p)}`).includes(q)) : todas;
  const aptas = todas.filter((p) => verificarIdentidad(p, s.hoy).length === 0).length;
  const conPrestamo = todas.filter((p) => p.tiene_prestamos).length;
  return (
    <>
      <div className="encabezado"><div>
      <h1>Padrón local (respaldo de RENIEC)</h1>
      <p className="subtitulo">
        La identidad se consulta <b>en línea a RENIEC</b> (API Decolecta). Este padrón local es solo el <b>respaldo</b> que se usa
        si la API falla, y siempre se declara así en pantalla. Contiene las personas de demostración y las identidades ya
        verificadas en RENIEC de los clientes registrados.
      </p>
      </div></div>
      <section className="kpis">
        <div className="kpi azul"><div className="t"><i className="punto" />Personas en el padrón</div><div className="v">{todas.length}</div><div className="s"><b>{conPrestamo}</b> ya son clientes</div></div>
        <div className="kpi verde"><div className="t"><i className="punto" />Aptas para préstamo</div><div className="v">{aptas}</div><div className="s">Peruanas, DNI vigente, mayores de 18, no fallecidas</div></div>
        <div className="kpi rojo"><div className="t"><i className="punto" />No aptas</div><div className="v">{todas.length - aptas}</div><div className="s">DNI caducado, fallecido o menor de 18 años</div></div>
      </section>
      <div className="grid2">
        <div className="panel">
          <h2>Agregar persona al padrón</h2>
          <FormPersona />
        </div>
        <div className="panel">
          <h2>Datos de demostración</h2>
          {sp.reinicio === "ok" && <div className="alerta ok">Datos de demostración reiniciados en Supabase.</div>}
          <p>
            Borra clientes, préstamos y pagos y vuelve a cargar la semilla <b>relativa a la fecha actual ({formatoFecha(s.hoy)})</b>:
            préstamos que vencen hoy, esta semana, morosos, con amortización parcial, pagados, extrajudiciales, un moroso que pasa a
            cobranza extrajudicial en 5 días, un cliente con S/ 9 500 de capital y pagos en otra agencia.
          </p>
          {sp.reinicio === "cancelado" && <div className="alerta warn">Escriba REINICIAR para confirmar.</div>}
          <form action={reiniciarDemo} className="fila">
            <div className="campo">
              <label htmlFor="confirmar">Escriba REINICIAR para confirmar</label>
              <input id="confirmar" name="confirmar" autoComplete="off" />
            </div>
            <button className="peligro" type="submit">Reiniciar datos</button>
          </form>
        </div>
      </div>
      <div className="panel">
        <div className="encabezado" style={{ marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Personas registradas</h2>
          <form className="fila" role="search">
            <div className="campo">
              <label htmlFor="q-padron">Buscar por DNI o nombre</label>
              <input id="q-padron" name="q" defaultValue={sp.q ?? ""} placeholder="Ej.: 45678912 o Peña" />
            </div>
            <button type="submit" className="sec">Buscar</button>
          </form>
        </div>
        <div className="tabla-marco"><div className="tabla-scroll">
        <table>
          <thead><tr><th>DNI</th><th>Nombre completo</th><th>Nacimiento</th><th>Caducidad DNI</th><th>Situación</th><th>Origen</th><th>Cliente</th></tr></thead>
          <tbody>
            {personas.map((p) => {
              const err = verificarIdentidad(p, s.hoy);
              return (
                <tr key={p.dni} className={err.length ? "c-rojo" : ""}>
                  <td>{p.dni}</td>
                  <td><b>{nombreCompleto(p)}</b></td>
                  <td>{p.fecha_nacimiento ? formatoFecha(p.fecha_nacimiento) : "—"}</td>
                  <td>{p.fecha_caducidad ? formatoFecha(p.fecha_caducidad) : "No caduca"}</td>
                  <td>
                    {p.fallecido ? <span className="etiqueta e-negro">Fallecido</span>
                      : err.length ? <span className="etiqueta e-rojo" title={err.join(" ")}>{err.some((e) => e.includes("CADUCADO")) ? "DNI caducado" : "No apto"}</span>
                      : <span className="etiqueta e-verde">Apto</span>}
                  </td>
                  <td>{p.fuente === "reniec" ? <span className="etiqueta e-vigente">Verificado RENIEC</span> : <span className="mini">Demostración</span>}</td>
                  <td>{p.tiene_prestamos ? <span className="etiqueta suave">Cliente</span> : <span className="mini">Sin préstamos</span>}</td>
                </tr>
              );
            })}
            {personas.length === 0 && <tr><td colSpan={7} className="muted" style={{ textAlign: "center", padding: 20 }}>Sin resultados.</td></tr>}
          </tbody>
        </table>
        </div></div>
      </div>
    </>
  );
}
