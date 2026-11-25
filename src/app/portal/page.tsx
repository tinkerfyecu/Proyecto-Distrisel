import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { listOrders, listTickets, staffStats } from "@/lib/data";
import { claimTicketAction } from "@/app/actions/tickets";
import {
  formatDate,
  formatQuantity,
  priorityClasses,
  relativeTime,
  ticketStatusClasses,
} from "@/lib/format";
import { TICKET_PRIORITY_LABEL, TICKET_STATUS_LABEL } from "@/lib/types";
import { Badge, Card, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export default async function PortalPage() {
  const user = await requireStaff();
  const stats = staffStats(user.id);

  const mine = listTickets({ assignedTo: user.id, status: "activos" });
  const unassigned = listTickets({ assignedTo: "unassigned", status: "activos" });
  const toQuote = listOrders({ status: "pendiente" });

  const firstName = user.name.split(" ")[0];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={`Buen día, ${firstName}`}
        description="Su cola de trabajo y lo que está pendiente de atender."
        actions={
          <Link href="/portal/tickets" className="btn btn-outline">
            Ver todos los tickets
          </Link>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Asignados a mí"
          value={stats.assignedOpen}
          hint="tickets activos"
          href="/portal/tickets?filtro=mios"
          icon={<Icon name="tickets" />}
        />
        <StatCard
          label="Sin asignar"
          value={stats.unassigned}
          hint="esperan un responsable"
          tone={stats.unassigned > 0 ? "warn" : "default"}
          href="/portal/tickets?filtro=sin-asignar"
          icon={<Icon name="usuarios" />}
        />
        <StatCard
          label="Urgentes"
          value={stats.urgent}
          hint="en toda la cola"
          tone={stats.urgent > 0 ? "danger" : "good"}
          href="/portal/tickets?prioridad=urgente"
          icon={<Icon name="ayuda" />}
        />
        <StatCard
          label="Por cotizar"
          value={stats.ordersToQuote}
          hint="solicitudes pendientes"
          href="/portal/pedidos?estado=pendiente"
          icon={<Icon name="pedidos" />}
        />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {/* Mis tickets */}
        <Card className="p-6">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="text-lg font-bold">Mis tickets activos</h2>
            <span className="text-sm text-fg-subtle">{mine.length}</span>
          </div>

          {mine.length === 0 ? (
            <EmptyState
              title="Sin tickets asignados"
              description="Tome uno de la cola sin asignar para empezar."
            />
          ) : (
            <ul className="space-y-3">
              {mine.slice(0, 6).map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/portal/tickets/${t.id}`}
                    className="block rounded-xl border border-border-base p-3.5 transition hover:border-brand-400"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">
                          {t.subject}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-fg-subtle">
                          {t.requester_company || t.requester_name} ·{" "}
                          {relativeTime(t.last_activity)}
                        </p>
                      </div>
                      <Badge className={ticketStatusClasses(t.status)}>
                        {TICKET_STATUS_LABEL[t.status]}
                      </Badge>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Cola sin asignar */}
        <Card className="p-6">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="text-lg font-bold">Cola sin asignar</h2>
            <span className="text-sm text-fg-subtle">{unassigned.length}</span>
          </div>

          {unassigned.length === 0 ? (
            <EmptyState
              title="Cola vacía"
              description="Todos los tickets abiertos tienen responsable asignado."
            />
          ) : (
            <ul className="space-y-3">
              {unassigned.slice(0, 6).map((t) => (
                <li
                  key={t.id}
                  className="rounded-xl border border-border-base p-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <Link href={`/portal/tickets/${t.id}`} className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold hover:text-brand-600 dark:hover:text-brand-400">
                        {t.subject}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-fg-subtle">
                        {t.requester_company || t.requester_name} ·{" "}
                        {relativeTime(t.created_at)}
                      </p>
                    </Link>
                    <Badge className={priorityClasses(t.priority)}>
                      {TICKET_PRIORITY_LABEL[t.priority]}
                    </Badge>
                  </div>
                  <form action={claimTicketAction} className="mt-2.5">
                    <input type="hidden" name="ticketId" value={t.id} />
                    <button type="submit" className="btn btn-outline btn-sm w-full">
                      Tomar este ticket
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Solicitudes por cotizar */}
      <Card className="mt-6 p-6">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold">Solicitudes por cotizar</h2>
          <Link
            href="/portal/pedidos"
            className="text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400"
          >
            Ver todas
          </Link>
        </div>

        {toQuote.length === 0 ? (
          <EmptyState
            title="Nada pendiente de cotizar"
            description="Todas las solicitudes recibidas ya tienen cotización."
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Cliente</th>
                  <th>Producto</th>
                  <th>Volumen</th>
                  <th>Fecha deseada</th>
                  <th className="text-right">Acción</th>
                </tr>
              </thead>
              <tbody>
                {toQuote.slice(0, 8).map((o) => (
                  <tr key={o.id}>
                    <td className="font-mono text-xs font-semibold">{o.code}</td>
                    <td>
                      <p className="font-medium">
                        {o.customer_company || o.customer_name}
                      </p>
                      <p className="text-xs text-fg-subtle">{o.customer_name}</p>
                    </td>
                    <td>{o.product_name}</td>
                    <td className="tabular-nums">
                      {formatQuantity(o.quantity, o.unit)}
                    </td>
                    <td>{formatDate(o.delivery_date)}</td>
                    <td className="text-right">
                      <Link
                        href="/portal/pedidos"
                        className="btn btn-outline btn-sm"
                      >
                        Cotizar
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
const qualityGateTest = ;