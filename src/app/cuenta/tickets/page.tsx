import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { listTickets } from "@/lib/data";
import {
  formatDate,
  priorityClasses,
  relativeTime,
  ticketStatusClasses,
} from "@/lib/format";
import { TICKET_PRIORITY_LABEL, TICKET_STATUS_LABEL } from "@/lib/types";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export const metadata: Metadata = { title: "Soporte" };

export default async function TicketsPage() {
  const user = await requireRole("customer");
  const tickets = listTickets({ userId: user.id });

  const open = tickets.filter(
    (t) => !["resuelto", "cerrado"].includes(t.status),
  );
  const closed = tickets.filter((t) =>
    ["resuelto", "cerrado"].includes(t.status),
  );

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Soporte"
        description="Sus solicitudes de ayuda y la conversación con nuestro equipo."
        actions={
          <Link href="/cuenta/tickets/nuevo" className="btn btn-primary">
            Abrir ticket
          </Link>
        }
      />

      {tickets.length === 0 ? (
        <EmptyState
          icon={<Icon name="tickets" />}
          title="No tiene tickets de soporte"
          description="Abra un ticket para consultas sobre despachos, facturación, calidad de producto o documentación."
          action={
            <Link href="/cuenta/tickets/nuevo" className="btn btn-primary">
              Abrir el primero
            </Link>
          }
        />
      ) : (
        <div className="space-y-10">
          <TicketGroup title="Activos" tickets={open} emptyText="No tiene tickets activos." />
          {closed.length > 0 && (
            <TicketGroup title="Resueltos y cerrados" tickets={closed} />
          )}
        </div>
      )}
    </div>
  );
}

function TicketGroup({
  title,
  tickets,
  emptyText,
}: {
  title: string;
  tickets: Awaited<ReturnType<typeof listTickets>>;
  emptyText?: string;
}) {
  return (
    <section>
      <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-fg-subtle">
        {title}
      </h2>

      {tickets.length === 0 ? (
        <p className="rounded-xl border border-border-base bg-surface-muted px-4 py-3 text-sm text-fg-muted">
          {emptyText}
        </p>
      ) : (
        <ul className="space-y-3">
          {tickets.map((t) => (
            <li key={t.id}>
              <Link
                href={`/cuenta/tickets/${t.id}`}
                className="card card-hover block p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{t.subject}</p>
                    <p className="mt-1 text-xs text-fg-subtle">
                      <span className="font-mono">{t.code}</span> · {t.category}{" "}
                      · creado el {formatDate(t.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge className={priorityClasses(t.priority)}>
                      {TICKET_PRIORITY_LABEL[t.priority]}
                    </Badge>
                    <Badge className={ticketStatusClasses(t.status)}>
                      {TICKET_STATUS_LABEL[t.status]}
                    </Badge>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-subtle">
                  <span>
                    {t.message_count}{" "}
                    {t.message_count === 1 ? "mensaje" : "mensajes"}
                  </span>
                  <span>Última actividad {relativeTime(t.last_activity)}</span>
                  {t.assignee_name && <span>Atiende {t.assignee_name}</span>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
