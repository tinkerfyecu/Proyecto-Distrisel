"use client";

import { useActionState } from "react";
import { verificarCotizacionAction, type VerificacionState } from "@/app/actions/cotizacion-publica";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const initial: VerificacionState = {};

export function VerificarCodigoForm({
  token,
  action = verificarCotizacionAction,
}: {
  token: string;
  action?: (previo: VerificacionState, datos: FormData) => Promise<VerificacionState>;
}) {
  const [state, formAction] = useActionState(action, initial);
  return (
    <form action={formAction} className="space-y-4" data-verificar-codigo>
      <input type="hidden" name="token" value={token} />
      {state.error && (
        <div data-error-accion>
          <Alert tone="danger">{state.error}</Alert>
        </div>
      )}
      <div>
        <label className="label" htmlFor="pin">Código de seis cifras</label>
        <input
          id="pin"
          name="pin"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,8}"
          maxLength={8}
          required
          className="input text-center font-mono text-lg tracking-[0.4em]"
        />
      </div>
      <SubmitButton className="btn btn-primary w-full" pendingLabel="Comprobando…">
        Ver la cotización
      </SubmitButton>
    </form>
  );
}
