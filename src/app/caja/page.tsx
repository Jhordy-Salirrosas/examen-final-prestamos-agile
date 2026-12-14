import { db } from "@/lib/db";
import { formatoFecha, formatoFechaLarga } from "@/lib/fechas";
import { soles } from "@/lib/negocio";
import { arqueoCaja } from "@/lib/negocio";
import { DENOMINACIONES, movimientosCaja, obtenerCaja, remesaApertura } from "@/lib/caja";
import { sesionAsesor } from "@/lib/sesion";
import { FormApertura, FormCierre, FormRemesa } from "./FormularioCaja";
import { Denominaciones, EtiquetaHermes, hora, ResumenArqueo, TablaMovimientos } from "../componentes/DetalleCaja";
import BotonImprimir from "../componentes/BotonImprimir";

export default async function CajaPage({ searchParams }: { searchParams: Promise<{ bloqueado?: string; abierta?: string; cerrada?: string; reinicio?: string }> }) {
  const sp = await searchParams;
  const s = await sesionAsesor({ caja: false });
  const sql = db();
  const caja = s.caja;
  const pendiente = s.cajaPendiente;
  const [movs, movsPend] = await Promise.all([
    caja ? movimientosCaja(sql, [caja.id]) : Promise.resolve([]),
    pendiente ? movimientosCaja(sql, [pendiente.id]) : Promise.resolve([]),
  ]);
  const a = arqueoCaja(movs);
  const [{ serie }] = await sql`select serie from agencias where id = ${s.usuario.agencia_id}`;
  const remesa = remesaApertura(s.usuario.agencia_id, serie, s.hoy);
  const cerradaAhora = sp.cerrada ? await obtenerCaja(sql, Number(sp.cerrada)) : null;

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Caja · Agencia {s.usuario.agencia}</h1>
          <p className="subtitulo">{formatoFechaLarga(s.hoy)} · Apertura con remesa Hermes de bóveda, movimientos del día y cierre con arqueo.</p>
        </div>
        <span className={`etiqueta ${s.cajaAbierta ? "e-verde" : "e-rojo"}`} style={{ fontSize: 13 }}>
          {s.cajaAbierta ? `Caja del ${formatoFecha(caja!.fecha)} · abierta desde las ${hora(caja!.abierta_en)}` : caja ? `Caja del ${formatoFecha(caja.fecha)} · cerrada` : "Sin abrir"}
        </span>
      </div>
      {sp.reinicio === "ok" && <div className="alerta ok">Datos de demostración reiniciados en Supabase.</div>}
      {sp.bloqueado && !s.cajaAbierta && (
        <div className="alerta warn" data-testid="aviso-bloqueo">
          <b>Caja cerrada:</b> cartera, consulta, nuevo préstamo y cobranza están bloqueados hasta abrir la caja del día.
        </div>
      )}
      {sp.abierta && s.cajaAbierta && <div className="alerta ok">Caja abierta. Ya puede operar los módulos de la agencia.</div>}
      {cerradaAhora && cerradaAhora.estado === "cerrada" && (
        <div className={`alerta ${cerradaAhora.diferencia === 0 ? "ok" : "warn"}`} data-testid="resultado-cierre">
          Caja del {formatoFecha(cerradaAhora.fecha)} cerrada. Esperado {soles(cerradaAhora.esperado!)} · declarado {soles(cerradaAhora.declarado!)} ·
          diferencia <b>{soles(cerradaAhora.diferencia!)}</b>{cerradaAhora.diferencia === 0 ? " (cuadra)." : "."}
        </div>
      )}

      {pendiente && (
        <div className="panel">
          <h2>Caja del {formatoFecha(pendiente.fecha)} sin cerrar</h2>
          <p className="nota">Debe cerrarse (arqueo) antes de abrir la caja de hoy.</p>
          <EtiquetaHermes codigoRemesa={pendiente.codigo_remesa} responsable={pendiente.usuario} />
          <TablaMovimientos movs={movsPend} />
          <h3>Arqueo de cierre</h3>
          <FormCierre cajaId={pendiente.id} esperado={arqueoCaja(movsPend).esperado} denominaciones={DENOMINACIONES} />
        </div>
      )}

      {!caja && !pendiente && (
        <div className="panel">
          <h2>Apertura de caja</h2>
          <p className="nota">Ingrese el código de la remesa Hermes enviada por bóveda, cuente el efectivo recibido y confirme con su clave.</p>
          <FormApertura sugerido={remesa} responsable={s.usuario.nombre} />
        </div>
      )}

      {caja && (
        <>
          <EtiquetaHermes codigoRemesa={caja.codigo_remesa} responsable={caja.usuario} />
          <ResumenArqueo a={a} caja={caja} />
          <div className="panel separado">
            <h2>Movimientos del día</h2>
            <p className="nota">
              Los cobros y desembolsos se registran solos al operar; los cobros digitales (Yape y transferencia) no cambian el efectivo.
              {s.simulada && " Con fecha simulada, la columna Hora muestra el reloj real del equipo."}
            </p>
            <TablaMovimientos movs={movs} />
          </div>
          {caja.estado === "abierta" ? (
            <div className="grid2 separado no-imprimir">
              <div className="panel">
                <h2>Registrar remesa</h2>
                <FormRemesa />
              </div>
              <div className="panel">
                <h2>Cierre de caja (arqueo)</h2>
                <p className="nota">Cuente billetes y monedas. Al cerrar, los módulos quedan bloqueados hasta la siguiente apertura.</p>
                <FormCierre cajaId={caja.id} esperado={a.esperado} denominaciones={DENOMINACIONES} simulada={s.simulada} digitales={a.cobrosDigitales} />
              </div>
            </div>
          ) : (
            <div className="panel separado" data-testid="acta-arqueo">
              <div className="encabezado" style={{ marginBottom: 8 }}>
                <h2 style={{ margin: 0 }}>Acta de arqueo · caja cerrada</h2>
                <span className="no-imprimir"><BotonImprimir texto="Imprimir acta de arqueo" /></span>
              </div>
              <p className="nota">
                Cerrada a las {caja.cerrada_en ? hora(caja.cerrada_en) : "—"} · esperado {soles(caja.esperado ?? a.esperado)} · declarado{" "}
                {caja.declarado === null ? "—" : soles(caja.declarado)} · diferencia <b>{soles(caja.diferencia ?? 0)}</b>. Los módulos quedan
                bloqueados hasta la apertura del siguiente día.
                {caja.observacion && <> Observación: {caja.observacion}</>}
              </p>
              <Denominaciones caja={caja} />
              <div className="firmas-acta">
                <div>{caja.usuario}<br /><small>Asesor responsable</small></div>
                <div>Bóveda / supervisor<br /><small>Recibe el efectivo</small></div>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
