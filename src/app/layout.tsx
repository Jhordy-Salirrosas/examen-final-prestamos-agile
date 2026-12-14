import type { Metadata } from "next";
import RecargaVersion from "./componentes/RecargaVersion";
import "./globals.css";
import { leerSesion } from "@/lib/sesion";
import { formatoFecha, formatoFechaLarga } from "@/lib/fechas";
import { SelectorFecha } from "./componentes/ControlesSesion";
import Lateral from "./componentes/Lateral";

export const metadata: Metadata = {
  title: "Préstamos Costa Norte",
  description: "Registro de préstamos personales por agencia, caja, cronograma de pagos y cobranza.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const s = await leerSesion();
  if (!s) {
    return (
      <html lang="es">
        <body>{children}<RecargaVersion /></body>
      </html>
    );
  }
  const esGerente = s.usuario.rol === "gerente";
  return (
    <html lang="es">
      <body>
        <div className="app">
          <Lateral
            esGerente={esGerente}
            usuario={s.usuario.nombre}
            agencia={s.usuario.agencia}
            cajaAbierta={s.cajaAbierta}
          />
          <div className="contenido">
            <header className="barra-sup">
              <div className="contexto">
                <b>{s.usuario.agencia ? `Agencia ${s.usuario.agencia}` : "Gerencia · todas las agencias"}</b> · {formatoFechaLarga(s.hoy)}
                {!esGerente && (
                  <span className={`etiqueta ${s.cajaAbierta ? "e-verde" : "e-rojo"}`} data-testid="estado-caja" style={{ marginLeft: 8 }}>
                    Caja {s.cajaAbierta ? "abierta" : "cerrada"}
                  </span>
                )}
              </div>
              <div className="controles-sesion">
                <SelectorFecha hoy={s.hoy} hoyReal={s.hoyReal} cajaAbierta={!esGerente && s.cajaAbierta} />
              </div>
            </header>
            <div className={`aviso-fecha ${s.simulada ? "" : "real"}`}>
              {s.simulada
                ? `⏱ FECHA SIMULADA: ${formatoFechaLarga(s.hoy)} (${formatoFecha(s.hoy)}). Solo afecta a su sesión (los demás usuarios siguen en su propia fecha); los vencimientos, los estados y la caja se calculan a esta fecha${!esGerente && s.cajaAbierta ? " · caja del día simulado abierta automáticamente para pruebas" : ""} (fecha real: ${formatoFecha(s.hoyReal)}).`
                : `Fecha actual: ${formatoFecha(s.hoy)} · Usuario: ${s.usuario.nombre}${s.usuario.agencia ? ` — Agencia ${s.usuario.agencia}` : " — gerencia (solo lectura)"}`}
            </div>
            <main>{children}</main>
            <div className="pie">Préstamos personales a sola firma · TEA 30 % · Next.js + Supabase</div>
          </div>
        </div>
        <RecargaVersion />
      </body>
    </html>
  );
}
