"use client";

import { useEffect } from "react";

const MIA = process.env.NEXT_PUBLIC_VERSION_APP ?? "local";

/**
 * Si se publicó una versión nueva mientras la pestaña estaba abierta, la recarga completa
 * (Vercel mantiene una pestaña abierta en el despliegue con el que empezó).
 * No recarga si hay un formulario con datos escritos: espera a que el usuario salga de él.
 */
export default function RecargaVersion() {
  useEffect(() => {
    if (MIA === "local") return;
    let cancelado = false;
    const revisar = async () => {
      try {
        const r = await fetch(`/api/version?t=${Date.now()}`, { cache: "no-store" });
        const { version } = await r.json();
        if (cancelado || !version || version === "local" || version === MIA) return;
        const escribiendo = [...document.querySelectorAll<HTMLInputElement>("main input:not([type=hidden]):not([readonly]):not([disabled])")]
          .some((i) => (i.type === "checkbox" || i.type === "radio" ? false : i.value.trim() !== "" && i.value !== i.defaultValue));
        if (!escribiendo) window.location.reload();
      } catch {
        /* sin conexión: se vuelve a intentar luego */
      }
    };
    revisar();
    const t = setInterval(revisar, 60_000);
    const alVolver = () => document.visibilityState === "visible" && revisar();
    document.addEventListener("visibilitychange", alVolver);
    return () => { cancelado = true; clearInterval(t); document.removeEventListener("visibilitychange", alVolver); };
  }, []);
  return null;
}
