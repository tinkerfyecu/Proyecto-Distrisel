"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Asistente virtual. Habla con /api/chat por SSE y muestra el texto conforme
 * llega. El botón «Hablar con un ejecutivo» crea un ticket aunque la IA no
 * esté disponible, de modo que nunca se deja a la persona sin salida.
 */

interface Msg {
  role: "user" | "assistant";
  content: string;
  /**
   * La respuesta terminó invitando a solicitar la cuenta de cliente: debajo
   * van los botones. Solo vive en la pantalla; al servidor no se le manda.
   */
  oferta?: "registro";
}

const SUGGESTIONS = [
  "¿Qué combustible me conviene para una caldera industrial?",
  "¿Qué requisitos hay para ser cliente?",
  "¿Cuál es el volumen mínimo de pedido?",
  "Necesito una cotización de Diesel 2",
];

const CLAVE_IA = "distrisel.asistente-ia";

export function ChatWidget({
  assistantName,
  greeting,
  user,
  iaDisponible = false,
  proveedorIA = "anthropic",
}: {
  assistantName: string;
  greeting: string;
  user: { name: string; email: string } | null;
  /** Si el servidor tiene clave de IA. Sin ella no hay nada que consentir. */
  iaDisponible?: boolean;
  proveedorIA?: "anthropic" | "gemini";
}) {
  const [open, setOpen] = useState(false);
  const claveConsentimiento = proveedorIA === "gemini" ? `${CLAVE_IA}.gemini-demo` : CLAVE_IA;
  // Enviar la conversación a un proveedor de IA en Estados Unidos es una
  // transferencia internacional de datos (LOPDP, art. 60.2): hace falta un sí
  // expreso, después de explicarlo. Mientras no lo haya, el asistente responde
  // con las preguntas frecuentes, sin salir del servidor. La decisión dura lo
  // que la pestaña.
  const [usarIA, setUsarIA] = useState<boolean | null>(null);
  useEffect(() => {
    try {
      const guardado = sessionStorage.getItem(claveConsentimiento);
      if (guardado === "si" || guardado === "no") setUsarIA(guardado === "si");
    } catch {
      /* sin almacenamiento: se pregunta en cada pestaña */
    }
  }, [claveConsentimiento]);
  const elegirIA = (si: boolean) => {
    setUsarIA(si);
    try {
      sessionStorage.setItem(claveConsentimiento, si ? "si" : "no");
    } catch {
      /* igual */
    }
  };
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [ticket, setTicket] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHandoff, setShowHandoff] = useState(false);
  const [guest, setGuest] = useState({ nombre: "", correo: "", mensaje: "" });

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, busy, ticket, showHandoff]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Cierra el panel con Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || busy) return;

      setError(null);
      setShowHandoff(false);
      setInput("");

      const history = [...messages, { role: "user" as const, content: trimmed }];
      setMessages([...history, { role: "assistant", content: "" }]);
      setBusy(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId,
            messages: history.map(({ role, content }) => ({ role, content })),
            consentimientoIA: iaDisponible && usarIA === true,
            proveedorIA,
          }),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          throw new Error("El asistente no respondió.");
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        // Lee el flujo SSE línea a línea; los eventos llegan como `data: {...}`.
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const chunks = buffer.split("\n\n");
          buffer = chunks.pop() ?? "";

          for (const chunk of chunks) {
            const line = chunk.split("\n").find((l) => l.startsWith("data: "));
            if (!line) continue;

            let event: Record<string, string>;
            try {
              event = JSON.parse(line.slice(6));
            } catch {
              continue;
            }

            if (event.type === "meta" && event.conversationId) {
              setConversationId(event.conversationId);
            } else if (event.type === "text") {
              setMessages((prev) => {
                const next = [...prev];
                const last = next[next.length - 1];
                if (last?.role === "assistant") {
                  next[next.length - 1] = {
                    ...last,
                    content: last.content + event.value,
                  };
                }
                return next;
              });
            } else if (event.type === "done" && event.oferta === "registro") {
              setMessages((prev) => {
                const next = [...prev];
                const last = next[next.length - 1];
                if (last?.role === "assistant") next[next.length - 1] = { ...last, oferta: "registro" };
                return next;
              });
            } else if (event.type === "ticket") {
              setTicket(event.code);
            } else if (event.type === "error") {
              setError(event.message);
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError(
            "No pudimos conectar con el asistente. Vuelva a intentarlo o escríbanos desde la página de contacto.",
          );
        }
      } finally {
        setBusy(false);
        abortRef.current = null;
        // Si el turno terminó sin texto, deja de mostrar la burbuja vacía.
        setMessages((prev) =>
          prev.length && prev[prev.length - 1].content === ""
            ? prev.slice(0, -1)
            : prev,
        );
      }
    },
    [busy, conversationId, messages, iaDisponible, usarIA, proveedorIA],
  );

  async function escalate(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/chat/escalar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId,
          messages,
          nombre: user ? undefined : guest.nombre,
          correo: user ? undefined : guest.correo,
          mensaje: guest.mensaje || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "No se pudo derivar.");
      setTicket(data.code);
      setShowHandoff(false);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Listo. Su solicitud quedó registrada con el código ${data.code} y un ejecutivo de Distrisel le contactará.`,
        },
      ]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const streaming = busy && messages[messages.length - 1]?.role === "assistant";

  return (
    <>
      {/* Botón flotante */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="panel-asistente"
        className="fixed bottom-5 right-5 z-[60] flex h-14 w-14 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg transition hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 sm:bottom-6 sm:right-6"
        style={{ boxShadow: "0 12px 32px -8px rgb(37 120 235 / 0.55)" }}
      >
        <span className="sr-only">
          {open ? "Cerrar asistente virtual" : "Abrir asistente virtual"}
        </span>
        {open ? (
          <svg
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        ) : (
          <svg
            className="h-6 w-6"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
          </svg>
        )}
      </button>

      {/* Panel */}
      {open && (
        <div
          id="panel-asistente"
          role="dialog"
          aria-label={`Asistente virtual ${assistantName}`}
          className="animate-fade-up fixed inset-x-3 bottom-24 z-[60] flex max-h-[min(70vh,34rem)] flex-col overflow-hidden rounded-2xl border border-border-base bg-surface shadow-2xl sm:inset-x-auto sm:right-6 sm:w-[24.5rem]"
        >
          {/* Cabecera */}
          <div className="flex items-center gap-3 border-b border-border-base bg-bg-elevated px-4 py-3">
            <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-bold text-white">
              {assistantName.charAt(0).toUpperCase()}
              <span
                className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-bg-elevated bg-emerald-500"
                aria-hidden="true"
              />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{assistantName}</p>
              <p className="truncate text-xs text-fg-subtle">
                Asistente virtual de Distrisel
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn btn-ghost h-8 w-8 !p-0"
              aria-label="Cerrar"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Conversación */}
          <div
            ref={scrollRef}
            className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
            aria-live="polite"
          >
            <Bubble role="assistant">{greeting}</Bubble>

            {iaDisponible && usarIA === null && (
              <div
                data-consentimiento-ia
                className="rounded-xl border border-border-base bg-bg-elevated p-3 text-xs leading-relaxed text-fg-muted"
              >
                <p>
                  {proveedorIA === "gemini"
                    ? "Demostración académica: si acepta, su consulta se envía a Google Gemini para procesarla fuera de Ecuador. El nivel gratuito puede utilizar contenido para mejorar sus productos. Use únicamente datos ficticios; no escriba datos personales ni confidenciales. Sin aceptar, se usan preguntas frecuentes locales."
                    : "Para responder mejor, este asistente puede usar inteligencia artificial de Anthropic. Si lo acepta, lo que escriba aquí se envía a sus servidores en Estados Unidos para procesarlo, un país sin declaración de nivel adecuado de protección. Sin aceptarlo, le respondemos con nuestras preguntas frecuentes."}{" "}
                  <a href="/politica-de-datos" target="_blank" className="underline">
                    Más información
                  </a>
                  .
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => elegirIA(true)} className="btn btn-primary btn-sm">
                    Acepto, usar IA
                  </button>
                  <button type="button" onClick={() => elegirIA(false)} className="btn btn-outline btn-sm">
                    Solo respuestas básicas
                  </button>
                </div>
              </div>
            )}
            {iaDisponible && usarIA !== null && (
              <p className="text-center text-[11px] text-fg-subtle">
                {usarIA ? (proveedorIA === "gemini" ? "Gemini (modo demo: solo datos ficticios)." : "Usando IA (Anthropic, EE. UU.).") : "Respuestas básicas, sin IA."}{" "}
                <button type="button" onClick={() => elegirIA(!usarIA)} className="underline">
                  {usarIA ? "Dejar de usarla" : "Usar IA"}
                </button>
              </p>
            )}

            {messages.length === 0 && (
              <div className="space-y-2 pt-1">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(s)}
                    className="block w-full rounded-xl border border-border-base bg-bg-elevated px-3 py-2 text-left text-sm text-fg-muted transition hover:border-brand-400 hover:text-fg"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {messages.map((m, i) => (
              <div key={i} className="space-y-2">
                <Bubble role={m.role}>
                  {m.content ||
                    (streaming && i === messages.length - 1 ? <Typing /> : "")}
                </Bubble>
                {/* La invitación solo vale en la última respuesta: si la
                    persona siguió escribiendo, ya decidió. */}
                {m.oferta === "registro" && i === messages.length - 1 && (
                  <div className="flex flex-wrap gap-2 pl-1" data-oferta-cuenta>
                    <Link href="/registro" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>
                      Sí, quiero ser cliente
                    </Link>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        setMessages((prev) => [
                          ...prev.map((x, j) => (j === i ? { ...x, oferta: undefined } : x)),
                          {
                            role: "assistant",
                            content: "De acuerdo. Cuando quiera hacerlo, el formulario está en «Solicitar cuenta de cliente», en la portada.",
                          },
                        ])
                      }
                    >
                      Ahora no
                    </button>
                  </div>
                )}
              </div>
            ))}

            {ticket && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
                <p className="font-semibold">Solicitud registrada</p>
                <p className="mt-0.5">
                  Código <span className="font-mono font-bold">{ticket}</span>.
                  Un ejecutivo de Distrisel le contactará.
                </p>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                {error}
              </div>
            )}

            {showHandoff && (
              <form
                onSubmit={escalate}
                className="space-y-2 rounded-xl border border-border-base bg-bg-elevated p-3"
              >
                <p className="text-sm font-semibold">Hablar con un ejecutivo</p>
                {!user && (
                  <>
                    <input
                      className="input"
                      placeholder="Su nombre"
                      required
                      value={guest.nombre}
                      onChange={(e) =>
                        setGuest({ ...guest, nombre: e.target.value })
                      }
                    />
                    <input
                      className="input"
                      type="email"
                      placeholder="Su correo electrónico"
                      required
                      value={guest.correo}
                      onChange={(e) =>
                        setGuest({ ...guest, correo: e.target.value })
                      }
                    />
                  </>
                )}
                <textarea
                  className="textarea !min-h-[4.5rem]"
                  placeholder="¿En qué podemos ayudarle?"
                  value={guest.mensaje}
                  onChange={(e) =>
                    setGuest({ ...guest, mensaje: e.target.value })
                  }
                />
                {/* Se informa antes de recoger el dato (LOPDP, art. 12): para qué
                    se usa, que va con la conversación, y dónde está el resto. */}
                <p className="text-[11px] leading-snug text-fg-subtle">
                  Usaremos estos datos y la conversación solo para responder a su solicitud.{" "}
                  <a href="/politica-de-datos" target="_blank" className="underline">
                    Política de protección de datos
                  </a>
                  .
                </p>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm flex-1"
                    disabled={busy}
                  >
                    Enviar solicitud
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => setShowHandoff(false)}
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Entrada */}
          <div className="border-t border-border-base bg-bg-elevated px-3 py-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send(input);
              }}
              className="flex items-end gap-2"
            >
              <textarea
                ref={inputRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send(input);
                  }
                }}
                placeholder="Escriba su consulta…"
                maxLength={4000}
                className="input !min-h-0 max-h-28 flex-1 resize-none"
                aria-label="Mensaje"
              />
              <button
                type="submit"
                className="btn btn-primary h-10 w-10 !p-0"
                disabled={busy || !input.trim()}
                aria-label="Enviar"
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
                  <path d="m22 2-7 20-4-9-9-4 20-7Z" />
                </svg>
              </button>
            </form>

            {!ticket && !showHandoff && (
              <button
                type="button"
                onClick={() => setShowHandoff(true)}
                className="mt-2 w-full text-center text-xs font-medium text-fg-subtle transition hover:text-brand-600"
              >
                ¿Prefiere hablar con una persona? Contactar con un ejecutivo
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Bubble({
  role,
  children,
}: {
  role: "user" | "assistant";
  children: React.ReactNode;
}) {
  const mine = role === "user";
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
          mine
            ? "rounded-br-md bg-brand-600 text-white"
            : "rounded-bl-md bg-surface-muted text-fg"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function Typing() {
  return (
    <span className="flex items-center gap-1 py-1" aria-label="Escribiendo">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-fg-subtle"
          style={{
            animation: "pulse-dot 1.2s ease-in-out infinite",
            animationDelay: `${i * 0.18}s`,
          }}
        />
      ))}
    </span>
  );
}
