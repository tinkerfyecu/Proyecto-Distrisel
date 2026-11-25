"use client";

import { useActionState, useEffect, useRef } from "react";
import { replyTicketAction, type TicketState } from "@/app/actions/tickets";
import { SubmitButton } from "@/components/forms";
import { Alert, Avatar } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import type { TicketMessage } from "@/lib/types";

const initial: TicketState = {};

/**
 * Hilo de mensajes de un ticket, compartido por el panel de clientes y el
 * portal interno. `allowInternal` solo se activa para empleados y
 * administradores; las notas internas nunca llegan al cliente.
 */
export function TicketThread({
  ticketId,
  messages,
  currentUserId,
  allowInternal = false,
  readOnly = false,
}: {
  ticketId: number;
  messages: TicketMessage[];
  currentUserId: number;
  allowInternal?: boolean;
  readOnly?: boolean;
}) {
  const [state, action] = useActionState(replyTicketAction, initial);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok]);

  return (
    <div>
      <ol className="space-y-4">
        {messages.map((m) => {
          const mine = m.author_id === currentUserId;
          const internal = m.internal === 1;
          return (
            <li key={m.id} className="flex gap-3">
              <Avatar
                name={m.author_name}
                size="sm"
                tone={
                  internal ? "accent" : m.author_role === "customer" ? "muted" : "brand"
                }
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="text-sm font-semibold">
                    {m.author_name}
                    {mine && (
                      <span className="ml-1 font-normal text-fg-subtle">
                        (usted)
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-fg-subtle">
                    {formatDateTime(m.created_at)}
                  </span>
                  {internal && (
                    <span className="badge border-accent-500/30 bg-accent-500/10 text-accent-700 dark:text-accent-400">
                      Nota interna
                    </span>
                  )}
                </div>
                <div
                  className={`mt-1.5 whitespace-pre-wrap rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed ${
                    internal
                      ? "border-accent-500/30 bg-accent-500/5 text-fg-muted"
                      : "border-border-base bg-surface-muted text-fg-muted"
                  }`}
                >
                  {m.body}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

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
            {allowInternal && (
              <label className="flex cursor-pointer items-center gap-2 text-sm text-fg-muted">
                <input
                  type="checkbox"
                  name="internal"
                  className="h-4 w-4 rounded border-border-strong accent-[var(--color-accent-500)]"
                />
                Nota interna (el cliente no la verá)
              </label>
            )}
            <SubmitButton className="btn btn-primary ml-auto" pendingLabel="Enviando…">
              Enviar respuesta
            </SubmitButton>
          </div>
        </form>
      )}
    </div>
  );
}
