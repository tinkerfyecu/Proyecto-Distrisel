import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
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

export const metadata: Metadata = { title: "Tickets" };

const FILTROS = [
  { key: "todos", label: "Todos" },
  { key: "mios", label: "Míos" },
  { key: "sin-asignar", label: "Sin asignar" },
  { key: "activos", label: "Activos" },
  { key: "resueltos", label: "Resueltos" },
] as const;

export default async function PortalTicketsPage({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string; prioridad?: string; q?: string }>;
}) {
  const [user, sp] = await Promise.all([requireStaff(), searchParams]);
  const filtro = sp.filtro ?? "activos";

  const tickets = listTickets({
    assignedTo:
      filtro === "mios"
        ? user.id
        : filtro === "sin-asignar"
          ? "unassigned"
          : undefined,
    status:
      filtro === "activos" || filtro === "mios" || filtro === "sin-asignar"
        ? "activos"
        : filtro === "resueltos"
          ? "resuelto"
          : undefined,
    priority: sp.prioridad,
    q: sp.q,
  });

  const qs = (patch: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    const merged = { filtro, prioridad: sp.prioridad, q: sp.q, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) params.set(k, v);
    const s = params.toString();
    return s ? `/portal/tickets?${s}` : "/portal/tickets";
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Tickets de soporte"
        description="Cola compartida del equipo. Tome un ticket para hacerse responsable de él."
      />

      {/* Filtros */}
      <div className="mb-6 space-y-3">
        <div className="flex flex-wrap gap-2">
          {FILTROS.map((f) => (
            <Link
              key={f.key}
              href={qs({ filtro: f.key })}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                filtro === f.key
                  ? "bg-brand-600 text-white"
                  : "border border-border-base text-fg-muted hover:bg-surface-muted hover:text-fg"
              }`}
            >
              {f.label}
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">
            Prioridad
          </span>
          <Link
            href={qs({ prioridad: undefined })}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              !sp.prioridad
                ? "bg-surface-muted text-fg"
                : "text-fg-subtle hover:text-fg"
            }`}
          >
            Todas
          </Link>
          {(["urgente", "alta", "media", "baja"] as const).map((p) => (
            <Link
              key={p}
              href={qs({ prioridad: sp.prioridad === p ? undefined : p })}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                sp.prioridad === p
                  ? "bg-surface-muted text-fg"
                  : "text-fg-subtle hover:text-fg"
              }`}
            >
              {TICKET_PRIORITY_LABEL[p]}
            </Link>
          ))}
        </div>

        <form action="/portal/tickets" className="flex max-w-md gap-2">
          <input type="hidden" name="filtro" value={filtro} />
          <input
            type="search"
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder="Buscar por asunto o código…"
            className="input"
            aria-label="Buscar tickets"
          />
          <button type="submit" className="btn btn-outline btn-sm">
            Buscar
          </button>
        </form>
      </div>

      {tickets.length === 0 ? (
        <EmptyState
          icon={<Icon name="tickets" />}
          title="Sin resultados"
          description="No hay tickets que coincidan con los filtros seleccionados."
          action={
            <Link href="/portal/tickets" className="btn btn-outline btn-sm">
              Limpiar filtros
            </Link>
          }
        />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Código</th>
                <th>Asunto</th>
                <th>Solicitante</th>
                <th>Prioridad</th>
                <th>Estado</th>
                <th>Responsable</th>
                <th>Actividad</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((t) => (
                <tr key={t.id}>
                  <td className="font-mono text-xs font-semibold">{t.code}</td>
                  <td>
                    <Link
                      href={`/portal/tickets/${t.id}`}
                      className="font-medium hover:text-brand-600 dark:hover:text-brand-400"
                    >
                      {t.subject}
                    </Link>
                    <p className="text-xs text-fg-subtle">
                      {t.category} · {t.source === "chatbot" ? "Asistente virtual" : "Web"}
                    </p>
                  </td>
                  <td>
                    <p className="font-medium">
                      {t.requester_company || t.requester_name}
                    </p>
                    <p className="text-xs text-fg-subtle">{t.requester_name}</p>
                  </td>
                  <td>
                    <Badge className={priorityClasses(t.priority)}>
                      {TICKET_PRIORITY_LABEL[t.priority]}
                    </Badge>
                  </td>
                  <td>
                    <Badge className={ticketStatusClasses(t.status)}>
                      {TICKET_STATUS_LABEL[t.status]}
                    </Badge>
                  </td>
                  <td className="text-sm">
                    {t.assignee_name ?? (
                      <span className="text-fg-subtle">Sin asignar</span>
                    )}
                  </td>
                  <td className="text-sm">
                    <p>{relativeTime(t.last_activity)}</p>
                    <p className="text-xs text-fg-subtle">
                      Creado {formatDate(t.created_at)}
                    </p>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
