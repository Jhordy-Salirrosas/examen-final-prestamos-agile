import { useEffect, useRef, type FormEvent } from "react";

/**
 * Evita el doble envío (doble clic o Enter repetido) mientras la acción del servidor está en curso:
 * el segundo envío se descarta en lugar de quedar en cola.
 */
export function useEnvioUnico(enviando: boolean) {
  const enCurso = useRef(false);
  useEffect(() => {
    if (!enviando) enCurso.current = false;
  }, [enviando]);
  return (e: FormEvent<HTMLFormElement>) => {
    if (enCurso.current) {
      e.preventDefault();
      return false;
    }
    enCurso.current = true;
    return true;
  };
}
