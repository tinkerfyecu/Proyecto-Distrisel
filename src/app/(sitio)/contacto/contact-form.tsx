"use client";

import Link from "next/link";
import { useActionState } from "react";
import { contactAction, type ContactState } from "@/app/actions/contact";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const initial: ContactState = {};

export function ContactForm() {
  const [state, action] = useActionState(contactAction, initial);
  const err = state.fieldErrors ?? {};

  if (state.ok) {
    return (
      <Alert tone="success" title="Mensaje enviado">
        Gracias por escribirnos. Un ejecutivo de Distrisel le contactará al
        correo indicado. Si su consulta es urgente, llámenos al (04) 244 0380.
      </Alert>
    );
  }

  return (
    <form action={action} className="space-y-4">
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">
            Nombre
          </label>
          <input
            id="name"
            name="name"
            required
            className="input"
            autoComplete="name"
            placeholder="Su nombre"
            aria-invalid={Boolean(err.name)}
          />
          <FieldError message={err.name} />
        </div>

        <div>
          <label className="label" htmlFor="company">
            Empresa <span className="font-normal text-fg-subtle">(opcional)</span>
          </label>
          <input
            id="company"
            name="company"
            className="input"
            autoComplete="organization"
            placeholder="Nombre de su empresa"
          />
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
            Teléfono <span className="font-normal text-fg-subtle">(opcional)</span>
          </label>
          <input
            id="phone"
            name="phone"
            className="input"
            autoComplete="tel"
            placeholder="+593 99 123 4567"
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="message">
          Mensaje
        </label>
        <textarea
          id="message"
          name="message"
          required
          maxLength={1000}
          className="textarea"
          placeholder="Indíquenos el producto que necesita, el volumen mensual estimado y el lugar de consumo."
          aria-invalid={Boolean(err.message)}
        />
        <FieldError message={err.message} />
        <p className="mt-1 text-xs text-fg-subtle">Máximo 1000 caracteres.</p>
      </div>

      {/* Campo trampa contra envíos automatizados: oculto para las personas. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="website">No complete este campo</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" name="aceptaPolitica" value="1" className="mt-1" required />
        <span className="text-fg-muted">
          Autorizo a Distrisel S.A. a usar estos datos para responder a mi mensaje, según su{" "}
          <Link href="/politica-de-datos" target="_blank" className="font-semibold text-brand-600 underline dark:text-brand-400">
            política de protección de datos
          </Link>
          .
        </span>
      </label>
      <FieldError message={err.aceptaPolitica} />

      <SubmitButton className="btn btn-primary w-full sm:w-auto">
        Enviar mensaje
      </SubmitButton>
    </form>
  );
}
