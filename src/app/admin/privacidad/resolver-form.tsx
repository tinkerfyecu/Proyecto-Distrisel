"use client";

import { useActionState, useRef } from "react";
import { resolverSolicitudDerechoAction, type PrivacidadState } from "@/app/actions/privacidad";
import { FieldError } from "@/components/forms";

const inicial: PrivacidadState = {};

type Decision = "atender" | "rechazar" | "anonimizar";

/**
 * Cerrar una solicitud con su respuesta. La respuesta la verá la persona.
 *
 * La decisión viaja en un campo oculto que rellena el botón pulsado, no en el
 * name y value del propio botón: React no los incluyó en el envío de esta
 * acción, y el servidor recibía la respuesta sin saber qué se había decidido.
 */
export function ResolverSolicitud({ id, esEliminacion }: { id: number; esEliminacion: boolean }) {
  const [estado, accion] = useActionState(resolverSolicitudDerechoAction, inicial);
  const decision = useRef<HTMLInputElement>(null);
  const decidir = (valor: Decision) => () => {
    if (decision.current) decision.current.value = valor;
  };
  if (estado.ok) return <p className="text-sm font-medium text-emerald-600">Resuelta.</p>;
  return (
    <form action={accion} className="space-y-2" data-resolver={id}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="decision" ref={decision} defaultValue="atender" />
      <textarea
        name="respuesta"
        className="textarea !min-h-[4rem]"
        placeholder="Respuesta para la persona: qué se hizo, o por qué no procede (art. 18)."
        aria-label="Respuesta"
        required
      />
      <FieldError message={estado.fieldErrors?.respuesta} />
      {estado.error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{estado.error}</p>}
      <div className="flex flex-wrap gap-2">
        {esEliminacion && (
          <button type="submit" onClick={decidir("anonimizar")} data-decision="anonimizar" className="btn btn-primary btn-sm">
            Anonimizar la cuenta y atender
          </button>
        )}
        <button
          type="submit"
          onClick={decidir("atender")}
          data-decision="atender"
          className={`btn btn-sm ${esEliminacion ? "btn-outline" : "btn-primary"}`}
        >
          Marcar como atendida
        </button>
        <button
          type="submit"
          onClick={decidir("rechazar")}
          data-decision="rechazar"
          className="btn btn-outline btn-sm text-red-600 dark:text-red-400"
        >
          Rechazar
        </button>
      </div>
    </form>
  );
}
