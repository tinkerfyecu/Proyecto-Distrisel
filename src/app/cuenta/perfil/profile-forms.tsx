"use client";

import { useActionState } from "react";
import {
  updateProfileAction,
  type AccountState,
} from "@/app/actions/account";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import type { PublicUser } from "@/lib/types";

const initial: AccountState = {};

export function ProfileForm({ user }: { user: PublicUser }) {
  const [state, action] = useActionState(updateProfileAction, initial);
  const err = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-4">
      {state.ok && <Alert tone="success">Sus datos se actualizaron.</Alert>}
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="name">
            Nombre completo
          </label>
          <input
            id="name"
            name="name"
            required
            className="input"
            defaultValue={user.name}
            aria-invalid={Boolean(err.name)}
          />
          <FieldError message={err.name} />
        </div>

        <div>
          <label className="label" htmlFor="company">
            Empresa
          </label>
          <input
            id="company"
            name="company"
            className="input"
            defaultValue={user.company ?? ""}
          />
        </div>

        <div>
          <label className="label" htmlFor="jobTitle">
            Cargo
          </label>
          <input
            id="jobTitle"
            name="jobTitle"
            className="input"
            defaultValue={user.job_title ?? ""}
            placeholder="Jefa de Operaciones"
          />
        </div>

        <div>
          <label className="label" htmlFor="phone">
            Teléfono
          </label>
          <input
            id="phone"
            name="phone"
            className="input"
            defaultValue={user.phone ?? ""}
          />
        </div>

        <div>
          <label className="label" htmlFor="ruc-readonly">
            RUC
          </label>
          <input
            id="ruc-readonly"
            className="input opacity-60"
            defaultValue={user.ruc ?? "—"}
            readOnly
            disabled
          />
          <p className="mt-1 text-xs text-fg-subtle">
            Para modificar el RUC abra un ticket de soporte.
          </p>
        </div>
      </div>

      <SubmitButton pendingLabel="Guardando…">Guardar cambios</SubmitButton>
    </form>
  );
}
