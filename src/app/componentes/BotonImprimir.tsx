"use client";

export default function BotonImprimir({ texto = "Imprimir / Guardar PDF" }: { texto?: string }) {
  return <button type="button" onClick={() => window.print()}>{texto}</button>;
}
