"use client";

import { useActionState, useState } from "react";
import {
  createStaffAction,
  reiniciarSegundoFactorAction,
  restablecerContrasenaAction,
  updateUserAction,
  type AdminState,
} from "@/app/actions/admin";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import { ROLE_LABEL, type PublicUser, type Role, type UserStatus } from "@/lib/types";

const initial: AdminState & { provisional?: string } = {};

const STATUSES: { value: UserStatus; label: string }[] = [
  { value: "active", label: "Activa" },
  { value: "pending", label: "En revisión" },
  { value: "suspended", label: "Suspendida" },
];

const ROLES: Role[] = ["customer", "employee", "admin"];

/** Controles por fila: cambiar estado y rol de una cuenta. */
export function UserRowControls({
  user,
  isSelf,
}: {
  user: PublicUser;
  isSelf: boolean;
}) {
  const [state, action] = useActionState(updateUserAction, initial);

  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={user.id} />

      <select
        name="status"
        defaultValue={user.status}
        className="select !w-auto !pr-8"
        aria-label={`Estado de ${user.name}`}
        disabled={isSelf}
      >
        {STATUSES.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>

      <select
        name="role"
        defaultValue={user.role}
        className="select !w-auto !pr-8"
        aria-label={`Rol de ${user.name}`}
        disabled={isSelf}
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {ROLE_LABEL[r]}
          </option>
        ))}
      </select>

      {isSelf ? (
        <span className="text-xs text-fg-subtle">Su cuenta</span>
      ) : (
        <SubmitButton className="btn btn-outline btn-sm" pendingLabel="…">
          Guardar
        </SubmitButton>
      )}

      {state.error && (
        <p className="w-full text-xs font-medium text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
      {state.ok && (
        <p className="w-full text-xs font-medium text-emerald-600 dark:text-emerald-400">
          Guardado
        </p>
      )}
    </form>
  );
}

/** Alta de una cuenta interna (empleado o administrador). */
export function StaffForm() {
  const [state, action] = useActionState(createStaffAction, initial);
  const [open, setOpen] = useState(false);
  const err = state.fieldErrors ?? {};

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-primary"
      >
        Crear cuenta interna
      </button>
    );
  }

  return (
    <div className="card w-full p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">Nueva cuenta interna</h2>
          <p className="mt-1 text-sm text-fg-muted">
            La persona podrá cambiar la contraseña temporal desde su perfil.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="btn btn-ghost btn-sm"
        >
          Cerrar
        </button>
      </div>

      {state.ok && state.provisional && (
        <Alert tone="success">
          <span className="block">
            Cuenta creada. Entréguele esta contraseña provisional; no se volverá
            a mostrar:
          </span>
          <code className="mt-2 inline-block rounded border border-border-base bg-bg-elevated px-2 py-1 font-mono text-sm">
            {state.provisional}
          </code>
          <span className="mt-2 block text-xs">
            Al entrar tendrá que elegir una propia: así nadie más la conoce.
          </span>
        </Alert>
      )}
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <form action={action} className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="staff-name">
            Nombre completo
          </label>
          <input
            id="staff-name"
            name="name"
            required
            className="input"
            aria-invalid={Boolean(err.name)}
          />
          <FieldError message={err.name} />
        </div>

        <div>
          <label className="label" htmlFor="staff-email">
            Correo institucional
          </label>
          <input
            id="staff-email"
            name="email"
            type="email"
            required
            className="input"
            placeholder="nombre@distrisel.com.ec"
            aria-invalid={Boolean(err.email)}
          />
          <FieldError message={err.email} />
        </div>

        <div>
          <label className="label" htmlFor="staff-job">
            Cargo
          </label>
          <input
            id="staff-job"
            name="jobTitle"
            className="input"
            placeholder="Analista de Servicio al Cliente"
          />
        </div>

        <div>
          <label className="label" htmlFor="staff-phone">
            Teléfono
          </label>
          <input id="staff-phone" name="phone" className="input" />
        </div>

        <div>
          <label className="label" htmlFor="staff-role">
            Rol
          </label>
          <select
            id="staff-role"
            name="role"
            className="select"
            defaultValue="employee"
          >
            <option value="employee">Empleado</option>
            <option value="admin">Administrador</option>
          </select>
        </div>


        <div className="sm:col-span-2">
          <SubmitButton pendingLabel="Creando…">Crear cuenta</SubmitButton>
        </div>
      </form>
    </div>
  );
}

/**
 * Borra el segundo factor de otra cuenta. Pide confirmación porque deja la
 * cuenta con contraseña a secas hasta que la persona vuelva a enrolarse, y
 * queda anotado en la bitácora con quién lo hizo.
 */
export function ReiniciarSegundoFactor({
  userId,
  nombre,
}: {
  userId: number;
  nombre: string;
}) {
  const [state, action] = useActionState(reiniciarSegundoFactorAction, initial);
  const [confirmando, setConfirmando] = useState(false);

  if (state.ok) {
    return (
      <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
        Reiniciada
      </span>
    );
  }

  if (!confirmando) {
    return (
      <button
        type="button"
        className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
        onClick={() => setConfirmando(true)}
      >
        Reiniciar verificación
      </button>
    );
  }

  return (
    <form action={action} className="flex flex-col items-start gap-1">
      <input type="hidden" name="userId" value={userId} />
      <p className="text-xs text-fg-muted">
        ¿Borrar la verificación de {nombre}?
      </p>
      <div className="flex gap-2">
        <SubmitButton
          className="btn btn-outline btn-sm !py-1 text-xs"
          pendingLabel="…"
        >
          Sí, reiniciar
        </SubmitButton>
        <button
          type="button"
          className="text-xs text-fg-subtle hover:underline"
          onClick={() => setConfirmando(false)}
        >
          Cancelar
        </button>
      </div>
      {state.error && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
    </form>
  );
}

/**
 * Restablece la contraseña de otra cuenta y enseña la provisional una sola vez,
 * para que administración la entregue a su dueño. Pide confirmación porque
 * cierra las sesiones de esa persona y la obliga a elegir otra al entrar.
 */
export function RestablecerContrasena({
  userId,
  nombre,
}: {
  userId: number;
  nombre: string;
}) {
  const [state, action] = useActionState(restablecerContrasenaAction, initial);
  const [confirmando, setConfirmando] = useState(false);

  if (state.provisional) {
    return (
      <div className="flex flex-col items-start gap-1">
        <span className="text-xs text-fg-muted">
          Entréguele esta contraseña. No se volverá a mostrar:
        </span>
        <code className="rounded border border-border-base bg-bg-elevated px-2 py-1 font-mono text-xs">
          {state.provisional}
        </code>
        <span className="text-xs text-fg-subtle">
          Tendrá que elegir una propia al entrar.
        </span>
      </div>
    );
  }

  if (!confirmando) {
    return (
      <button
        type="button"
        className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
        onClick={() => setConfirmando(true)}
      >
        Restablecer contraseña
      </button>
    );
  }

  return (
    <form action={action} className="flex flex-col items-start gap-1">
      <input type="hidden" name="userId" value={userId} />
      <p className="text-xs text-fg-muted">
        ¿Restablecer la contraseña de {nombre}? Se cerrarán sus sesiones.
      </p>
      <div className="flex gap-2">
        <SubmitButton className="btn btn-outline btn-sm !py-1 text-xs" pendingLabel="…">
          Sí, restablecer
        </SubmitButton>
        <button
          type="button"
          className="text-xs text-fg-subtle hover:underline"
          onClick={() => setConfirmando(false)}
        >
          Cancelar
        </button>
      </div>
      {state.error && (
        <p className="text-xs font-medium text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
    </form>
  );
}
