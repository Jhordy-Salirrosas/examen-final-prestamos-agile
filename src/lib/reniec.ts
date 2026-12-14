// Consulta de identidad en RENIEC vía la API de Decolecta. La clave va en la variable de entorno
// DECOLECTA_API_KEY (Vercel), nunca en el repositorio. Si la API falla (sin clave, cupo agotado,
// error del servidor o tiempo de espera), se usa el padrón local como RESPALDO y se declara así.
import { buscarPersona, type Q } from "./repositorio";
import { DNI_VALIDO, nombreCompleto, type PersonaReniec, type RepresentanteLegal } from "./negocio";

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

// ---------- RUC (SUNAT vía Decolecta + representantes legales SUNAT) ----------

export type FuenteRepresentantes = "decolecta" | "sunat_publico" | "no_disponible";

export type ResultadoSunat =
  | {
      estado: "encontrado";
      fuente: "sunat";
      razonSocial: string;
      estadoContribuyente: string;
      condicionContribuyente: string;
      situacion: string;
      tipoContribuyente?: string;
      actividadEconomica?: string;
      direccion?: string;
      endpoint: "ruc/full" | "ruc";
      camposApi: string[];
      representantes: RepresentanteLegal[];
      fuenteRepresentantes: FuenteRepresentantes;
    }
  | { estado: "no_encontrado"; fuente: "sunat" }
  | { estado: "sin_verificar"; fuente: "verificador"; aviso: string };

const URL_SUNAT = "https://api.decolecta.com/v1/sunat/ruc";
const URL_SUNAT_FULL = "https://api.decolecta.com/v1/sunat/ruc/full";

const ENTIDADES_HTML: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ",
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", uuml: "ü", ntilde: "ñ",
  Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú", Uuml: "Ü", Ntilde: "Ñ",
};

function decodificarHtml(texto: string): string {
  return texto
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, k) => ENTIDADES_HTML[k] ?? ENTIDADES_HTML[k.toLowerCase()] ?? m);
}

/**
 * Extrae propietarios o representantes legales SOLO si la respuesta JSON real de Decolecta los incluye.
 * Nunca inventa ni deduce campos ausentes.
 */
export function extraerRepresentantesDecolecta(j: Record<string, unknown>): RepresentanteLegal[] {
  const candidatos = [
    j.representantes_legales,
    j.representantes,
    j.representante_legal,
    j.propietarios,
    j.propietario,
    j.titular,
  ];
  const lista: RepresentanteLegal[] = [];
  const agregar = (item: unknown) => {
    if (!item || typeof item !== "object") return;
    const o = item as Record<string, unknown>;
    const nombre = limpiar(o.nombre ?? o.nombres ?? o.nombre_completo ?? o.razon_social ?? o.apellidos_y_nombres);
    if (!nombre) return;
    const cargo = limpiar(o.cargo ?? o.tipo ?? o.rol) || "REPRESENTANTE LEGAL";
    const desde = limpiar(o.fecha_desde ?? o.desde ?? o.fecha) || undefined;
    const docRaw = String(o.dni ?? o.numero_documento ?? o.documento ?? o.nro_documento ?? "").replace(/\D/g, "");
    const dni = DNI_VALIDO.test(docRaw) ? docRaw : undefined;
    lista.push({ nombre, cargo, ...(desde ? { desde } : {}), ...(dni ? { dni } : {}) });
  };
  for (const c of candidatos) {
    if (Array.isArray(c)) c.forEach(agregar);
    else if (c && typeof c === "object") agregar(c);
  }
  return lista;
}

/**
 * Parsea la tabla pública de Representantes Legales de SUNAT replicada en DatosPerú.
 * Extrae únicamente nombre completo, cargo y fecha "desde" publicados.
 */
export function parsearRepresentantesDatosPeru(html: string): RepresentanteLegal[] {
  const seccion = html.match(/<h[23][^>]*>[^<]*Representantes[^<]*<\/h[23]>[\s\S]*?<table[^>]*>([\s\S]*?)<\/table>/i);
  if (!seccion) return [];
  const filas = [...seccion[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const vistos = new Set<string>();
  const lista: RepresentanteLegal[] = [];
  for (const [, fila] of filas) {
    const celdas = [...fila.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (celdas.length < 2) continue;
    const nombreHtml = celdas[0].replace(/<span[^>]*>\s*\d+\s+empresas?\s*<\/span>/gi, "");
    const nombre = limpiar(decodificarHtml(nombreHtml.replace(/<[^>]+>/g, " ")));
    const cargo = limpiar(decodificarHtml(celdas[1].replace(/<[^>]+>/g, " ")));
    const desde = celdas[2] ? limpiar(decodificarHtml(celdas[2].replace(/<[^>]+>/g, " "))) : "";
    if (!nombre || !cargo || /^(NOMBRE|NO HAY INFORMACI)/i.test(nombre)) continue;
    const clave = `${nombre}|${cargo}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    lista.push({ nombre, cargo, ...(desde && desde !== "-" ? { desde } : {}) });
  }
  return lista;
}

/** Convierte la razón social SUNAT en un slug URL (eliminando puntos de S.A.C. / E.I.R.L.). */
export function slugEmpresa(razonSocial: string): string {
  return razonSocial
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Parsea la sección "Representante(s) legal(es)" publicada en RucPerú.
 * Extrae únicamente nombre completo, cargo y fecha "desde" publicados.
 */
export function parsearRepresentantesRucPeru(html: string): RepresentanteLegal[] {
  const seccion = html.match(/Representante\(s\)\s*legal\(es\):[\s\S]*?<ul[^>]*>([\s\S]*?)<\/ul>/i);
  if (!seccion) return [];
  const items = [...seccion[1].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
  const vistos = new Set<string>();
  const lista: RepresentanteLegal[] = [];
  for (const [, item] of items) {
    const mNombre = item.match(/<strong[^>]*>([\s\S]*?)<\/strong>/i);
    if (!mNombre) continue;
    const nombre = limpiar(decodificarHtml(mNombre[1].replace(/<[^>]+>/g, " ")));
    const texto = decodificarHtml(item.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " "));
    const mCargo = texto.match(/Cargo:\s*([^\n]+)/i);
    const mDesde = texto.match(/Desde:\s*([^\n]+)/i);
    const cargo = limpiar(mCargo?.[1] ?? "") || "REPRESENTANTE LEGAL";
    const desde = limpiar(mDesde?.[1] ?? "") || undefined;
    if (!nombre) continue;
    const clave = `${nombre}|${cargo}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    lista.push({ nombre, cargo, ...(desde && desde !== "-" ? { desde } : {}) });
  }
  return lista;
}

async function fetchHtmlPublico(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(7000),
      cache: "no-store",
    });
    if (!r.ok) return null;
    return await r.text();
  } catch {
    return null;
  }
}

/**
 * Consulta los representantes legales públicos de SUNAT (DatosPerú y RucPerú) cuando la API de Decolecta
 * no expone el campo de representantes legales para un RUC 20. Verifica siempre que la página corresponda al RUC.
 */
export async function consultarRepresentantesSunatPublico(ruc: string, razonSocial = ""): Promise<RepresentanteLegal[]> {
  const slug = razonSocial ? slugEmpresa(razonSocial) : "";

  // 1. Intento directo en paralelo contra páginas cacheadas por slug (DatosPerú y RucPerú).
  if (slug) {
    const [htmlDp, htmlRp] = await Promise.all([
      fetchHtmlPublico(`https://www.datosperu.org/empresa-${slug}-${ruc}.php`),
      fetchHtmlPublico(`https://rucperu.com/${slug}/`),
    ]);
    if (htmlDp && htmlDp.includes(ruc)) {
      const reps = parsearRepresentantesDatosPeru(htmlDp);
      if (reps.length > 0) return reps;
    }
    if (htmlRp && htmlRp.includes(ruc)) {
      const reps = parsearRepresentantesRucPeru(htmlRp);
      if (reps.length > 0) return reps;
    }
  }

  // 2. Búsqueda por RUC en DatosPerú.
  const htmlBuscarDp = await fetchHtmlPublico(`https://www.datosperu.org/buscador_empresas.php?buscar=${ruc}`);
  if (htmlBuscarDp) {
    const reEnlace = new RegExp(`href=["'](/empresa-[^"']*${ruc}\\.php)["']`, "i");
    const m = htmlBuscarDp.match(reEnlace);
    if (m) {
      const htmlEmpresa = await fetchHtmlPublico(`https://www.datosperu.org${m[1]}`);
      if (htmlEmpresa) {
        const reps = parsearRepresentantesDatosPeru(htmlEmpresa);
        if (reps.length > 0) return reps;
      }
    }
  }

  // 3. Búsqueda por RUC en RucPerú (verificando que la ficha contenga el RUC exacto).
  const htmlBuscarRp = await fetchHtmlPublico(`https://rucperu.com/?s=${ruc}`);
  if (htmlBuscarRp) {
    const enlaces = [...htmlBuscarRp.matchAll(/<article[^>]*>[\s\S]*?href=["'](https:\/\/rucperu\.com\/[^"']+)["']/gi)]
      .map((m) => m[1])
      .slice(0, 3);
    for (const enlace of enlaces) {
      const htmlFicha = await fetchHtmlPublico(enlace);
      if (htmlFicha && htmlFicha.includes(ruc)) {
        const reps = parsearRepresentantesRucPeru(htmlFicha);
        if (reps.length > 0) return reps;
      }
    }
  }

  return [];
}

async function consultarEndpointDecolecta(
  url: string,
  ruc: string,
  clave: string,
): Promise<{ ok: true; json: Record<string, unknown> } | { ok: false; status: number; error?: string }> {
  try {
    const r = await fetch(`${url}?numero=${ruc}`, {
      headers: { Authorization: `Bearer ${clave}`, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (r.ok && (j.numero_documento || j.razon_social)) return { ok: true, json: j };
    return { ok: false, status: r.status };
  } catch (e) {
    return { ok: false, status: 0, error: (e as Error).name === "TimeoutError" ? "timeout" : "red" };
  }
}

/**
 * Valida en SUNAT (Decolecta) que el RUC exista. Para RUC 20 intenta primero `/v1/sunat/ruc/full` y, si no
 * está disponible, usa `/v1/sunat/ruc`; si Decolecta no expone representantes legales, consulta los directorios
 * públicos SUNAT (DatosPerú / RucPerú). Si la API falla, devuelve `sin_verificar`.
 */
export async function consultarSunat(ruc: string, opciones: { forzarRespaldo?: boolean } = {}): Promise<ResultadoSunat> {
  const clave = process.env.DECOLECTA_API_KEY;
  let motivo: string;
  if (opciones.forzarRespaldo) motivo = "Simulación de falla de la API solicitada por el usuario.";
  else if (!clave) motivo = "La API SUNAT no está configurada en el servidor.";
  else {
    const esRuc20 = ruc.startsWith("20");
    let endpoint: "ruc/full" | "ruc" = esRuc20 ? "ruc/full" : "ruc";
    let res = await consultarEndpointDecolecta(esRuc20 ? URL_SUNAT_FULL : URL_SUNAT, ruc, clave);
    if (!res.ok && esRuc20) {
      endpoint = "ruc";
      res = await consultarEndpointDecolecta(URL_SUNAT, ruc, clave);
    }
    if (res.ok) {
      const j = res.json;
      const razonSocial = limpiar(j.razon_social);
      if (!razonSocial) {
        return {
          estado: "sin_verificar",
          fuente: "verificador",
          aviso: "La API SUNAT devolvió una respuesta incompleta (sin razón social).",
        };
      }
      const estadoContribuyente = limpiar(j.estado);
      const condicionContribuyente = limpiar(j.condicion);
      const situacion = [estadoContribuyente, condicionContribuyente].filter(Boolean).join(" · ");
      let representantes = extraerRepresentantesDecolecta(j);
      let fuenteRepresentantes: FuenteRepresentantes = representantes.length > 0 ? "decolecta" : "no_disponible";
      if (esRuc20 && representantes.length === 0) {
        representantes = await consultarRepresentantesSunatPublico(ruc, razonSocial);
        if (representantes.length > 0) fuenteRepresentantes = "sunat_publico";
      }
      return {
        estado: "encontrado",
        fuente: "sunat",
        razonSocial,
        estadoContribuyente,
        condicionContribuyente,
        situacion,
        tipoContribuyente: limpiar(j.tipo) || undefined,
        actividadEconomica: limpiar(j.actividad_economica) || undefined,
        direccion: limpiar(j.direccion) || undefined,
        endpoint,
        camposApi: Object.keys(j),
        representantes,
        fuenteRepresentantes,
      };
    }
    if (res.status === 200 || res.status === 404 || res.status === 422 || res.status === 400) {
      return { estado: "no_encontrado", fuente: "sunat" };
    }
    motivo = res.error === "timeout"
      ? "La API SUNAT no respondió a tiempo."
      : res.error === "red"
        ? "No se pudo conectar con la API SUNAT."
        : `La API SUNAT respondió con error (HTTP ${res.status}).`;
  }
  return { estado: "sin_verificar", fuente: "verificador", aviso: `RESPALDO RUC: ${motivo} El RUC se validó solo por su dígito verificador.` };
}
