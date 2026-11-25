"use client";

import { useState, useTransition } from "react";
import { startAuthentication } from "@simplewebauthn/browser";
import { ingresarConLlaveAction, opcionesIngresoLlaveAction } from "@/app/actions/auth";
import { Alert } from "@/components/ui";

/** El segundo paso con la llave de acceso: un botón, y el diálogo del sistema. */
export function LlaveIngreso({ next, principal }: { next?: string; principal: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const [pendiente, empezar] = useTransition();

  const usar = () =>
    empezar(async () => {
      setError(null);
      const r = await opcionesIngresoLlaveAction();
      if ("error" in r) return setError(r.error);
      let respuesta;
      try {
        respuesta = await startAuthentication({ optionsJSON: r.opciones });
      } catch (e) {
        return setError(
          (e as Error).name === "NotAllowedError"
            ? "Se canceló antes de terminar, o esta llave no está en este dispositivo."
            : `El navegador no pudo usar la llave: ${(e as Error).message}`,
        );
      }
      // Si todo va bien, la acción redirige y esta pantalla ya no vuelve.
      const resultado = await ingresarConLlaveAction(respuesta, next);
      if (resultado?.error) setError(resultado.error);
    });

  return (
    <div className="space-y-3" data-llave-ingreso>
      {error && <Alert tone="danger">{error}</Alert>}
      <button
        type="button"
        className={`btn w-full ${principal ? "btn-primary" : "btn-outline"}`}
        disabled={pendiente}
        onClick={usar}
      >
        {pendiente ? "Esperando a su dispositivo…" : "Usar mi llave de acceso"}
      </button>
    </div>
  );
}
