import { afterEach, describe, expect, it, vi } from "vitest";
import {
  coincideRepresentante,
  mismoNombrePersona,
  validarEstadoEmpresaSunat,
  validarRuc,
  type RepresentanteLegal,
} from "@/lib/negocio";
import {
  consultarSunat,
  extraerRepresentantesDecolecta,
  parsearRepresentantesDatosPeru,
  parsearRepresentantesRucPeru,
  slugEmpresa,
} from "@/lib/reniec";

const HTML_UPAO = `
<h2>Representantes Legales</h2>
<table>
  <tr><th>Nombre</th><th>Cargo</th><th>Desde</th></tr>
  <tr>
    <td><a href="/ejecutivos-1.php"> PERALTA CHAVEZ FELICITA YOLANDA <span class="badge">5 empresas</span></a></td>
    <td>REPRESENTANTE DE UNIVERSIDADES</td>
    <td>18 DE NOVIEMBRE DE 2015</td>
  </tr>
  <tr>
    <td><a href="/ejecutivos-2.php"> ALARCON VASQUEZ ENRIQUE <span class="badge">2 empresas</span></a></td>
    <td>APODERADO</td>
    <td>24 DE AGOSTO DE 2022</td>
  </tr>
</table>
`;

const HTML_RUCPERU_UPAO = `
<table><tr><td>RUC:</td><td>20141878477</td></tr>
<tr><td>Representante(s) legal(es):</td><td><ul class="cruc-list">
  <li><strong>PERALTA CHAVEZ FELICITA YOLANDA</strong><br/>Cargo: REPRESENTANTE DE UNIVERSIDADES<br/>Desde: 18/11/2015</li>
  <li><strong>ALARCON VASQUEZ ENRIQUE</strong><br/>Cargo: APODERADO<br/>Desde: 24/08/2022</li>
</ul></td></tr></table>
`;

const HTML_EIRL = `
<h3>Representantes Legales</h3>
<table>
  <tr><th>Nombre</th><th>Cargo</th><th>Desde</th></tr>
  <tr>
    <td><span>QUI&Ntilde;ONES PE&Ntilde;A JOS&Eacute;</span></td>
    <td>TITULAR-GERENTE</td>
    <td>4 DE MAYO DE 2022</td>
  </tr>
</table>
`;

describe("RUC 20: validación de formato, dígito verificador y estado SUNAT", () => {
  it("acepta RUC 20 reales con dígito verificador válido (UPAO, Rextie, Supermercados Peruanos)", () => {
    expect(validarRuc("20141878477")).toEqual({ tipo: "20" });
    expect(validarRuc("20601030013")).toEqual({ tipo: "20" });
    expect(validarRuc("20100070970")).toEqual({ tipo: "20" });
  });

  it("rechaza RUC 20 con dígito verificador inválido, longitud incorrecta o series no admitidas", () => {
    expect(validarRuc("20141878470")).toMatchObject({ error: expect.stringMatching(/verificador/) });
    expect(validarRuc("2014187847")).toMatchObject({ error: expect.stringMatching(/11 dígitos/) });
    expect(validarRuc("201418784771")).toMatchObject({ error: expect.stringMatching(/11 dígitos/) });
    expect(validarRuc("17141878477")).toMatchObject({ error: expect.stringMatching(/serie 20/) });
  });

  it("exige estado ACTIVO y condición HABIDO para empresas RUC 20", () => {
    expect(validarEstadoEmpresaSunat("ACTIVO", "HABIDO")).toEqual([]);
    expect(validarEstadoEmpresaSunat("BAJA DEFINITIVA", "HABIDO")[0]).toMatch(/BAJA DEFINITIVA/);
    expect(validarEstadoEmpresaSunat("ACTIVO", "NO HABIDO")[0]).toMatch(/NO HABIDO/);
    expect(validarEstadoEmpresaSunat("SUSPENSION TEMPORAL", "NO HALLADO")).toHaveLength(2);
  });
});

describe("RUC 20: coincidencia de propietario / representante legal con DNI en RENIEC", () => {
  const repsUpao: RepresentanteLegal[] = [
    { nombre: "PERALTA CHAVEZ FELICITA YOLANDA", cargo: "REPRESENTANTE DE UNIVERSIDADES", desde: "18 DE NOVIEMBRE DE 2015" },
    { nombre: "ALARCON VASQUEZ ENRIQUE", cargo: "APODERADO", desde: "24 DE AGOSTO DE 2022" },
  ];

  it("acepta al representante legal de la UPAO cuando su nombre en RENIEC coincide (sin importar orden ni tildes)", () => {
    expect(mismoNombrePersona("PERALTA CHAVEZ FELICITA YOLANDA", "FELÍCITA YOLANDA PERALTA CHÁVEZ")).toBe(true);
    expect(repsUpao.some((r) => coincideRepresentante(r, "17935597", "FELÍCITA YOLANDA PERALTA CHÁVEZ"))).toBe(true);
    expect(repsUpao.some((r) => coincideRepresentante(r, "18000001", "ENRIQUE ALARCÓN VÁSQUEZ"))).toBe(true);
  });

  it("impide suplantación: rechaza RUC de la UPAO con un DNI ajeno como si fuera propietario", () => {
    expect(repsUpao.some((r) => coincideRepresentante(r, "45678912", "JOSÉ PEÑA ÑAUPARI"))).toBe(false);
    expect(repsUpao.some((r) => coincideRepresentante(r, "70707070", "MARÍA JOSÉ SÁNCHEZ CÓRDOVA"))).toBe(false);
    expect(repsUpao.some((r) => coincideRepresentante(r, "46027897", "PERALTA"))).toBe(false);
  });

  it("si la API expone el DNI del representante, exige coincidencia exacta del DNI", () => {
    const repConDni: RepresentanteLegal = {
      nombre: "PERALTA CHAVEZ FELICITA YOLANDA",
      cargo: "REPRESENTANTE LEGAL",
      dni: "17935597",
    };
    expect(coincideRepresentante(repConDni, "17935597", "FELICITA YOLANDA PERALTA CHAVEZ")).toBe(true);
    expect(coincideRepresentante(repConDni, "45678912", "FELICITA YOLANDA PERALTA CHAVEZ")).toBe(false);
  });

  it("normaliza Ñ y tildes entre SUNAT y RENIEC", () => {
    expect(mismoNombrePersona("QUIÑONES PEÑA JOSÉ", "JOSE QUINONES PENA")).toBe(true);
  });
});

describe("Decolecta y parseo de representantes legales SUNAT", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.DECOLECTA_API_KEY;
  });

  it("genera slugs limpios para razón social SUNAT", () => {
    expect(slugEmpresa("UNIVERSIDAD PRIVADA ANTENOR ORREGO")).toBe("universidad-privada-antenor-orrego");
    expect(slugEmpresa("REXTIE S.A.C.")).toBe("rextie-sac");
    expect(slugEmpresa("3I SOLUTIONS S.A.C.")).toBe("3i-solutions-sac");
  });

  it("no inventa campos cuando Decolecta devuelve el JSON estándar sin representantes", () => {
    const decolectaReal = {
      razon_social: "UNIVERSIDAD PRIVADA ANTENOR ORREGO",
      numero_documento: "20141878477",
      estado: "ACTIVO",
      condicion: "HABIDO",
      direccion: "AV. AMERICA SUR NRO. 3145",
      tipo: "ASOCIACION",
      actividad_economica: "ENSEÑANZA SUPERIOR",
    };
    expect(extraerRepresentantesDecolecta(decolectaReal)).toEqual([]);
  });

  it("extrae representantes si Decolecta los llegara a exponer", () => {
    const conReps = {
      razon_social: "EMPRESA DEMO S.A.C.",
      representantes_legales: [
        { nombre: "PÉREZ GARCÍA JUAN", cargo: "GERENTE GENERAL", numero_documento: "12345678", fecha_desde: "2020-01-01" },
      ],
    };
    expect(extraerRepresentantesDecolecta(conReps)).toEqual([
      { nombre: "PÉREZ GARCÍA JUAN", cargo: "GERENTE GENERAL", dni: "12345678", desde: "2020-01-01" },
    ]);
  });

  it("parsea correctamente tablas de representantes legales (DatosPerú y RucPerú)", () => {
    expect(parsearRepresentantesDatosPeru(HTML_UPAO)).toEqual([
      { nombre: "PERALTA CHAVEZ FELICITA YOLANDA", cargo: "REPRESENTANTE DE UNIVERSIDADES", desde: "18 DE NOVIEMBRE DE 2015" },
      { nombre: "ALARCON VASQUEZ ENRIQUE", cargo: "APODERADO", desde: "24 DE AGOSTO DE 2022" },
    ]);
    expect(parsearRepresentantesDatosPeru(HTML_EIRL)).toEqual([
      { nombre: "QUIÑONES PEÑA JOSÉ", cargo: "TITULAR-GERENTE", desde: "4 DE MAYO DE 2022" },
    ]);
    expect(parsearRepresentantesRucPeru(HTML_RUCPERU_UPAO)).toEqual([
      { nombre: "PERALTA CHAVEZ FELICITA YOLANDA", cargo: "REPRESENTANTE DE UNIVERSIDADES", desde: "18/11/2015" },
      { nombre: "ALARCON VASQUEZ ENRIQUE", cargo: "APODERADO", desde: "24/08/2022" },
    ]);
  });

  it("consultarSunat para RUC 20 intenta /ruc/full, cae a /ruc si /full falla y complementa representantes SUNAT vía RucPerú si DatosPerú falla", async () => {
    process.env.DECOLECTA_API_KEY = "test-key-mock";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/v1/sunat/ruc/full")) {
        return new Response(JSON.stringify({ message: "forbidden" }), { status: 403 });
      }
      if (url.includes("/v1/sunat/ruc?numero=20141878477")) {
        return new Response(
          JSON.stringify({
            razon_social: "UNIVERSIDAD PRIVADA ANTENOR ORREGO",
            numero_documento: "20141878477",
            estado: "ACTIVO",
            condicion: "HABIDO",
            direccion: "AV. AMERICA SUR 3145",
          }),
          { status: 200 },
        );
      }
      if (url.includes("datosperu.org")) {
        return new Response("Forbidden", { status: 403 });
      }
      if (url.includes("rucperu.com/universidad-privada-antenor-orrego/")) {
        return new Response(HTML_RUCPERU_UPAO, { status: 200 });
      }
      return new Response("", { status: 404 });
    });

    const res = await consultarSunat("20141878477");
    expect(res.estado).toBe("encontrado");
    if (res.estado === "encontrado") {
      expect(res.razonSocial).toBe("UNIVERSIDAD PRIVADA ANTENOR ORREGO");
      expect(res.estadoContribuyente).toBe("ACTIVO");
      expect(res.condicionContribuyente).toBe("HABIDO");
      expect(res.endpoint).toBe("ruc");
      expect(res.camposApi).toContain("razon_social");
      expect(res.fuenteRepresentantes).toBe("sunat_publico");
      expect(res.representantes).toHaveLength(2);
      expect(res.representantes[0].nombre).toBe("PERALTA CHAVEZ FELICITA YOLANDA");
    }
  });

  it("consultarSunat para RUC 20 inexistente devuelve no_encontrado", async () => {
    process.env.DECOLECTA_API_KEY = "test-key-mock";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ message: "ruc no valido" }), { status: 422 }));
    const res = await consultarSunat("20999999991");
    expect(res).toEqual({ estado: "no_encontrado", fuente: "sunat" });
  });
});

describe("RUC 20: búsqueda por RUC, razón social y nombre/DNI del representante", () => {
  it("encuentra el préstamo de la empresa por cualquiera de esos criterios manteniendo a la empresa como titular", async () => {
    const { coincideBusquedaPrestamo } = await import("@/lib/negocio");
    const prestamoEmpresa = {
      codigo: "P-00099",
      cliente: {
        nombre: "UNIVERSIDAD PRIVADA ANTENOR ORREGO",
        dni: null,
        ruc: "20141878477",
        representante: {
          dni: "17935597",
          nombre: "FELÍCITA YOLANDA PERALTA CHÁVEZ",
          cargo: "REPRESENTANTE DE UNIVERSIDADES",
        },
      },
    };
    expect(coincideBusquedaPrestamo(prestamoEmpresa, "20141878477")).toBe(true);
    expect(coincideBusquedaPrestamo(prestamoEmpresa, "Antenor Orrego")).toBe(true);
    expect(coincideBusquedaPrestamo(prestamoEmpresa, "peralta chavez")).toBe(true);
    expect(coincideBusquedaPrestamo(prestamoEmpresa, "17935597")).toBe(true);
    expect(coincideBusquedaPrestamo(prestamoEmpresa, "P-00099")).toBe(true);
    expect(coincideBusquedaPrestamo(prestamoEmpresa, "46027897")).toBe(false);
    expect(coincideBusquedaPrestamo(prestamoEmpresa, "Quispe")).toBe(false);
  });
});

describe("Validación de fechas de nacimiento (1900–2100) vs fechas operativas (2000–2100)", () => {
  it("acepta fechas de nacimiento anteriores al 2000 (ej. representante mayor de 60 años) y mantiene el rango 2000–2100 en leerFecha", async () => {
    const { leerFecha, leerFechaNacimiento } = await import("@/lib/fechas");
    expect(leerFechaNacimiento("01/01/1960")).toBe("1960-01-01");
    expect(leerFechaNacimiento("1955-08-20")).toBe("1955-08-20");
    expect(leerFechaNacimiento("31/12/1899")).toBeNull();
    expect(leerFecha("01/01/1960")).toBeNull();
    expect(leerFecha("31/12/2030")).toBe("2030-12-31");
  });
});
