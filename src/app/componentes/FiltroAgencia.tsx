import { fijarAgencia } from "../acciones";
import type { Agencia } from "@/lib/repositorio";

/** Filtro de agencia del gerente: se recuerda (cookie) y es el mismo en panel, personal y cierres. */
export default function FiltroAgencia({ agencias, actual, volver }: { agencias: Agencia[]; actual: number | null; volver: string }) {
  return (
    <form action={fijarAgencia} className="fila no-imprimir" data-testid="filtro-agencia">
      <input type="hidden" name="volver" value={volver} />
      <div className="campo">
        <label htmlFor="filtro-agencia">Agencia</label>
        <select id="filtro-agencia" name="agencia" defaultValue={actual ?? ""} key={actual ?? "todas"}>
          <option value="">Todas las agencias</option>
          {agencias.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
        </select>
      </div>
      <button type="submit" className="sec">Aplicar</button>
    </form>
  );
}
