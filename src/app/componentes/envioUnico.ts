import { startTransition, useEffect, useRef, type FormEvent } from "react";

/**
 * Envía el formulario a la acción una sola vez (descarta doble clic o Enter repetido mientras está en curso)
 * y sin el reinicio automático de React 19: si el servidor responde con un error, lo escrito se conserva
 * (N.° de operación, medio de pago, datos del cliente) y basta con corregir y reintentar.
 */
export function useEnvioUnico(enviando: boolean, resultado: unknown, accion: (datos: FormData) => void) {
  const enCurso = useRef(false);
  // Se libera al terminar el envío o al llegar cualquier resultado (p. ej. un error de red inmediato).
  useEffect(() => {
    if (!enviando) enCurso.current = false;
  }, [enviando, resultado]);
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enCurso.current) return false;
    enCurso.current = true;
    const datos = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    startTransition(() => accion(datos));
    return true;
  };
}

const SIN_CONEXION =
  "No se pudo conectar con el servidor (sin internet o respuesta lenta). No se registró nada: revise la conexión y vuelva a intentar.";

/**
 * Envuelve una acción del servidor: sin conexión o si la red falla, devuelve un error claro (y el
 * formulario vuelve a estar disponible) en lugar de dejar la pantalla trabada o en error.
 */
export function conRed<E extends { errores: string[] }>(accion: (previo: E, datos: FormData) => Promise<E>) {
  return async (previo: E, datos: FormData): Promise<E> => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return { ...previo, errores: [SIN_CONEXION] };
    try {
      return await accion(previo, datos);
    } catch (e) {
      // Las redirecciones de Next (pago registrado → comprobante) se dejan pasar.
      const digest = (e as { digest?: unknown })?.digest;
      if (typeof digest === "string" && digest.startsWith("NEXT_")) throw e;
      return { ...previo, errores: [SIN_CONEXION] };
    }
  };
}
