import { formatDateTime } from "@/lib/format";
import type { TicketMessage } from "@/lib/types";
import { NOMBRE_ENTREGA, type EstadoEntrega } from "@/lib/whatsapp/estados";
import { reenviarWhatsappAction } from "@/app/actions/whatsapp";

const TONO_ENTREGA: Record<EstadoEntrega, string> = {
  pendiente: "text-amber-700 dark:text-amber-300",
  enviando: "text-amber-700 dark:text-amber-300",
  enviado: "text-fg-subtle",
  entregado: "text-emerald-700 dark:text-emerald-300",
  leido: "text-sky-700 dark:text-sky-300",
  fallido: "text-red-700 dark:text-red-300",
  incierto: "text-amber-700 dark:text-amber-300",
  bloqueado: "text-red-700 dark:text-red-300",
};
const MARCA: Partial<Record<EstadoEntrega, string>> = { enviado: "✓", entregado: "✓✓", leido: "✓✓" };

/**
 * El estado de entrega de un WhatsApp del equipo, y «Reenviar» cuando no llegó o
 * no se sabe. Solo para el personal: al cliente no le dice nada útil.
 */
function Entrega({ m }: { m: TicketMessage }) {
  const e = m.entrega as EstadoEntrega | null | undefined;
  if (!e || !(e in NOMBRE_ENTREGA)) return null;
  const reenviable = e === "fallido" || e === "incierto" || e === "bloqueado";
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" data-entrega={e}>
      <span className={`font-semibold ${TONO_ENTREGA[e]}`}>
        {MARCA[e] ? `${MARCA[e]} ` : ""}
        {NOMBRE_ENTREGA[e]}
      </span>
      {m.entrega_detalle && e !== "enviado" && e !== "entregado" && e !== "leido" && (
        <span className="text-fg-subtle">{m.entrega_detalle}</span>
      )}
      {reenviable && (
        <form action={reenviarWhatsappAction}>
          <input type="hidden" name="mensajeId" value={m.id} />
          <button type="submit" className="font-semibold text-brand-700 hover:underline dark:text-brand-300" data-reenviar>
            Reenviar
          </button>
        </form>
      )}
    </div>
  );
}

type Clase = "cliente" | "agente" | "interna" | "whatsapp_cliente" | "whatsapp_agente" | "asistente";

function claseDe(m: TicketMessage): Clase {
  const delCliente = m.author_role === "customer" || m.author_role === "visitor";
  if (m.internal === 1) return "interna";
  if (m.via === "whatsapp" || m.via === "whatsapp_manual") return delCliente ? "whatsapp_cliente" : "whatsapp_agente";
  if (m.via === "asistente") return "asistente";
  return delCliente ? "cliente" : "agente";
}

const ESTILO: Record<Clase, { caja: string; etiqueta: string; texto: string }> = {
  cliente: {
    caja: "border-border-base bg-surface",
    etiqueta: "bg-surface-muted text-fg-muted",
    texto: "Cliente",
  },
  asistente: {
    caja: "border-border-base bg-surface",
    etiqueta: "bg-surface-muted text-fg-muted",
    texto: "Desde el chatbot",
  },
  agente: {
    caja: "border-brand-500/30 bg-brand-500/5",
    etiqueta: "bg-brand-500/15 text-brand-700 dark:text-brand-300",
    texto: "Agente",
  },
  interna: {
    caja: "border-amber-400/50 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10",
    etiqueta: "bg-amber-400/25 text-amber-800 dark:text-amber-300",
    texto: "Nota interna",
  },
  whatsapp_cliente: {
    caja: "border-emerald-500/40 bg-emerald-500/5",
    etiqueta: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    texto: "WhatsApp",
  },
  whatsapp_agente: {
    caja: "border-emerald-500/40 bg-emerald-500/10",
    etiqueta: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    texto: "WhatsApp",
  },
};

/** El logotipo de WhatsApp: lo usan las etiquetas del hilo y la pestaña del redactor. */
export function IconoWhatsapp({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.5-.3Z" />
    </svg>
  );
}

/** Cómo viajó un mensaje del equipo, cuando no es lo obvio. */
function viaje(m: TicketMessage, clase: Clase): string | null {
  if (clase === "whatsapp_agente") return m.via === "whatsapp_manual" ? "desde el teléfono del ejecutivo" : "enviado por WhatsApp";
  if (clase === "agente" && m.via === "correo") return "enviado por correo";
  if (clase === "cliente" && m.via === "web") return "formulario de contacto";
  return null;
}

/**
 * El hilo de un ticket, como tarjetas que se distinguen de un vistazo: el
 * cliente, el agente, la nota interna y WhatsApp tienen cada uno su color y su
 * etiqueta. Lo usan el portal y la cuenta del cliente; las notas internas solo
 * llegan aquí si la consulta las pidió (`listTicketMessages(id, true)`).
 */
export function HiloTicket({
  mensajes,
  usuarioId,
  entregas = false,
}: {
  mensajes: TicketMessage[];
  usuarioId: number;
  /** Enseñar el estado de entrega de los WhatsApp del equipo (solo el portal). */
  entregas?: boolean;
}) {
  return (
    <ol className="space-y-3" data-hilo>
      {mensajes.map((m) => {
        const clase = claseDe(m);
        const estilo = ESTILO[clase];
        const como = viaje(m, clase);
        return (
          <li key={m.id} className={`rounded-xl border p-4 ${estilo.caja}`} data-mensaje={clase}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="truncate text-sm font-semibold">
                  {m.author_name}
                  {m.author_id === usuarioId && <span className="ml-1 font-normal text-fg-subtle">(usted)</span>}
                </span>
                <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.6875rem] font-semibold ${estilo.etiqueta}`}>
                  {(clase === "whatsapp_cliente" || clase === "whatsapp_agente") && <IconoWhatsapp />}
                  {estilo.texto}
                </span>
                {como && <span className="text-xs text-fg-subtle">{como}</span>}
              </div>
              <time className="text-xs text-fg-subtle" dateTime={m.created_at}>
                {formatDateTime(m.created_at)}
              </time>
            </div>
            <div className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-fg">{m.body}</div>
            {entregas && clase === "whatsapp_agente" && <Entrega m={m} />}
          </li>
        );
      })}
    </ol>
  );
}
