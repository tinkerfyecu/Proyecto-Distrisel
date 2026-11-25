"use client";

import { useActionState } from "react";
import { confirmarIdentidadAction, type EstadoSeguridad } from "@/app/actions/seguridad";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

export function ConfirmarForm({ next }: { next?: string }) {
  const [state, action] = useActionState<EstadoSeguridad, FormData>(confirmarIdentidadAction, {});
  return (
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      <div>
        <label className="label" htmlFor="password">
          Contraseña
        </label>
        <input
          id="password"
          name="password"
          type="password"
          required
          autoFocus
          autoComplete="current-password"
          className="input"
        />
      </div>
      <SubmitButton className="btn btn-primary w-full" pendingLabel="Comprobando…">
        Confirmar
      </SubmitButton>
    </form>
  );
}
