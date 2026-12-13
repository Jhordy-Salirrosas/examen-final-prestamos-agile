// Consulta de identidad en RENIEC vía la API de Decolecta. La clave va en la variable de entorno
// DECOLECTA_API_KEY (Vercel), nunca en el repositorio. Si la API falla (sin clave, cupo agotado,
// error del servidor o tiempo de espera), se usa el padrón local como RESPALDO y se declara así.
import { buscarPersona, type Q } from "./repositorio";
import { nombreCompleto, type PersonaReniec } from "./negocio";

export type FuenteIdentidad = "reniec" | "local";

export interface DiscrepanciaIdentidad {
  reniec: string;
  padron: string;
}

export type ResultadoReniec =
  | { estado: "encontrado"; fuente: FuenteIdentidad; persona: PersonaReniec; aviso?: string }
  | { estado: "no_encontrado"; fuente: FuenteIdentidad; aviso?: string };

const URL_API = "https://api.decolecta.com/v1/reniec/dni";

const limpiar = (t: unknown) => String(t ?? "").trim().replace(/\s+/g, " ").toUpperCase();

/** Compara el nombre devuelto por Decolecta (RENIEC) contra el registrado en el padrón local para el mismo DNI. */
export function detectarDiscrepanciaPadron(
  reniec: Pick<PersonaReniec, "nombres" | "apellido_paterno" | "apellido_materno">,
  padron: Pick<PersonaReniec, "nombres" | "apellido_paterno" | "apellido_materno"> | null,
): DiscrepanciaIdentidad | null {
  if (!padron) return null;
  const nombreReniec = limpiar(nombreCompleto(reniec));
  const nombrePadron = limpiar(nombreCompleto(padron));
  return nombreReniec !== nombrePadron ? { reniec: nombreReniec, padron: nombrePadron } : null;
}

/** Detecta (si el plan de la API lo informa) que la persona figura como fallecida. */
function indicaFallecido(j: Record<string, unknown>): boolean {
  return Object.entries(j).some(([k, v]) =>
    /fallec|deceased|death|defunci/i.test(k) ? Boolean(v) && v !== "0" && v !== "NO" : /^(estado|status)$/i.test(k) && /FALLEC|DECEASED/i.test(String(v)),
  );
}

export async function consultarReniec(q: Q, dni: string, opciones: { forzarRespaldo?: boolean } = {}): Promise<ResultadoReniec> {
  const clave = process.env.DECOLECTA_API_KEY;
  let motivo: string;
  if (opciones.forzarRespaldo) motivo = "Simulación de falla de la API solicitada por el usuario.";
  else if (!clave) motivo = "La API RENIEC no está configurada en el servidor.";
  else {
    try {
      const r = await fetch(`${URL_API}?numero=${dni}`, {
        headers: { Authorization: `Bearer ${clave}`, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      if (r.ok && j.document_number) {
        const persona: PersonaReniec = {
          dni,
          nombres: limpiar(j.first_name),
          apellido_paterno: limpiar(j.first_last_name),
          apellido_materno: limpiar(j.second_last_name),
          nacionalidad: "PERUANA", // el DNI solo se emite a peruanos
          fecha_caducidad: null,
          fecha_nacimiento: null,
          fallecido: indicaFallecido(j),
        };
        if (!persona.nombres || !persona.apellido_paterno) return { estado: "no_encontrado", fuente: "reniec" };
        return { estado: "encontrado", fuente: "reniec", persona };
      }
      if (r.ok || r.status === 404 || r.status === 422 || r.status === 400) return { estado: "no_encontrado", fuente: "reniec" };
      motivo = r.status === 401 || r.status === 403 || r.status === 429
        ? `La API RENIEC rechazó la consulta (HTTP ${r.status}: clave inválida o cupo agotado).`
        : `La API RENIEC respondió con error (HTTP ${r.status}).`;
    } catch (e) {
      motivo = (e as Error).name === "TimeoutError" ? "La API RENIEC no respondió a tiempo." : "No se pudo conectar con la API RENIEC.";
    }
  }
  const aviso = `RESPALDO: ${motivo} Se usó el padrón local (réplica de demostración), no RENIEC en línea.`;
  const local = await buscarPersona(q, dni);
  return local ? { estado: "encontrado", fuente: "local", persona: local, aviso } : { estado: "no_encontrado", fuente: "local", aviso };
}

// ---------- RUC (SUNAT vía Decolecta) ----------

export type ResultadoSunat =
  | { estado: "encontrado"; fuente: "sunat"; razonSocial: string; situacion: string }
  | { estado: "no_encontrado"; fuente: "sunat" }
  | { estado: "sin_verificar"; fuente: "verificador"; aviso: string };

const URL_SUNAT = "https://api.decolecta.com/v1/sunat/ruc";

/**
 * Valida en SUNAT (Decolecta) que el RUC exista. Si la API falla, el RUC queda validado solo por su
 * dígito verificador (se declara como respaldo); la identidad igual se verifica con el DNI contenido.
 */
export async function consultarSunat(ruc: string, opciones: { forzarRespaldo?: boolean } = {}): Promise<ResultadoSunat> {
  const clave = process.env.DECOLECTA_API_KEY;
  let motivo: string;
  if (opciones.forzarRespaldo) motivo = "Simulación de falla de la API solicitada por el usuario.";
  else if (!clave) motivo = "La API SUNAT no está configurada en el servidor.";
  else {
    try {
      const r = await fetch(`${URL_SUNAT}?numero=${ruc}`, {
        headers: { Authorization: `Bearer ${clave}`, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      if (r.ok && (j.numero_documento || j.razon_social)) {
        const situacion = [limpiar(j.estado), limpiar(j.condicion)].filter(Boolean).join(" · ");
        return { estado: "encontrado", fuente: "sunat", razonSocial: limpiar(j.razon_social), situacion };
      }
      if (r.ok || r.status === 404 || r.status === 422 || r.status === 400) return { estado: "no_encontrado", fuente: "sunat" };
      motivo = `La API SUNAT respondió con error (HTTP ${r.status}).`;
    } catch (e) {
      motivo = (e as Error).name === "TimeoutError" ? "La API SUNAT no respondió a tiempo." : "No se pudo conectar con la API SUNAT.";
    }
  }
  return { estado: "sin_verificar", fuente: "verificador", aviso: `RESPALDO RUC: ${motivo} El RUC se validó solo por su dígito verificador.` };
}
