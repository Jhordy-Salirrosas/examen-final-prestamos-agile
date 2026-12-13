"use client";

import { useRef } from "react";
import { cambiarFecha, cambiarUsuario } from "../acciones";
import type { Usuario } from "@/lib/repositorio";

export function SelectorUsuario({ usuarios, actual }: { usuarios: Usuario[]; actual: number }) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={cambiarUsuario}>
      <label htmlFor="sel-usuario">Ingresar como</label>
      <select
        id="sel-usuario"
        name="usuario"
        defaultValue={actual}
        key={actual}
        onChange={() => form.current?.requestSubmit()}
      >
        <optgroup label="Asesores de venta (ven su agencia)">
          {usuarios.filter((u) => u.rol === "asesor").map((u) => (
            <option key={u.id} value={u.id}>Asesor — {u.agencia}</option>
          ))}
        </optgroup>
        <optgroup label="Gerencia (ve todas las agencias)">
          {usuarios.filter((u) => u.rol === "gerente").map((u) => (
            <option key={u.id} value={u.id}>Gerente</option>
          ))}
        </optgroup>
      </select>
    </form>
  );
}

export function SelectorFecha({ hoy }: { hoy: string }) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={cambiarFecha} className="reloj">
      <div>
        <label htmlFor="sel-fecha">Fecha actual (simulable)</label>
        <input
          id="sel-fecha"
          type="date"
          name="fecha"
          defaultValue={hoy}
          key={hoy}
          onChange={(e) => e.currentTarget.value && form.current?.requestSubmit()}
        />
      </div>
      <button name="accion" value="+1" title="Avanzar un día">+1 d</button>
      <button name="accion" value="+7" title="Avanzar una semana">+7 d</button>
      <button name="accion" value="+30" title="Avanzar 30 días">+30 d</button>
      <button name="accion" value="real" title="Volver a la fecha real">Hoy real</button>
    </form>
  );
}
