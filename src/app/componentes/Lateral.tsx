"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ICONOS: Record<string, React.ReactNode> = {
  inicio: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  nuevo: <path d="M12 5v14M5 12h14" />,
  cobranza: <path d="M8 4h8l1 2h3v15H4V6h3zM8 11h8M8 15h5" />,
  gerente: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  padron: <path d="M4 5h16v14H4zM8 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 16c.8-1.6 2-2.4 3-2.4s2.2.8 3 2.4M15 9h3M15 13h3" />,
};

function Icono({ nombre }: { nombre: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONOS[nombre]}
    </svg>
  );
}

export default function Lateral({ esGerente, usuario, agencia }: { esGerente: boolean; usuario: string; agencia: string | null }) {
  const ruta = usePathname();
  const activo = (href: string) => (href === "/" ? ruta === "/" : ruta.startsWith(href)) ? "activo" : undefined;
  return (
    <aside className="lateral">
      <Link href="/" className="marca">
        <span className="logo">CN</span>
        <span>
          <b>Préstamos Costa Norte</b>
          <small>5 agencias · TEA 30 %</small>
        </span>
      </Link>
      <nav className="nav" aria-label="Navegación principal">
        <span className="grupo">Operación</span>
        <Link href="/" className={activo("/")}><Icono nombre="inicio" />Inicio · Préstamos</Link>
        <Link href="/prestamos/nuevo" className={activo("/prestamos/nuevo")}><Icono nombre="nuevo" />Nuevo préstamo</Link>
        <Link href="/cobranza" className={activo("/cobranza")}><Icono nombre="cobranza" />Cobranza del día</Link>
        {esGerente && (
          <>
            <span className="grupo">Gerencia</span>
            <Link href="/gerente" className={activo("/gerente")}><Icono nombre="gerente" />Panel gerencial</Link>
          </>
        )}
        <span className="grupo">Identidad</span>
        <Link href="/padron" className={activo("/padron")}><Icono nombre="padron" />Padrón RENIEC</Link>
      </nav>
      <div className="usuario">
        <b>{usuario}</b>
        {agencia ? `Asesor de venta · Agencia ${agencia}` : "Gerente · todas las agencias"}
      </div>
    </aside>
  );
}
