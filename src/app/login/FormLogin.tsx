"use client";

import { conRed } from "../componentes/envioUnico";
import { useActionState, useState } from "react";
import { iniciarSesion } from "../acciones";
import { Errores } from "../componentes/ui";

interface Cuenta { usuario: string; clave: string; rol: string; agencia: string | null }

export default function FormLogin({ cuentas }: { cuentas: Cuenta[] }) {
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
      {cuentas.length > 0 && (
      <details className="demo-cuentas" data-testid="cuentas-demo">
        <summary><h2 style={{ display: "inline" }}>Cuentas de demostración</h2> <span className="mini">(panel auxiliar solo para la exposición)</span></summary>
        <table>
          <thead><tr><th>Rol</th><th>Usuario</th><th>Clave</th><th /></tr></thead>
          <tbody>
            {cuentas.map((c) => (
              <tr key={c.usuario}>
                <td>{c.rol === "gerente" ? <b>Gerente (todas)</b> : <>Asesor · {c.agencia}</>}</td>
                <td><code>{c.usuario}</code></td>
                <td><code>{c.clave}</code></td>
                <td>
                  <button type="button" className="sec chico" onClick={() => { setUsuario(c.usuario); setClave(c.clave); }}>
                    Usar
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      )}
    </>
  );
}
