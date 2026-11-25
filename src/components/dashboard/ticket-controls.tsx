"use client";

import { useActionState } from "react";
import { updateTicketAction, type TicketState } from "@/app/actions/tickets";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import {
  TICKET_PRIORITY_LABEL,
  TICKET_STATUS_LABEL,
  type PublicUser,
  type TicketPriority,
  type TicketStatus,
} from "@/lib/types";

const initial: TicketState = {};

const STATUSES: TicketStatus[] = [
  "abierto",
  "en_progreso",
  "esperando_cliente",
  "resuelto",
  "cerrado",
];

const PRIORITIES: TicketPriority[] = ["baja", "media", "alta", "urgente"];

/** Panel de gestión del ticket: estado, prioridad y responsable. */
export function TicketControls({
  ticketId,
  status,
  priority,
  assignedTo,
  staff,
}: {
  ticketId: number;
  status: TicketStatus;
  priority: TicketPriority;
  assignedTo: number | null;
  staff: PublicUser[];
}) {
  const [state, action] = useActionState(updateTicketAction, initial);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="ticketId" value={ticketId} />

      {state.ok && <Alert tone="success">Ticket actualizado.</Alert>}
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <div>
        <label className="label" htmlFor="status">
          Estado
        </label>
        <select
          id="status"
          name="status"
          className="select"
          defaultValue={status}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {TICKET_STATUS_LABEL[s]}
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
          defaultValue={priority}
        >
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {TICKET_PRIORITY_LABEL[p]}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="label" htmlFor="assignedTo">
          Responsable
        </label>
        <select
          id="assignedTo"
          name="assignedTo"
          className="select"
          defaultValue={assignedTo ?? 0}
        >
          <option value={0}>Sin asignar</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
              {s.job_title ? ` — ${s.job_title}` : ""}
            </option>
          ))}
        </select>
      </div>

      <SubmitButton className="btn btn-primary w-full" pendingLabel="Guardando…">
        Guardar cambios
      </SubmitButton>
    </form>
  );
}
