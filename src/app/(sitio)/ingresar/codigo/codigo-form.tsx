"use client";

import { useActionState } from "react";
import { segundoFactorAction, type FormState } from "@/app/actions/auth";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const initial: FormState = {};

export function CodigoForm({ next, soloRespaldo = false }: { next?: string; soloRespaldo?: boolean }) {
  const [state, action] = useActionState(segundoFactorAction, initial);

  return (
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}

      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <div>
        <label className="label" htmlFor="codigo">
          {soloRespaldo ? "Código de respaldo" : "Código de verificación"}
        </label>
        <input
          id="codigo"
          name="codigo"
          type="text"
          // `one-time-code` es lo que hace que el teclado del teléfono salga
          // numérico y que el gestor de contraseñas ofrezca el código.
          autoComplete="one-time-code"
          inputMode={soloRespaldo ? "text" : "numeric"}
          required
          autoFocus={!soloRespaldo}
          className="input text-center text-2xl tracking-[0.4em]"
          placeholder={soloRespaldo ? "XXXXX-XXXXX" : "000000"}
          aria-invalid={Boolean(state.fieldErrors?.codigo)}
        />
        <FieldError message={state.fieldErrors?.codigo} />
      </div>

      <SubmitButton className="btn btn-primary w-full" pendingLabel="Verificando…">
        Verificar
      </SubmitButton>
    </form>
  );
}
