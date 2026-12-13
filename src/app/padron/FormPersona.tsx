"use client";

import { useActionState } from "react";
import { agregarPersonaPadron } from "../acciones";
import { Errores } from "../componentes/ui";

export default function FormPersona() {
  const [estado, accion, enviando] = useActionState(agregarPersonaPadron, { errores: [] });
  return (
    <form action={accion}>
      <div className="fila">
        <div className="campo"><label htmlFor="p-dni">DNI</label><input id="p-dni" name="dni" maxLength={8} inputMode="numeric" required /></div>
        <div className="campo"><label htmlFor="p-nom">Nombres</label><input id="p-nom" name="nombres" required /></div>
        <div className="campo"><label htmlFor="p-ap">Apellido paterno</label><input id="p-ap" name="apellido_paterno" required /></div>
        <div className="campo"><label htmlFor="p-am">Apellido materno</label><input id="p-am" name="apellido_materno" required /></div>
        <div className="campo"><label htmlFor="p-cad">Caducidad del DNI</label><input id="p-cad" name="fecha_caducidad" type="date" /><small>Vacío = no caduca</small></div>
        <label className="check"><input type="checkbox" name="fallecido" /> Fallecido</label>
      </div>
      <Errores errores={estado.errores} />
      <button type="submit" disabled={enviando} style={{ marginTop: 10 }}>{enviando ? "Guardando…" : "Agregar al padrón"}</button>
    </form>
  );
}
