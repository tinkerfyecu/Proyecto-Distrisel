"use client";

import { useActionState, type ReactNode } from "react";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

export interface EstadoAccion {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  enlace?: { url: string; pin: string | null };
  /** Con códigos automáticos: a dónde van el enlace y los códigos. */
  automatico?: string;
}

/**
 * Un formulario de una sola acción: los campos ocultos que la identifican, los
 * campos que se le pasen, el botón, y lo que respondió el servidor.
 *
 * La decisión de un formulario con dos salidas (aprobar o rechazar) va en un
 * campo oculto y no en el botón pulsado: con `useActionState` React no siempre
 * envía el name y value del botón (ver CLAUDE.md).
 */
export function FormAccion({
  action,
  ocultos,
  boton,
  pendiente = "Guardando…",
  exito,
  children,
  className = "space-y-3",
  claseBoton = "btn btn-primary btn-sm",
  datos,
}: {
  action: (previo: EstadoAccion, datos: FormData) => Promise<EstadoAccion>;
  ocultos: Record<string, string | number>;
  boton: string;
  pendiente?: string;
  exito?: string;
  children?: ReactNode;
  className?: string;
  claseBoton?: string;
  /** Un atributo data-* para encontrar el formulario en los recorridos. */
  datos?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const errores = state.fieldErrors ? Object.values(state.fieldErrors) : [];
  return (
    <form action={formAction} className={className} {...(datos ? { [`data-${datos}`]: "" } : {})}>
      {Object.entries(ocultos).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {state.ok && exito && <Alert tone="success">{exito}</Alert>}
      {state.error && (
        <div data-error-accion>
          <Alert tone="danger">{state.error}</Alert>
        </div>
      )}
      {errores.length > 0 && (
        <div data-error-accion>
          <Alert tone="danger">{errores.join(" ")}</Alert>
        </div>
      )}
      {state.enlace && <EnlaceUnaVez enlace={state.enlace} automatico={state.automatico} />}
      {state.automatico && !state.enlace && (
        <div data-enlace-automatico>
          <Alert tone="success" title="Enlace enviado">
            El enlace salió por correo y el código le llegará al {state.automatico} cuando lo pida. No
            hace falta llamar.
          </Alert>
        </div>
      )}
      {children}
      <SubmitButton className={claseBoton} pendingLabel={pendiente}>
        {boton}
      </SubmitButton>
    </form>
  );
}

/** El enlace y su código, la única vez que se enseñan. */
export function EnlaceUnaVez({
  enlace,
  automatico,
}: {
  enlace: { url: string; pin: string | null };
  automatico?: string;
}) {
  return (
    <div data-enlace-nuevo>
      <Alert tone="success" title="Enlace creado. Cópielo ahora: no se volverá a enseñar.">
        <p className="mt-1 break-all font-mono text-xs" data-enlace-url>
          {enlace.url}
        </p>
        {automatico ? (
          <p className="mt-2 text-sm" data-enlace-codigos-automaticos>{automatico}</p>
        ) : enlace.pin ? (
          <p className="mt-2">
            Código:{" "}
            <span className="font-mono text-base font-bold tracking-widest" data-enlace-pin>
              {enlace.pin}
            </span>
            <br />
            <span className="text-xs">
              Déselo a la persona por otro canal —por teléfono, no en el mismo correo que el enlace—.
              Si se pierde, cree un enlace nuevo: el anterior deja de valer.
            </span>
          </p>
        ) : (
          <p className="mt-2 text-xs">Sin código: cualquiera con el enlace ve el estado del despacho.</p>
        )}
      </Alert>
    </div>
  );
}
