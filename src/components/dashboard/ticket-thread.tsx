"use client";

import { useActionState, useEffect, useRef } from "react";
import { replyTicketAction, type TicketState } from "@/app/actions/tickets";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import { HiloTicket } from "@/components/mesa/hilo";
import type { TicketMessage } from "@/lib/types";

const initial: TicketState = {};

/**
 * Un ticket visto por el cliente: el hilo y su respuesta. El personal responde
 * con el redactor del portal (src/components/mesa/redactor.tsx), que tiene las
 * notas internas y WhatsApp; aquí no hay nada de eso.
 */
export function TicketThread({
  ticketId,
  messages,
  currentUserId,
  readOnly = false,
}: {
  ticketId: number;
  messages: TicketMessage[];
  currentUserId: number;
  readOnly?: boolean;
}) {
  const [state, action] = useActionState(replyTicketAction, initial);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok]);

  return (
    <div>
      <HiloTicket mensajes={messages} usuarioId={currentUserId} />

      {readOnly ? (
        <p className="mt-6 rounded-xl border border-border-base bg-surface-muted px-4 py-3 text-sm text-fg-muted">
          Este ticket está cerrado. Si necesita retomar el caso, abra uno nuevo
          citando el código de este.
        </p>
      ) : (
        <form ref={formRef} action={action} className="mt-6 space-y-3">
          <input type="hidden" name="ticketId" value={ticketId} />

          {state.error && <Alert tone="danger">{state.error}</Alert>}

          <div>
            <label className="label" htmlFor="body">
              Responder
            </label>
            <textarea
              id="body"
              name="body"
              required
              maxLength={4000}
              className="textarea"
              placeholder="Escriba su respuesta…"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <SubmitButton className="btn btn-primary ml-auto" pendingLabel="Enviando…">
              Enviar respuesta
            </SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
