"use client";

/** Descarga una tabla como CSV (separador «;» y BOM para que Excel en español la abra bien). */
export default function BotonCsv({ archivo, columnas, filas, texto = "Exportar CSV" }: {
  archivo: string;
  columnas: string[];
  filas: (string | number)[][];
  texto?: string;
}) {
  const descargar = () => {
    const celda = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const csv = "﻿" + [columnas, ...filas].map((f) => f.map(celda).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = archivo;
    a.click();
    URL.revokeObjectURL(url);
  };
  return <button type="button" className="sec chico no-imprimir" onClick={descargar} disabled={!filas.length}>{texto}</button>;
}
