"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cerrarSesion } from "../acciones";

const ICONOS: Record<string, React.ReactNode> = {
  inicio: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  consulta: <path d="M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM16 16l5 5" />,
  nuevo: <path d="M12 5v14M5 12h14" />,
  cobranza: <path d="M8 4h8l1 2h3v15H4V6h3zM8 11h8M8 15h5" />,
  caja: <path d="M3 8h18v12H3zM3 8l2-4h14l2 4M8 14h8M12 11v6" />,
  gerente: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  personal: <path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c.9-3.5 3.6-5.5 7-5.5s6.1 2 7 5.5M17 11a3 3 0 1 0 0-6M19 15.5c1.6.7 2.6 2.4 3 5.5" />,
  cierres: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3" />,
  candado: <path d="M6 11h12v10H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11" />,
};

function Icono({ nombre }: { nombre: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONOS[nombre]}
    </svg>
  );
}

export default function Lateral({
  esGerente, usuario, agencia, cajaAbierta,
}: { esGerente: boolean; usuario: string; agencia: string | null; cajaAbierta: boolean }) {
  const ruta = usePathname();
  const activo = (href: string) => ((href === "/" ? ruta === "/" : ruta.startsWith(href)) ? "activo" : undefined);
  // Con la caja cerrada, los módulos del asesor quedan bloqueados (salvo Caja).
  const Item = ({ href, icono, texto }: { href: string; icono: string; texto: string }) =>
    !esGerente && !cajaAbierta ? (
      <span className="bloqueado" title="Abra la caja para usar este módulo" aria-disabled="true">
        <Icono nombre="candado" />{texto}
      </span>
    ) : (
      <Link href={href} className={activo(href)}><Icono nombre={icono} />{texto}</Link>
    );
  return (
    <aside className="lateral">
      <Link href={esGerente ? "/gerente" : "/"} className="marca">
        <span className="logo">CN</span>
        <span>
          <b>Préstamos Costa Norte</b>
          <small>5 agencias · TEA 30 %</small>
        </span>
      </Link>
      <nav className="nav" aria-label="Navegación principal">
        {esGerente ? (
          <>
            <span className="grupo">Gerencia (solo lectura)</span>
            <Link href="/gerente" className={activo("/gerente")}><Icono nombre="gerente" />Panel gerencial</Link>
            <Link href="/personal" className={activo("/personal")}><Icono nombre="personal" />Personal</Link>
            <Link href="/cierres" className={activo("/cierres")}><Icono nombre="cierres" />Cierres de caja</Link>
          </>
        ) : (
          <>
            <span className="grupo">Agencia {agencia}</span>
            <Link href="/caja" className={activo("/caja")}><Icono nombre="caja" />Caja{!cajaAbierta && <i className="punto-alerta" aria-label="cerrada" />}</Link>
            <Item href="/" icono="inicio" texto="Cartera" />
            <Item href="/consulta" icono="consulta" texto="Consulta" />
            <Item href="/prestamos/nuevo" icono="nuevo" texto="Nuevo préstamo" />
            <Item href="/cobranza" icono="cobranza" texto="Cobranza del día" />
          </>
        )}
      </nav>
      <div className="usuario">
        <b>{usuario}</b>
        {agencia ? `Asesor de venta · Agencia ${agencia}` : "Gerente · todas las agencias"}
        <form action={cerrarSesion} style={{ marginTop: 8 }}>
          <button type="submit" className="sec chico salir" data-testid="cerrar-sesion">Cerrar sesión</button>
        </form>
      </div>
    </aside>
  );
}
