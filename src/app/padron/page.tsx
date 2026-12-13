import { db } from "@/lib/db";
import { formatoFecha } from "@/lib/fechas";
import { nombreCompleto, verificarIdentidad } from "@/lib/negocio";
import { listarPadron } from "@/lib/repositorio";
import { obtenerSesion } from "@/lib/sesion";
import { reiniciarDemo } from "../acciones";
import FormPersona from "./FormPersona";

export default async function Padron({ searchParams }: { searchParams: Promise<{ reinicio?: string }> }) {
  const sp = await searchParams;
  const s = await obtenerSesion();
  const personas = await listarPadron(db());
  return (
    <>
      <h1>Padrón RENIEC (fuente de identidad)</h1>
      <p className="muted">
        El sistema no permite escribir el nombre del cliente: lo toma de esta fuente oficial por DNI, exacto con tildes y Ñ,
        y verifica que sea peruano, con DNI vigente y no fallecido. En producción esta tabla se reemplaza por la consulta en
        línea a RENIEC; aquí se puede ampliar para probar con cualquier persona.
      </p>
      <div className="grid2">
        <div className="panel">
          <h2>Agregar persona al padrón</h2>
          <FormPersona />
        </div>
        <div className="panel">
          <h2>Datos de demostración</h2>
          <p>
            Borra clientes, préstamos y pagos y vuelve a cargar la semilla <b>relativa a la fecha actual ({formatoFecha(s.hoy)})</b>:
            préstamos que vencen hoy, esta semana, morosos, con amortización parcial, pagados, extrajudiciales, un moroso que pasa a
            extrajudicial en 5 días, un cliente con S/ 9 500 de capital y pagos en otra agencia.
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
      <div className="panel tabla-scroll">
        <table>
          <thead><tr><th>DNI</th><th>Nombre completo</th><th>Nacionalidad</th><th>Caducidad DNI</th><th>Situación</th><th>Cliente</th></tr></thead>
          <tbody>
            {personas.map((p) => {
              const err = verificarIdentidad(p, s.hoy);
              return (
                <tr key={p.dni} className={err.length ? "c-rojo" : ""}>
                  <td>{p.dni}</td>
                  <td><b>{nombreCompleto(p)}</b></td>
                  <td>{p.nacionalidad}</td>
                  <td>{p.fecha_caducidad ? formatoFecha(p.fecha_caducidad) : "No caduca"}</td>
                  <td>{p.fallecido ? "FALLECIDO" : err.length ? "DNI CADUCADO" : "Apto"}</td>
                  <td>{p.tiene_prestamos ? "Sí" : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
