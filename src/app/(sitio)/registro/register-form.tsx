"use client";

import Link from "next/link";
import { useActionState } from "react";
import { registerAction, type FormState } from "@/app/actions/auth";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import { SECTORS } from "@/lib/types";

const initial: FormState = {};

export function RegisterForm() {
  const [state, action] = useActionState(registerAction, initial);
  const err = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-4">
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
            autoComplete="name"
            placeholder="María Salazar"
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
            required
            className="input"
            autoComplete="organization"
            placeholder="Naviera Guayas S.A."
            aria-invalid={Boolean(err.company)}
          />
          <FieldError message={err.company} />
        </div>

        <div>
          <label className="label" htmlFor="ruc">
            RUC
          </label>
          <input
            id="ruc"
            name="ruc"
            required
            inputMode="numeric"
            className="input"
            placeholder="0991234567001"
            aria-invalid={Boolean(err.ruc)}
          />
          <FieldError message={err.ruc} />
        </div>

        <div>
          <label className="label" htmlFor="email">
            Correo electrónico
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            className="input"
            autoComplete="email"
            placeholder="nombre@empresa.com"
            aria-invalid={Boolean(err.email)}
          />
          <FieldError message={err.email} />
        </div>

        <div>
          <label className="label" htmlFor="phone">
            Teléfono
          </label>
          <input
            id="phone"
            name="phone"
            required
            className="input"
            autoComplete="tel"
            placeholder="+593 99 123 4567"
            aria-invalid={Boolean(err.phone)}
          />
          <FieldError message={err.phone} />
        </div>

        <div className="sm:col-span-2">
          <label className="label" htmlFor="sector">
            Sector de su operación
          </label>
          <select id="sector" name="sector" className="select" defaultValue="">
            <option value="" disabled>
              Seleccione un sector
            </option>
            {SECTORS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="password">
            Contraseña
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            className="input"
            autoComplete="new-password"
            placeholder="Mínimo 8 caracteres"
            aria-invalid={Boolean(err.password)}
          />
          <FieldError message={err.password} />
        </div>

        <div>
          <label className="label" htmlFor="confirm">
            Repita la contraseña
          </label>
          <input
            id="confirm"
            name="confirm"
            type="password"
            required
            className="input"
            autoComplete="new-password"
            aria-invalid={Boolean(err.confirm)}
          />
          <FieldError message={err.confirm} />
        </div>
      </div>

      {/* Dos casillas, porque son dos finalidades (LOPDP, art. 8): la cuenta,
          sin la que no hay servicio, y las comunicaciones, que son opcionales.
          Ninguna viene marcada: el consentimiento tiene que ser un acto. */}
      <div className="space-y-3 rounded-xl border border-border-base p-4 text-sm">
        <label className="flex items-start gap-2.5">
          <input type="checkbox" name="aceptaPolitica" value="1" className="mt-1" required />
          <span>
            He leído la{" "}
            <Link href="/politica-de-datos" target="_blank" className="font-semibold text-brand-600 underline dark:text-brand-400">
              política de protección de datos
            </Link>{" "}
            y autorizo a Distrisel S.A. a tratar mis datos para gestionar mi cuenta de cliente,
            mis solicitudes de combustible y mi soporte.
          </span>
        </label>
        <FieldError message={err.aceptaPolitica} />
        <label className="flex items-start gap-2.5">
          <input type="checkbox" name="comunicaciones" value="1" className="mt-1" />
          <span className="text-fg-muted">
            Quiero recibir comunicaciones comerciales y avisos de precios (opcional; puede
            retirarlo cuando quiera en Preferencias).
          </span>
        </label>
      </div>

      {/* Campo trampa: una persona no lo ve; un programa que rellena todo, sí. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="website">No complete este campo</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <SubmitButton className="btn btn-primary w-full" pendingLabel="Creando cuenta…">
        Crear cuenta
      </SubmitButton>

      <p className="text-xs leading-relaxed text-fg-subtle">
        Su cuenta quedará en revisión hasta que el equipo de Distrisel verifique la
        documentación habilitante de su empresa.
      </p>
    </form>
  );
}
