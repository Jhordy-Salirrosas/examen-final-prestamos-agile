import { db } from "@/lib/db";
import { listarAgencias } from "@/lib/repositorio";
import { obtenerSesion } from "@/lib/sesion";
import FormNuevoPrestamo from "./FormNuevoPrestamo";

export default async function NuevoPrestamo() {
  const s = await obtenerSesion();
  const agencias = await listarAgencias(db());
  return (
    <>
      <div className="encabezado"><div>
      <h1>Registrar préstamo (presencial, a sola firma)</h1>
      <p className="subtitulo">
        Datos mínimos: cliente (DNI), fecha, monto y plazo. Sin evaluación en Infocorp. TEA 30 %, cuotas cada 30 días,
        plazo de 1 a 60 meses y tope de S/ 10 000 de capital por cliente sumando todos sus préstamos vigentes.
      </p>
      </div></div>
      <div className="alerta info">
        <b>Requisito de identidad:</b> solo se presta a <b>nacionales con DNI vigente</b> (no caducado) y no fallecido. Carné de
        extranjería y pasaporte se <b>rechazan</b>. El nombre se toma exacto del padrón RENIEC, no se escribe a mano.
      </div>
      <FormNuevoPrestamo hoy={s.hoy} agencias={agencias} agenciaUsuario={s.usuario.agencia_id} />
    </>
  );
}
