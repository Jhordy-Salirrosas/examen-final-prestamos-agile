import { db } from "@/lib/db";
import { arqueoDe } from "@/lib/caja";
import { sesionAsesor } from "@/lib/sesion";
import FormNuevoPrestamo from "./FormNuevoPrestamo";

export default async function NuevoPrestamo() {
  const s = await sesionAsesor();
  const arqueo = await arqueoDe(db(), s.caja!.id);
  return (
    <>
      <div className="encabezado"><div>
      <h1>Registrar préstamo (presencial, a sola firma)</h1>
      <p className="subtitulo">
        Datos mínimos: cliente (DNI), fecha, monto y plazo. Sin evaluación en Infocorp. TEA 30 %, cuotas cada 30 días,
        plazo de 1 a 60 meses y tope de S/ 10 000 de capital por cliente sumando todos sus préstamos vigentes.
        El desembolso sale en efectivo de la caja de la agencia {s.usuario.agencia}.
      </p>
      </div></div>
      <div className="alerta info">
        <b>Requisito de identidad:</b> solo se presta a <b>nacionales con DNI vigente</b> (no caducado), <b>no fallecidos</b> y de{" "}
        <b>18 a 80 años</b>. Carné de extranjería y pasaporte se <b>rechazan</b>. El nombre se toma exacto de <b>RENIEC en línea</b>{" "}
        (API Decolecta); si la API falla se usa el padrón local de respaldo y se indica en pantalla.
      </div>
      <FormNuevoPrestamo hoy={s.hoy} agencia={s.usuario.agencia} efectivoCaja={arqueo.esperado} />
    </>
  );
}
