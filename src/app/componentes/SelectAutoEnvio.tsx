"use client";

/** Select que aplica el filtro al cambiar (envía su formulario), sin esperar al botón Buscar. */
export default function SelectAutoEnvio(props: { id: string; name: string; defaultValue: string; opciones: [string, string][] }) {
  return (
    <select
      id={props.id}
      name={props.name}
      defaultValue={props.defaultValue}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}
    >
      {props.opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
    </select>
  );
}
