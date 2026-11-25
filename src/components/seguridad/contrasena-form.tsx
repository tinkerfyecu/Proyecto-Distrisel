"use client";

import { useActionState } from "react";
import { changePasswordAction, type AccountState } from "@/app/actions/account";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const initial: AccountState = {};

/**
 * Cambio de contraseña, igual para clientes y para personal. Pide la actual
 * —si no, una pestaña olvidada en un equipo ajeno bastaría para quedarse con
 * la cuenta— y al guardarla cierra las demás sesiones.
 *
 * El correo no se toca aquí ni en ningún otro sitio: es el identificador de
 * acceso y cambiarlo sería cambiar de cuenta.
 */
export function ContrasenaForm() {
  const [state, action] = useActionState(changePasswordAction, initial);
  const err = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-4">
      {state.ok && (
        <Alert tone="success">
          Su contraseña se actualizó. Las demás sesiones quedaron cerradas; esta
          sigue abierta.
        </Alert>
      )}
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <div>
        <label className="label" htmlFor="current">
          Contraseña actual
        </label>
        <input
          id="current"
          name="current"
          type="password"
          required
          autoComplete="current-password"
          className="input"
          aria-invalid={Boolean(err.current)}
        />
        <FieldError message={err.current} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="next">
            Nueva contraseña
          </label>
          <input
            id="next"
            name="next"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            className="input"
            aria-invalid={Boolean(err.next)}
          />
          <FieldError message={err.next} />
        </div>

        <div>
          <label className="label" htmlFor="confirm">
            Repita la nueva contraseña
          </label>
          <input
            id="confirm"
            name="confirm"
            type="password"
            required
            autoComplete="new-password"
            className="input"
            aria-invalid={Boolean(err.confirm)}
          />
          <FieldError message={err.confirm} />
        </div>
      </div>

      <SubmitButton pendingLabel="Actualizando…">
        Cambiar contraseña
      </SubmitButton>
    </form>
  );
}
