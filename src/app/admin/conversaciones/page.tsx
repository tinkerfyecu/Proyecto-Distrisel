import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { adminStats, listChatConversations } from "@/lib/data";
import { hasApiKey, CHAT_MODEL } from "@/lib/ai";
import { getSettings } from "@/lib/db";
import { formatDateTime, relativeTime } from "@/lib/format";
import { Alert, Badge, EmptyState, PageHeader, StatCard } from "@/components/ui";
import { Icon } from "@/components/dashboard/icons";

export const metadata: Metadata = { title: "Asistente virtual" };

export default async function ConversacionesPage() {
  await requireRole("admin");

  const stats = adminStats();
  const settings = getSettings();
  const conversations = listChatConversations(50);

  const escalationRate =
    stats.chatConversations > 0
      ? Math.round((stats.escalatedChats / stats.chatConversations) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Asistente virtual"
        description="Conversaciones atendidas por el asistente y las que terminaron derivadas a una persona."
        actions={
          <Link href="/admin/ajustes" className="btn btn-outline">
            Configurar asistente
          </Link>
        }
      />

      {!hasApiKey() && (
        <div className="mb-6">
          <Alert tone="warn" title="Modo básico">
            Sin <code className="font-mono">ANTHROPIC_API_KEY</code>{" "}
            configurada, el asistente responde con la base de preguntas
            frecuentes en lugar de generar respuestas con IA.
          </Alert>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Conversaciones"
          value={stats.chatConversations}
          hint="desde el inicio"
          icon={<Icon name="chat" />}
        />
        <StatCard
          label="Derivadas"
          value={stats.escalatedChats}
          hint="convertidas en ticket"
          tone="warn"
          icon={<Icon name="tickets" />}
        />
        <StatCard
          label="Tasa de derivación"
          value={`${escalationRate} %`}
          hint="resto resuelto por el asistente"
          tone={escalationRate < 40 ? "good" : "default"}
        />
        <StatCard
          label="Estado"
          value={settings.chatbot_enabled === "1" ? "Activo" : "Desactivado"}
          hint={hasApiKey() ? CHAT_MODEL : "base de conocimiento local"}
          tone={settings.chatbot_enabled === "1" ? "good" : "danger"}
        />
      </div>

      <h2 className="mb-4 mt-10 text-lg font-bold">Conversaciones recientes</h2>

      {conversations.length === 0 ? (
        <EmptyState
          icon={<Icon name="chat" />}
          title="Sin conversaciones"
          description="Cuando alguien use el asistente virtual del sitio aparecerán aquí."
        />
      ) : (
        <ul className="space-y-3">
          {conversations.map((c) => (
            <li key={c.id}>
              <Link
                href={`/admin/conversaciones/${c.id}`}
                className="card card-hover block p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium">
                      {c.first_question ?? (
                        <span className="text-fg-subtle">
                          Conversación sin mensajes
                        </span>
                      )}
                    </p>
                    <p className="mt-1.5 text-xs text-fg-subtle">
                      {c.user_name ?? "Visitante"} · {c.messages}{" "}
                      {c.messages === 1 ? "mensaje" : "mensajes"} ·{" "}
                      {relativeTime(c.created_at)} ·{" "}
                      {formatDateTime(c.created_at)}
                    </p>
                  </div>

                  {c.escalated === 1 ? (
                    <Badge className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                      Derivada {c.ticket_code ? `· ${c.ticket_code}` : ""}
                    </Badge>
                  ) : (
                    <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                      Resuelta por el asistente
                    </Badge>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
