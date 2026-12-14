"use client";

import { conRed } from "../componentes/envioUnico";
import { useActionState, useState } from "react";
import { iniciarSesion } from "../acciones";
import { Errores } from "../componentes/ui";


export default function FormLogin() {
  const [estado, accion, enviando] = useActionState(conRed(iniciarSesion), { errores: [] });
  const [usuario, setUsuario] = useState("");
  const [clave, setClave] = useState("");
  return (
    <>
      <form action={accion} className="form-login">
        <div className="campo">
          <label htmlFor="usuario">Usuario</label>
          <input id="usuario" name="usuario" autoComplete="username" value={usuario} onChange={(e) => setUsuario(e.target.value)} required autoFocus />
        </div>
        <div className="campo">
          <label htmlFor="clave">Clave</label>
          <input id="clave" name="clave" type="password" autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required />
        </div>
        <Errores errores={estado.errores} />
        <button type="submit" disabled={enviando}>{enviando ? "Ingresando…" : "Ingresar"}</button>
      </form>
    </>
  );
}
