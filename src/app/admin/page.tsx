import Link from "next/link";
import { requireRole } from "@/lib/auth";
import {
  adminStats,
  estadoBitacora,
  listAudit,
  listTickets,
  ticketsByStatus,
} from "@/lib/data";
import { hasApiKey } from "@/lib/ai";
import { getSettings } from "@/lib/db";
import {
  formatDateTime,
  relativeTime,
  ticketStatusClasses,
} from "@/lib/format";
import { TICKET_STATUS_LABEL, type TicketStatus } from "@/lib/types";
import { Alert, Badge, Card, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export default async function AdminPage() {
  await requireRole("admin");

  const stats = adminStats();
  const bitacora = estadoBitacora();
  const settings = getSettings();
  const byStatus = ticketsByStatus();
  const recentTickets = listTickets({ status: "activos" }).slice(0, 6);
  // Los mensajes de la web son tickets del canal «contacto»; aquí, los abiertos.
  const contacts = listTickets({ canal: "contacto", status: "activos" }).slice(0, 4);
  const activity = listAudit(8);

  const totalTickets = byStatus.reduce((sum, r) => sum + r.n, 0);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Panel de administración"
        description="Estado general de la plataforma Distrisel."
        actions={
          <Link href="/admin/ajustes" className="btn btn-outline">
            Ajustes
          </Link>
        }
      />

      {!hasApiKey() && (
        <div className="mb-6">
          <Alert tone="warn" title="Asistente virtual en modo básico">
            No hay una clave de API de Anthropic configurada, así que el
            asistente responde con la base de preguntas frecuentes en lugar de
            usar IA. Sigue pudiendo derivar consultas a un ticket humano.
            Configure <code className="font-mono">ANTHROPIC_API_KEY</code> para
            habilitar las respuestas generadas.
          </Alert>
        </div>
      )}

      {settings.maintenance_mode === "1" && (
        <div className="mb-6">
          <Alert tone="danger" title="Modo mantenimiento activo">
            El modo mantenimiento está encendido en los ajustes de la
            plataforma.
          </Alert>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Clientes"
          value={stats.customers}
          hint={`${stats.pendingCustomers} en revisión`}
          tone={stats.pendingCustomers > 0 ? "warn" : "default"}
          href="/admin/usuarios"
          icon={<Icon name="usuarios" />}
        />
        <StatCard
          label="Tickets abiertos"
          value={stats.openTickets}
          hint={`${stats.unassignedTickets} sin asignar`}
          tone={stats.urgentTickets > 0 ? "danger" : "default"}
          href="/portal/tickets"
          icon={<Icon name="tickets" />}
        />
        <StatCard
          label="Solicitudes activas"
          value={stats.pendingOrders}
          hint={`${stats.totalOrders} en total`}
          href="/portal/pedidos"
          icon={<Icon name="pedidos" />}
        />
        <StatCard
          label="Conversaciones IA"
          value={stats.chatConversations}
          hint={`${stats.escalatedChats} derivadas a soporte`}
          href="/admin/conversaciones"
          icon={<Icon name="chat" />}
        />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        {/* Distribución de tickets */}
        <Card className="p-6">
          <h2 className="text-lg font-bold">Tickets por estado</h2>
          {totalTickets === 0 ? (
            <EmptyState title="Sin tickets registrados" />
          ) : (
            <>
              <div
                className="mt-5 flex h-3 overflow-hidden rounded-full bg-surface-muted"
                role="img"
                aria-label="Distribución de tickets por estado"
              >
                {byStatus.map((row) => (
                  <span
                    key={row.status}
                    className={BAR_COLORS[row.status as TicketStatus] ?? "bg-slate-400"}
                    style={{ width: `${(row.n / totalTickets) * 100}%` }}
                  />
                ))}
              </div>
              <ul className="mt-5 space-y-2.5">
                {byStatus.map((row) => (
                  <li
                    key={row.status}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          BAR_COLORS[row.status as TicketStatus] ?? "bg-slate-400"
                        }`}
                        aria-hidden="true"
                      />
                      {TICKET_STATUS_LABEL[row.status as TicketStatus] ??
                        row.status}
                    </span>
                    <span className="tabular-nums font-semibold">{row.n}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h3 className="mb-3 mt-8 text-sm font-bold uppercase tracking-wider text-fg-subtle">
            Tickets activos recientes
          </h3>
          {recentTickets.length === 0 ? (
            <p className="text-sm text-fg-muted">No hay tickets activos.</p>
          ) : (
            <ul className="space-y-2.5">
              {recentTickets.map((t) => (
                <li key={t.id}>
                  <Link
                    href={`/portal/tickets/${t.id}`}
                    className="flex items-start justify-between gap-3 rounded-lg border border-border-base p-3 transition hover:border-brand-400"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{t.subject}</p>
                      <p className="text-xs text-fg-subtle">
                        {t.requester_company || t.requester_name} ·{" "}
                        {relativeTime(t.last_activity)}
                      </p>
                    </div>
                    <Badge className={ticketStatusClasses(t.status)}>
                      {TICKET_STATUS_LABEL[t.status]}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          {/* Mensajes de la web: tickets del canal «Web» abiertos */}
          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold">Mensajes de la web abiertos</h2>
              <Link
                href="/portal/tickets?canal=contacto&filtro=activos"
                className="text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400"
              >
                Ver todos
              </Link>
            </div>
            {contacts.length === 0 ? (
              <EmptyState title="Al día" description="No hay mensajes de la web abiertos." />
            ) : (
              <ul className="space-y-2.5">
                {contacts.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/portal/tickets/${c.id}`}
                      className="block rounded-lg border border-border-base p-3 transition hover:bg-surface-muted"
                      data-mensaje-web={c.code}
                    >
                      <p className="text-sm font-medium">{c.requester_name}</p>
                      <p className="text-xs text-fg-subtle">
                        {c.code} · {c.requester_company ? `${c.requester_company} · ` : ""}
                        {relativeTime(c.created_at)}
                      </p>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-fg-muted">{c.subject}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Auditoría */}
          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold">Actividad reciente</h2>
              <Link
                href="/admin/auditoria"
                className="text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400"
              >
                Ver bitácora
              </Link>
            </div>
            <ul className="space-y-3">
              {activity.map((entry) => (
                <li key={entry.id} className="flex gap-3 text-sm">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-fg-muted">
                      <span className="font-medium text-fg">
                        {entry.actor_name}
                      </span>{" "}
                      · {entry.action}
                      {entry.entity_id ? ` (${entry.entity_id})` : ""}
                    </p>
                    <p className="text-xs text-fg-subtle">
                      {formatDateTime(entry.created_at)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      {/* La cadena de sellos de la bitácora, comprobada cada vez que se abre. */}
      <Card className="mt-6 p-6" data-bitacora={bitacora.rotaEn === null ? "integra" : "alterada"}>
        <h2 className="text-lg font-bold">Bitácora sellada</h2>
        {bitacora.rotaEn === null ? (
          <p className="mt-2 text-sm text-emerald-700 dark:text-emerald-400">
            Íntegra: las {bitacora.selladas} entradas selladas siguen como se escribieron.
          </p>
        ) : (
          <p className="mt-2 text-sm font-semibold text-rose-700 dark:text-rose-400">
            Alterada a partir de la entrada n.º {bitacora.rotaEn}: alguien cambió o borró entradas
            directamente en la base. Conserve una copia de la base tal como está y avise a quien
            administra el servidor.
          </p>
        )}
        <p className="mt-2 text-xs leading-relaxed text-fg-subtle">
          Cada entrada lleva un sello de su contenido y del de la anterior, hecho con una clave que
          no está en la base.
          {bitacora.sinSellar > 0 && ` ${bitacora.sinSellar} son anteriores a los sellos.`}
          {bitacora.otraClave > 0 && ` ${bitacora.otraClave} se sellaron con una clave anterior.`}{" "}
          Último sello, para apuntarlo fuera de vez en cuando:{" "}
          <span className="break-all font-mono" data-ultimo-sello>{bitacora.ultimoSello ?? "—"}</span>
        </p>
      </Card>
    </div>
  );
}

const BAR_COLORS: Record<TicketStatus, string> = {
  abierto: "bg-blue-500",
  en_progreso: "bg-amber-500",
  esperando_cliente: "bg-purple-500",
  resuelto: "bg-emerald-500",
  cerrado: "bg-slate-400",
};
