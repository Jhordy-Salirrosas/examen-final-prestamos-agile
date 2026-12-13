import type { Metadata } from "next";
import "./globals.css";
import { obtenerSesion } from "@/lib/sesion";
import { formatoFechaLarga } from "@/lib/fechas";
import { SelectorUsuario, SelectorFecha } from "./componentes/ControlesSesion";
import Lateral from "./componentes/Lateral";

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
        <div className="app">
          <Lateral esGerente={s.usuario.rol === "gerente"} usuario={s.usuario.nombre} agencia={s.usuario.agencia} />
          <div className="contenido">
            <header className="barra-sup">
              <div className="contexto">
                <b>{s.usuario.agencia ? `Agencia ${s.usuario.agencia}` : "Todas las agencias"}</b> · {formatoFechaLarga(s.hoy)}
              </div>
              <div className="controles-sesion">
                <SelectorUsuario usuarios={s.usuarios} actual={s.usuario.id} />
                <SelectorFecha hoy={s.hoy} />
              </div>
            </header>
            <div className={`aviso-fecha ${s.simulada ? "" : "real"}`}>
              {s.simulada
                ? `⏱ FECHA SIMULADA: ${formatoFechaLarga(s.hoy)} — los vencimientos, la mora y los estados se calculan a esta fecha (fecha real: ${formatoFechaLarga(s.hoyReal)}).`
                : `Fecha actual: ${formatoFechaLarga(s.hoy)} · Usuario: ${s.usuario.nombre}${s.usuario.agencia ? ` — Agencia ${s.usuario.agencia}` : " — todas las agencias"}`}
            </div>
            <main>{children}</main>
            <div className="pie">Préstamos personales a sola firma · TEA 30 % · Next.js + Supabase</div>
          </div>
        </div>
      </body>
    </html>
  );
}
