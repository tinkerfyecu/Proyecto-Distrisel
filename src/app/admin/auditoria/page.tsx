import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { listAudit } from "@/lib/data";
import { formatDateTime, relativeTime } from "@/lib/format";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export const metadata: Metadata = { title: "Auditoría" };

/** Colores por familia de acción, para escanear la bitácora de un vistazo. */
function actionTone(action: string): string {
  if (action.startsWith("session.")) {
    return "border-border-base bg-surface-muted text-fg-muted";
  }
  if (action.includes("delete") || action.includes("cancel")) {
    return "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300";
  }
  if (action.includes("created") || action.includes("registered")) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  return "border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300";
}

export default async function AuditoriaPage() {
  await requireRole("admin");
  const entries = listAudit(150);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Bitácora de auditoría"
        description="Registro de las acciones relevantes realizadas en la plataforma."
      />

      {entries.length === 0 ? (
        <EmptyState
          icon={<Icon name="auditoria" />}
          title="Bitácora vacía"
          description="Todavía no se ha registrado ninguna acción."
        />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Momento</th>
                <th>Autor</th>
                <th>Acción</th>
                <th>Entidad</th>
                <th>Detalle</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">
                    <p className="text-sm">{formatDateTime(e.created_at)}</p>
                    <p className="text-xs text-fg-subtle">
                      {relativeTime(e.created_at)}
                    </p>
                  </td>
                  <td className="text-sm font-medium">{e.actor_name}</td>
                  <td>
                    <Badge className={actionTone(e.action)}>{e.action}</Badge>
                  </td>
                  <td className="text-sm">
                    <p>{e.entity}</p>
                    {e.entity_id && (
                      <p className="font-mono text-xs text-fg-subtle">
                        {e.entity_id}
                      </p>
                    )}
                  </td>
                  <td className="max-w-xs text-sm text-fg-muted">
                    {e.detail || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-6 text-sm text-fg-subtle">
        Se muestran las 150 acciones más recientes.
      </p>
    </div>
  );
}
