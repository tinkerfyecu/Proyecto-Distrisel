import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { getChatConversation, listChatMessages } from "@/lib/data";
import { formatDateTime } from "@/lib/format";
import { Badge, Card, EmptyState } from "@/components/ui";

export const metadata: Metadata = { title: "Conversación" };

export default async function ConversacionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [, { id }] = await Promise.all([requireRole("admin"), params]);

  const conversationId = Number(id);
  if (!Number.isInteger(conversationId)) notFound();

  const conversation = getChatConversation(conversationId);
  if (!conversation) notFound();

  const messages = listChatMessages(conversationId);

  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/admin/conversaciones"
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
        Volver a conversaciones
      </Link>

      <header className="mb-6 mt-4">
        <h1 className="text-2xl font-bold">Conversación con el asistente</h1>
        <p className="mt-1.5 text-sm text-fg-subtle">
          {conversation.user_name ?? "Visitante sin sesión"} ·{" "}
          {formatDateTime(conversation.created_at)}
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {conversation.escalated === 1 ? (
            <Badge className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              Derivada a soporte
            </Badge>
          ) : (
            <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              Resuelta por el asistente
            </Badge>
          )}
          {conversation.ticket_code && (
            <Badge className="border-border-base bg-surface-muted font-mono text-fg-muted">
              {conversation.ticket_code}
            </Badge>
          )}
        </div>
      </header>

      <Card className="p-6">
        {messages.length === 0 ? (
          <EmptyState
            title="Sin mensajes"
            description="La conversación se abrió pero no llegó a registrar mensajes."
          />
        ) : (
          <ol className="space-y-4">
            {messages.map((m) => {
              const fromUser = m.role === "user";
              return (
                <li
                  key={m.id}
                  className={`flex ${fromUser ? "justify-end" : "justify-start"}`}
                >
                  <div className="max-w-[85%]">
                    <p
                      className={`mb-1 text-xs text-fg-subtle ${
                        fromUser ? "text-right" : ""
                      }`}
                    >
                      {fromUser ? "Cliente" : "Asistente"} ·{" "}
                      {formatDateTime(m.created_at)}
                    </p>
                    <div
                      className={`whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                        fromUser
                          ? "rounded-br-md bg-brand-600 text-white"
                          : "rounded-bl-md bg-surface-muted text-fg-muted"
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </div>
  );
}
