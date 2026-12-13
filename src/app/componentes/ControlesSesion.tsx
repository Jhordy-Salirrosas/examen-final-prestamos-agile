"use client";

import { useRef } from "react";
import { cambiarFecha } from "../acciones";
import CampoFecha from "./CampoFecha";

export function SelectorFecha({ hoy }: { hoy: string }) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form
      ref={form}
      action={cambiarFecha}
      className="reloj"
      onKeyDown={(e) => {
        // Enter en el campo de fecha aplica la fecha escrita (sin esto el navegador usaría el botón «−30 d»).
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
          e.preventDefault();
          form.current?.requestSubmit();
        }
      }}
    >
      <div>
        <label htmlFor="sel-fecha">Fecha actual (simulable)</label>
        <CampoFecha
          key={hoy}
          id="sel-fecha"
          name="fecha"
          valor={hoy}
          onCambio={(iso) => iso && iso !== hoy && form.current?.requestSubmit()}
        />
      </div>
      <button name="accion" value="-30" title="Retroceder 30 días">−30 d</button>
      <button name="accion" value="-7" title="Retroceder una semana">−7 d</button>
      <button name="accion" value="-1" title="Retroceder un día">−1 d</button>
      <button name="accion" value="+1" title="Avanzar un día">+1 d</button>
      <button name="accion" value="+7" title="Avanzar una semana">+7 d</button>
      <button name="accion" value="+30" title="Avanzar 30 días">+30 d</button>
      <button name="accion" value="real" title="Volver a la fecha real">Hoy real</button>
    </form>
  );
}
