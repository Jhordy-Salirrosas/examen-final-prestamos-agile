import { db } from "@/lib/db";
import { listarAgencias } from "@/lib/repositorio";
import { obtenerSesion } from "@/lib/sesion";
import FormNuevoPrestamo from "./FormNuevoPrestamo";

export default async function NuevoPrestamo() {
  const s = await obtenerSesion();
  const agencias = await listarAgencias(db());
  return (
    <>
      <h1>Registrar préstamo (presencial, a sola firma)</h1>
      <p className="muted">
        Datos mínimos: cliente (DNI), fecha, monto y plazo. Sin evaluación en Infocorp. TEA 30 %, cuotas cada 30 días,
        plazo de 1 a 60 meses y tope de S/ 10 000 de capital por cliente sumando todos sus préstamos vigentes.
      </p>
      <FormNuevoPrestamo hoy={s.hoy} agencias={agencias} agenciaUsuario={s.usuario.agencia_id} />
    </>
  );
}
