"use client";

import Link from "next/link";
import { useActionState } from "react";
import { createTicketAction, type TicketState } from "@/app/actions/tickets";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import { TICKET_CATEGORIES, TICKET_PRIORITY_LABEL } from "@/lib/types";

const initial: TicketState = {};

export function TicketForm() {
  const [state, action] = useActionState(createTicketAction, initial);
  const err = state.fieldErrors ?? {};

  if (state.ok) {
    return (
      <Alert tone="success" title={`Ticket ${state.code} creado`}>
        <p>
          Un ejecutivo de Distrisel revisará su caso y le responderá desde el
          portal. Recibirá aviso en el correo registrado en sus preferencias.
        </p>
        <div className="mt-4">
          <Link href="/cuenta/tickets" className="btn btn-primary btn-sm">
            Ver mis tickets
          </Link>
        </div>
      </Alert>
    );
  }

  return (
    <form action={action} className="space-y-5">
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <div>
        <label className="label" htmlFor="subject">
          Asunto
        </label>
        <input
          id="subject"
          name="subject"
          required
          maxLength={160}
          className="input"
          placeholder="Resuma su caso en una línea"
          aria-invalid={Boolean(err.subject)}
        />
        <FieldError message={err.subject} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="category">
            Categoría
          </label>
          <select
            id="category"
            name="category"
            className="select"
            defaultValue="General"
          >
            {TICKET_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor="priority">
            Prioridad
          </label>
          <select
            id="priority"
            name="priority"
            className="select"
            defaultValue="media"
          >
            {(["baja", "media", "alta", "urgente"] as const).map((p) => (
              <option key={p} value={p}>
                {TICKET_PRIORITY_LABEL[p]}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-fg-subtle">
            Use «Urgente» solo si su operación está detenida.
          </p>
        </div>
      </div>

      <div>
        <label className="label" htmlFor="body">
          Descripción
        </label>
        <textarea
          id="body"
          name="body"
          required
          maxLength={4000}
          className="textarea !min-h-[10rem]"
          placeholder="Cuéntenos qué necesita, con los datos que nos ayuden a resolverlo: códigos de despacho, fechas, nombre de la nave o de la planta."
          aria-invalid={Boolean(err.body)}
        />
        <FieldError message={err.body} />
      </div>

      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingLabel="Creando ticket…">Crear ticket</SubmitButton>
        <Link href="/cuenta/tickets" className="btn btn-outline">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
