import { redirect } from "next/navigation";
import { leerSesion } from "@/lib/sesion";
import { CUENTAS_DEMO } from "@/lib/cuentas";
import FormLogin from "./FormLogin";

export default async function Login() {
  const s = await leerSesion();
  if (s) redirect(s.usuario.rol === "gerente" ? "/gerente" : "/caja");
  return (
    <div className="login">
      <section className="login-caja">
        <div className="marca-login">
          <span className="logo">CN</span>
          <div>
            <b>Préstamos Costa Norte</b>
            <small>Préstamos personales a sola firma · 5 agencias · TEA 30 %</small>
          </div>
        </div>
        <h1>Ingresar al sistema</h1>
        <p className="subtitulo">El gerente ve el panel gerencial, el personal y los cierres de caja (solo lectura). Cada asesor opera solo su agencia y necesita la caja abierta.</p>
        <FormLogin cuentas={CUENTAS_DEMO.map(({ usuario, clave, rol, agencia }) => ({ usuario, clave, rol, agencia }))} />
      </section>
    </div>
  );
}
