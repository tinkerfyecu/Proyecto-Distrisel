import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { listContactMessages } from "@/lib/data";
import { toggleContactHandledAction } from "@/app/actions/admin";
import { formatDateTime, relativeTime } from "@/lib/format";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export const metadata: Metadata = { title: "Mensajes web" };

export default async function AdminMensajesPage() {
  await requireRole("admin");
  const messages = listContactMessages();

  const pending = messages.filter((m) => !m.handled);
  const handled = messages.filter((m) => m.handled);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Mensajes del formulario web"
        description="Consultas recibidas desde la página de contacto del sitio público."
      />

      {messages.length === 0 ? (
        <EmptyState
          icon={<Icon name="mensajes" />}
          title="Sin mensajes"
          description="Todavía no se ha recibido ninguna consulta desde el formulario de contacto."
        />
      ) : (
        <div className="space-y-10">
          <Section
            title={`Sin atender (${pending.length})`}
            messages={pending}
            emptyText="No hay mensajes pendientes."
          />
          {handled.length > 0 && (
            <Section title={`Atendidos (${handled.length})`} messages={handled} />
          )}
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  messages,
  emptyText,
}: {
  title: string;
  messages: Awaited<ReturnType<typeof listContactMessages>>;
  emptyText?: string;
}) {
  return (
    <section>
      <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-fg-subtle">
        {title}
      </h2>

      {messages.length === 0 ? (
        <p className="rounded-xl border border-border-base bg-surface-muted px-4 py-3 text-sm text-fg-muted">
          {emptyText}
        </p>
      ) : (
        <ul className="space-y-4">
          {messages.map((m) => (
            <li key={m.id}>
              <Card className="p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold">{m.name}</h3>
                      {m.handled === 1 && (
                        <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                          Atendido
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-fg-muted">
                      {m.company && <>{m.company} · </>}
                      <a
                        href={`mailto:${m.email}`}
                        className="hover:text-brand-600 dark:hover:text-brand-400"
                      >
                        {m.email}
                      </a>
                      {m.phone && <> · {m.phone}</>}
                    </p>
                    <p className="mt-0.5 text-xs text-fg-subtle">
                      {formatDateTime(m.created_at)} ·{" "}
                      {relativeTime(m.created_at)}
                    </p>
                  </div>

                  <form action={toggleContactHandledAction}>
                    <input type="hidden" name="messageId" value={m.id} />
                    <button type="submit" className="btn btn-outline btn-sm">
                      {m.handled ? "Marcar sin atender" : "Marcar atendido"}
                    </button>
                  </form>
                </div>

                <p className="mt-4 whitespace-pre-wrap rounded-xl bg-surface-muted px-4 py-3 text-sm leading-relaxed text-fg-muted">
                  {m.message}
                </p>

                <div className="mt-4">
                  <a
                    href={`mailto:${m.email}?subject=${encodeURIComponent(
                      "Su consulta a Distrisel",
                    )}`}
                    className="btn btn-primary btn-sm"
                  >
                    Responder por correo
                  </a>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
