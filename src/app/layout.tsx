import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { obtenerSesion } from "@/lib/sesion";
import { formatoFechaLarga } from "@/lib/fechas";
import { SelectorUsuario, SelectorFecha } from "./componentes/ControlesSesion";

export const metadata: Metadata = {
  title: "Préstamos Costa Norte",
  description: "Registro de préstamos personales por agencia, cronograma de pagos, mora y cobranza.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const s = await obtenerSesion();
  return (
    <html lang="es">
      <body>
        <header className="cabecera">
          <div className="fila1">
            <Link href="/" className="marca">
              Préstamos Costa Norte
              <small>Chimbote · Trujillo · Chiclayo · Piura · Tumbes</small>
            </Link>
            <nav className="nav">
              <Link href="/">Préstamos</Link>
              <Link href="/prestamos/nuevo">Nuevo préstamo</Link>
              {s.usuario.rol === "gerente" && <Link href="/gerente">Panel gerencial</Link>}
              <Link href="/padron">Padrón RENIEC</Link>
            </nav>
            <div className="controles-sesion">
              <SelectorUsuario usuarios={s.usuarios} actual={s.usuario.id} />
              <SelectorFecha hoy={s.hoy} />
            </div>
          </div>
        </header>
        <div className={`aviso-fecha ${s.simulada ? "" : "real"}`}>
          {s.simulada
            ? `⏱ FECHA SIMULADA: ${formatoFechaLarga(s.hoy)} — los vencimientos, la mora y los estados se calculan a esta fecha (fecha real: ${formatoFechaLarga(s.hoyReal)}).`
            : `Fecha actual: ${formatoFechaLarga(s.hoy)} · Usuario: ${s.usuario.nombre}${s.usuario.agencia ? ` — Agencia ${s.usuario.agencia}` : " — todas las agencias"}`}
        </div>
        <main>{children}</main>
        <div className="pie">Préstamos personales a sola firma · TEA 30 % · Next.js + Supabase</div>
      </body>
    </html>
  );
}
