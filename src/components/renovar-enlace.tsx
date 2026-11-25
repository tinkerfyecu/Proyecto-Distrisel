"use client";

import { useActionState } from "react";
import { renovarEnlaceAction, type CodigoState } from "@/app/actions/codigos";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

/**
 * Pedir un enlace nuevo desde uno que ya no sirve. Se ofrece siempre, exista el
 * enlace o no, y la respuesta es la misma: así la página no confirma qué
 * enlaces existieron. El nuevo va al correo con el que se pidió la cotización.
 */
export function RenovarEnlace({ token }: { token: string }) {
  const [state, action] = useActionState(renovarEnlaceAction, {} as CodigoState);
  if (state.ok) {
    return (
      <div className="mt-5" data-renovar-respuesta>
        <Alert tone="info">{state.mensaje}</Alert>
      </div>
    );
  }
  return (
    <form action={action} className="mt-5" data-renovar-enlace>
      <input type="hidden" name="token" value={token} />
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      <SubmitButton className="btn btn-outline btn-sm" pendingLabel="Enviando…">
        Enviarme un enlace nuevo
      </SubmitButton>
    </form>
  );
}
