"use client";

import { useRef } from "react";
import { useFormStatus } from "react-dom";
import { cambiarFecha } from "../acciones";
import CampoFecha from "./CampoFecha";
import { formatoFecha } from "@/lib/fechas";

export function SelectorFecha({ hoy, hoyReal, cajaAbierta = false }: { hoy: string; hoyReal?: string; cajaAbierta?: boolean }) {
  const form = useRef<HTMLFormElement>(null);
  const confirmarCambio = (e: React.FormEvent<HTMLFormElement>) => {
    if (!cajaAbierta) return;
    const boton = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (boton?.value === "real" && hoy === hoyReal) return;
    const ok = window.confirm(
      `La caja del ${formatoFecha(hoy)} está abierta.\n\nAl cambiar la fecha se cerrará automáticamente cuadrada con el sistema ` +
        "(cierre de demostración, SIN conteo físico) y quedará marcada como «Cierre automático por cambio de fecha».\n\n" +
        "Para un arqueo real, cancele y ciérrela antes desde Caja. ¿Cambiar la fecha de todos modos?",
    );
    if (!ok) e.preventDefault();
  };
  return (
    <form
      ref={form}
      action={cambiarFecha}
      className="reloj"
      onSubmit={confirmarCambio}
      onKeyDown={(e) => {
        // Enter en el campo de fecha aplica la fecha escrita (sin esto el navegador usaría el botón «−30 d»).
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
          e.preventDefault();
          form.current?.requestSubmit();
        }
      }}
    >
      <Controles hoy={hoy} enviar={() => form.current?.requestSubmit()} />
    </form>
  );
}

/** Mientras el servidor aplica la fecha, campo y botones quedan deshabilitados (evita saltos dobles). */
function Controles({ hoy, enviar }: { hoy: string; enviar: () => void }) {
  const { pending } = useFormStatus();
  return (
    <fieldset disabled={pending} aria-busy={pending} className="reloj-controles">
      <div>
        <label htmlFor="sel-fecha">Fecha actual (simulable)</label>
        <CampoFecha
          key={hoy}
          id="sel-fecha"
          name="fecha"
          valor={hoy}
          onCambio={(iso) => { if (iso && iso !== hoy) enviar(); }}
        />
      </div>
      <button name="accion" value="-30" title="Retroceder 30 días">−30 d</button>
      <button name="accion" value="-7" title="Retroceder una semana">−7 d</button>
      <button name="accion" value="-1" title="Retroceder un día">−1 d</button>
      <button name="accion" value="+1" title="Avanzar un día">+1 d</button>
      <button name="accion" value="+7" title="Avanzar una semana">+7 d</button>
      <button name="accion" value="+30" title="Avanzar 30 días">+30 d</button>
      <button name="accion" value="real" title="Volver a la fecha real">Hoy real</button>
      {pending && <span className="mini">Cambiando fecha…</span>}
    </fieldset>
  );
}
