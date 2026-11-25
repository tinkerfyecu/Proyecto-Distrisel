import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import {
  getTicket,
  listStaff,
  listTicketMessages,
  listOrders,
} from "@/lib/data";
import { TicketThread } from "@/components/dashboard/ticket-thread";
import { TicketControls } from "@/components/dashboard/ticket-controls";
import { claimTicketAction } from "@/app/actions/tickets";
import {
  formatDateTime,
  formatQuantity,
  orderStatusClasses,
  priorityClasses,
  ticketStatusClasses,
} from "@/lib/format";
import {
  ORDER_STATUS_LABEL,
  TICKET_PRIORITY_LABEL,
  TICKET_STATUS_LABEL,
} from "@/lib/types";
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

export default async function PortalTicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [user, { id }] = await Promise.all([requireStaff(), params]);

  const ticketId = Number(id);
  if (!Number.isInteger(ticketId)) notFound();

  const ticket = getTicket(ticketId);
  if (!ticket) notFound();

  // El personal interno sí ve las notas internas del hilo.
  const messages = listTicketMessages(ticketId, true);
  const staff = listStaff();
  const customerOrders = ticket.user_id
    ? listOrders({ userId: ticket.user_id }).slice(0, 4)
    : [];

  return (
    <div className="mx-auto max-w-6xl">
      <Link
        href="/portal/tickets"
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
        Volver a la cola
      </Link>

      <header className="mb-7 mt-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold sm:text-3xl">{ticket.subject}</h1>
            <p className="mt-1.5 text-sm text-fg-subtle">
              <span className="font-mono font-semibold">{ticket.code}</span> ·{" "}
              {ticket.category} ·{" "}
              {ticket.source === "chatbot"
                ? "derivado por el asistente virtual"
                : "abierto desde la web"}{" "}
              el {formatDateTime(ticket.created_at)}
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
      </header>

      <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr]">
        <Card className="p-6 sm:p-7">
          <TicketThread
            ticketId={ticket.id}
            messages={messages}
            currentUserId={user.id}
            allowInternal
            readOnly={ticket.status === "cerrado"}
          />
        </Card>

        <aside className="space-y-6">
          {/* Solicitante */}
          <Card className="p-6">
            <h2 className="text-sm font-bold uppercase tracking-wider text-fg-subtle">
              Solicitante
            </h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="text-xs text-fg-subtle">Nombre</dt>
                <dd className="mt-0.5 font-medium">{ticket.requester_name}</dd>
              </div>
              {ticket.requester_company && (
                <div>
                  <dt className="text-xs text-fg-subtle">Empresa</dt>
                  <dd className="mt-0.5 font-medium">
                    {ticket.requester_company}
                  </dd>
                </div>
              )}
              {ticket.requester_email && (
                <div>
                  <dt className="text-xs text-fg-subtle">Correo</dt>
                  <dd className="mt-0.5">
                    <a
                      href={`mailto:${ticket.requester_email}`}
                      className="font-medium text-brand-600 hover:underline dark:text-brand-400"
                    >
                      {ticket.requester_email}
                    </a>
                  </dd>
                </div>
              )}
              {!ticket.user_id && (
                <p className="rounded-lg bg-surface-muted px-3 py-2 text-xs text-fg-muted">
                  Visitante sin cuenta registrada.
                </p>
              )}
            </dl>

            {ticket.user_id && (
              <Link
                href={`/portal/clientes/${ticket.user_id}`}
                className="btn btn-outline btn-sm mt-4 w-full"
              >
                Ver ficha del cliente
              </Link>
            )}
          </Card>

          {/* Gestión */}
          <Card className="p-6">
            <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-fg-subtle">
              Gestión
            </h2>

            {ticket.assigned_to === null && (
              <form action={claimTicketAction} className="mb-4">
                <input type="hidden" name="ticketId" value={ticket.id} />
                <button type="submit" className="btn btn-accent w-full">
                  Tomar este ticket
                </button>
              </form>
            )}

            <TicketControls
              ticketId={ticket.id}
              status={ticket.status}
              priority={ticket.priority}
              assignedTo={ticket.assigned_to}
              staff={staff}
            />
          </Card>

          {/* Solicitudes del cliente */}
          {customerOrders.length > 0 && (
            <Card className="p-6">
              <h2 className="text-sm font-bold uppercase tracking-wider text-fg-subtle">
                Solicitudes del cliente
              </h2>
              <ul className="mt-4 space-y-2.5">
                {customerOrders.map((o) => (
                  <li
                    key={o.id}
                    className="rounded-lg border border-border-base p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {o.product_name}
                        </p>
                        <p className="text-xs text-fg-subtle">
                          {o.code} · {formatQuantity(o.quantity, o.unit)}
                        </p>
                      </div>
                      <Badge className={orderStatusClasses(o.status)}>
                        {ORDER_STATUS_LABEL[o.status]}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
