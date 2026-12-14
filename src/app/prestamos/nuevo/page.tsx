import { db } from "@/lib/db";
import { arqueoDe } from "@/lib/caja";
import { emisor, establecimiento } from "@/lib/boleta";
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
        Datos mínimos: cliente (DNI, RUC 10 o RUC 20 con DNI de su propietario/representante legal), fecha, monto y plazo. Sin evaluación en Infocorp. TEA 30 %, cuotas cada 30 días,
        plazo de 1 a 60 meses y tope de S/ 10 000 de capital por cliente sumando todos sus préstamos vigentes.
        El desembolso sale en efectivo de la caja de la agencia {s.usuario.agencia}.
      </p>
      </div></div>
      <div className="alerta info">
        <b>Requisito de identidad:</b> se atiende a ciudadanos peruanos con <b>DNI vigente</b> (no caducado),{" "}
        <b>RUC 10</b> (persona natural; se extrae su DNI) o <b>RUC 20</b> (la <b>empresa</b> activa y habida en SUNAT es la titular/deudora y recibe <b>Factura Electrónica</b>; el DNI vigente del{" "}
        <b>representante legal</b> solo valida su identidad y trazabilidad en ventanilla, Ley General de Sociedades arts. 12–13). Carné de extranjería y
        pasaporte se <b>rechazan</b>. El nombre se toma exacto de <b>RENIEC en línea</b>{" "}
        (API Decolecta); si la API falla se usa el padrón local de respaldo y se indica en pantalla.
      </div>
      <FormNuevoPrestamo
        hoy={s.hoy}
        agencia={s.usuario.agencia}
        efectivoCaja={arqueo.esperado}
        asesor={s.usuario.nombre}
        emisor={emisor()}
        direccionAgencia={establecimiento(s.usuario.agencia).direccion}
        agenciaDemo={establecimiento(s.usuario.agencia).demo}
      />
    </>
  );
}
