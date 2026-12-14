"use client";

import { useState } from "react";
import { leerFecha, leerFechaNacimiento } from "@/lib/fechas";

const aDMY = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");

/** Campo de fecha en formato dd/mm/aaaa (independiente del idioma del navegador). */
export default function CampoFecha({
  id, name, valor = "", onCambio, required, placeholder = "dd/mm/aaaa", disabled, nacimiento = false,
}: {
  id: string;
  name: string;
  valor?: string; // ISO
  onCambio?: (iso: string | null) => void;
  required?: boolean;
  placeholder?: string;
  disabled?: boolean;
  nacimiento?: boolean;
}) {
  const [texto, setTexto] = useState(aDMY(valor));
  const parsear = nacimiento ? leerFechaNacimiento : leerFecha;
  const rango = nacimiento ? "1900 y 2100" : "2000 y 2100";
  const invalido = texto.length === 10 && !parsear(texto);
  return (
    <>
    <input
      id={id}
      name={name}
      value={texto}
      inputMode="numeric"
      placeholder={placeholder}
      maxLength={10}
      required={required}
      disabled={disabled}
      pattern="\d{2}/\d{2}/\d{4}"
      title={invalido ? `Fecha no válida: use dd/mm/aaaa con un año entre ${rango}` : "Formato dd/mm/aaaa"}
      aria-invalid={invalido || undefined}
      className={invalido ? "invalido" : undefined}
      onChange={(e) => {
        let v = e.target.value.replace(/[^\d/]/g, "");
        const solo = v.replace(/\//g, "");
        if (!v.includes("/") || v.length > texto.length) {
          v = solo.slice(0, 2) + (solo.length > 2 ? "/" + solo.slice(2, 4) : "") + (solo.length > 4 ? "/" + solo.slice(4, 8) : "");
        }
        setTexto(v);
        onCambio?.(parsear(v));
      }}
    />
    {invalido && (
      <small className="error-fecha" role="alert">Fecha no válida: use dd/mm/aaaa con un año entre {rango}.</small>
    )}
    </>
  );
}
