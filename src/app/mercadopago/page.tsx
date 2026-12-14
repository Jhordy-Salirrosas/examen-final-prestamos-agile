import { redirect } from "next/navigation";
import { leerSesion } from "@/lib/sesion";
import PagoMercadoPago from "./PagoMercadoPago";

const ESTADOS: Record<string, [string, string]> = {
  aprobado: ["ok", "Mercado Pago informa que el pago fue aprobado."],
  pendiente: ["warn", "El pago quedó pendiente en Mercado Pago."],
  rechazado: ["error", "El pago no se completó o fue rechazado en Mercado Pago."],
};

export default async function Pagina({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  if (!(await leerSesion())) redirect("/login");
  const { estado } = await searchParams;
  const aviso = estado ? ESTADOS[estado] : undefined;
  return (
    <>
      <h1>Pago con Mercado Pago</h1>
      <p className="subtitulo">El servidor crea la preferencia con el Access Token y el botón lleva al checkout seguro de Mercado Pago.</p>
      {aviso && <div className={`alerta ${aviso[0]}`}>{aviso[1]}</div>}
      <PagoMercadoPago />
    </>
  );
}
