import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getTicket, listTicketMessages } from "@/lib/data";
import { TicketThread } from "@/components/dashboard/ticket-thread";
import {
  formatDateTime,
  priorityClasses,
  ticketStatusClasses,
} from "@/lib/format";
import { TICKET_PRIORITY_LABEL, TICKET_STATUS_LABEL } from "@/lib/types";
import { Badge, Card } from "@/components/ui";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const ticket = getTicket(Number(id));
  return { title: ticket ? `${ticket.code} — ${ticket.subject}` : "Ticket" };
}

export default async function TicketDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [user, { id }] = await Promise.all([requireRole("customer"), params]);

  const ticketId = Number(id);
  if (!Number.isInteger(ticketId)) notFound();

  const ticket = getTicket(ticketId);
  // Un cliente solo accede a sus propios tickets.
  if (!ticket || ticket.user_id !== user.id) notFound();

  const messages = listTicketMessages(ticketId, false);
  const closed = ticket.status === "cerrado";

  return (
    <div className="mx-auto max-w-4xl">
      <Link
        href="/cuenta/tickets"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted transition hover:text-fg"
      >
        <svg
          className="h-4 w-4"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M19 12H5M11 18l-6-6 6-6" />
        </svg>
        Volver a soporte
      </Link>

      <header className="mb-7 mt-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold sm:text-3xl">{ticket.subject}</h1>
            <p className="mt-1.5 text-sm text-fg-subtle">
              <span className="font-mono font-semibold">{ticket.code}</span> ·{" "}
              {ticket.category} · abierto el {formatDateTime(ticket.created_at)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge className={priorityClasses(ticket.priority)}>
              {TICKET_PRIORITY_LABEL[ticket.priority]}
            </Badge>
            <Badge className={ticketStatusClasses(ticket.status)}>
              {TICKET_STATUS_LABEL[ticket.status]}
            </Badge>
          </div>
        </div>

        {ticket.assignee_name && (
          <p className="mt-3 text-sm text-fg-muted">
            Atendido por{" "}
            <span className="font-semibold text-fg">{ticket.assignee_name}</span>
          </p>
        )}
      </header>

      <Card className="p-6 sm:p-7">
        <TicketThread
          ticketId={ticket.id}
          messages={messages}
          currentUserId={user.id}
          readOnly={closed}
        />
      </Card>
    </div>
  );
}
