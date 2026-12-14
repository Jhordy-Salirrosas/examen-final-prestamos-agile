// Cuenta bancaria de la empresa para cobros por transferencia (se muestra al asesor para dictarla al cliente).
// Configurable en Vercel; los valores por defecto son de DEMOSTRACIÓN para el examen.
export interface CuentaEmpresa { banco: string; titular: string; cuenta: string; cci: string; demo: boolean }

export function cuentaEmpresa(): CuentaEmpresa {
  const e = process.env;
  const demo = !e.TRANSFERENCIA_CUENTA;
  return {
    banco: e.TRANSFERENCIA_BANCO ?? "BCP",
    titular: e.TRANSFERENCIA_TITULAR ?? "PRÉSTAMOS COSTA NORTE S.A.C.",
    cuenta: e.TRANSFERENCIA_CUENTA ?? "310-0000000-0-00",
    cci: e.TRANSFERENCIA_CCI ?? "002-310-000000000000-00",
    demo,
  };
}
