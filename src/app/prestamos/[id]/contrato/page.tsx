import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { emisor, establecimiento } from "@/lib/boleta";
import { armarContrato } from "@/lib/contrato";
import { cargarPrestamos } from "@/lib/repositorio";
import { sesionLectura } from "@/lib/sesion";
import BotonImprimir from "../../../componentes/BotonImprimir";
import Contrato from "../../../componentes/Contrato";

/** Contrato del préstamo registrado, regenerado con los datos guardados; imprimible en cualquier momento. */
export default async function ContratoPrestamo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const s = await sesionLectura();
  const [p] = await cargarPrestamos(db(), s.hoy, { prestamoId: Number(id) });
  if (!p) notFound();
  const est = establecimiento(p.agencia);
  const c = armarContrato({
    codigo: p.codigo,
    fecha: p.fecha,
    agencia: p.agencia,
    direccionAgencia: est.direccion,
    agenciaDemo: est.demo,
    asesor: p.asesor,
    emisor: emisor(),
    cliente: {
      tipo: p.cliente.tipo,
      nombre: p.cliente.nombre,
      dni: p.cliente.dni,
      ruc: p.cliente.ruc,
      domicilio: p.cliente.direccion,
      representante: p.cliente.representante,
    },
    capital: p.capital,
    plazo: p.plazo,
    plan: p.plan,
  });
  return (
    <>
      <div className="acciones-doc">
        <BotonImprimir />
        <Link href={`/prestamos/${p.id}/cronograma`} className="boton sec">Cronograma</Link>
        <Link href={`/prestamos/${p.id}`} className="boton sec">Volver al préstamo</Link>
      </div>
      <Contrato c={c} />
    </>
  );
}
