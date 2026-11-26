import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getSetting } from "@/lib/db";
import {
  cuentasConTelefono,
  getTicket,
  listarPredefinidas,
  listOrders,
  listStaff,
  listTicketMessages,
  otrosCasos,
  telefonoDelCaso,
  ultimoWhatsappDelCliente,
} from "@/lib/data";
import { hasApiKey } from "@/lib/ai";
import { estadoWhatsapp } from "@/lib/mesa/whatsapp";
import { CANALES, canalDe } from "@/lib/mesa/canales";
import { personalizar } from "@/lib/mesa/similares";
import { HiloTicket } from "@/components/mesa/hilo";
import { RedactorTicket, type WhatsappVista } from "@/components/mesa/redactor";
import { TicketControls } from "@/components/dashboard/ticket-controls";
import { claimTicketAction } from "@/app/actions/tickets";
import {
  formatDateTime,
  formatQuantity,
  orderStatusClasses,
  priorityClasses,
  relativeTime,
  ticketStatusClasses,
} from "@/lib/format";
import { ORDER_STATUS_LABEL, TICKET_PRIORITY_LABEL, TICKET_STATUS_LABEL } from "@/lib/types";
import { Badge, Card } from "@/components/ui";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const ticket = getTicket(Number(id));
  return { title: ticket ? `${ticket.code} — ${ticket.subject}` : "Ticket" };
}

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border-base py-2.5 last:border-0">
      <dt className="text-xs text-fg-subtle">{etiqueta}</dt>
      <dd className="text-right text-sm font-medium">{children}</dd>
    </div>
  );
}

/**
 * Un ticket visto por el equipo: el hilo con cada mensaje en su color, el
 * redactor con sus tres destinos, y a la derecha quién es el cliente, cómo
 * llegó el caso y quién lo lleva.
 */
export default async function PortalTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([requireStaff(), params]);

  const ticketId = Number(id);
  if (!Number.isInteger(ticketId)) notFound();
  const ticket = getTicket(ticketId);
  if (!ticket) notFound();

  // El personal sí ve las notas internas del hilo.
  const mensajes = listTicketMessages(ticketId, true);
  const staff = listStaff();
  const canal = canalDe(ticket);
  const telefono = telefonoDelCaso(ticket);
  const coincidencias = ticket.user_id ? [] : cuentasConTelefono(telefono);
  const otros = otrosCasos(ticket);
  const pedidos = ticket.user_id ? listOrders({ userId: ticket.user_id }).slice(0, 4) : [];
  const ultimoWa = ultimoWhatsappDelCliente(ticket.id);

  const estadoWa = estadoWhatsapp(ticket);
  const whatsapp: WhatsappVista =
    estadoWa.modo === "sin_telefono" ? estadoWa : { ...estadoWa, telefono: telefono! };

  const datos = {
    nombre: ticket.requester_name,
    empresa: ticket.requester_company,
    codigo: ticket.code,
    ejecutivo: user.name,
  };
  const predefinidas = listarPredefinidas().map((p) => ({
    id: p.id,
    titulo: p.titulo,
    texto: personalizar(p.cuerpo, datos),
  }));

  return (
    <div className="mx-auto max-w-7xl">
      <Link
        href="/portal/tickets"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted transition hover:text-fg"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5M11 18l-6-6 6-6" />
        </svg>
        Volver a la cola
      </Link>

      <header className="mb-6 mt-4 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm text-fg-subtle">
            <span className="rounded-md bg-surface-muted px-2 py-0.5 font-mono text-xs font-semibold text-fg">{ticket.code}</span>
            <span
              className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                canal === "whatsapp"
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-brand-500/10 text-brand-700 dark:text-brand-300"
              }`}
              data-canal={canal}
            >
              {CANALES[canal].nombre}
            </span>
            <span>
              {CANALES[canal].descripcion} · {formatDateTime(ticket.created_at)}
            </span>
          </p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{ticket.subject}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={priorityClasses(ticket.priority)}>{TICKET_PRIORITY_LABEL[ticket.priority]}</Badge>
          <Badge className={ticketStatusClasses(ticket.status)}>{TICKET_STATUS_LABEL[ticket.status]}</Badge>
          {ticket.assigned_to === null ? (
            <form action={claimTicketAction}>
              <input type="hidden" name="ticketId" value={ticket.id} />
              <button type="submit" className="btn btn-accent btn-sm">
                Tomar este ticket
              </button>
            </form>
          ) : (
            <span className="text-sm text-fg-muted">
              Lo lleva <strong className="text-fg">{ticket.assignee_name}</strong>
            </span>
          )}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="min-w-0 space-y-5" aria-label="Conversación">
          <HiloTicket mensajes={mensajes} usuarioId={user.id} entregas />
          <RedactorTicket
            ticketId={ticket.id}
            cliente={{
              nombre: ticket.requester_name,
              tieneCuenta: Boolean(ticket.user_id),
              correo: ticket.requester_email || null,
            }}
            whatsapp={whatsapp}
            predefinidas={predefinidas}
            ia={hasApiKey() && getSetting("mesa_ia", "0") === "1"}
            cerrado={ticket.status === "cerrado"}
          />
        </section>

        <aside className="space-y-5">
          <Card className="p-5" data-cliente>
            <h2 className="text-xs font-bold uppercase tracking-wider text-fg-subtle">Cliente</h2>
            <p className="mt-3 font-semibold">{ticket.requester_name}</p>
            {ticket.requester_company && <p className="text-sm text-fg-muted">{ticket.requester_company}</p>}
            <dl className="mt-3">
              {ticket.requester_email && (
                <Dato etiqueta="Correo">
                  <a href={`mailto:${ticket.requester_email}`} className="break-all text-brand-600 hover:underline dark:text-brand-400">
                    {ticket.requester_email}
                  </a>
                </Dato>
              )}
              {ticket.requester_phone && <Dato etiqueta="Teléfono">{ticket.requester_phone}</Dato>}
              {ultimoWa && <Dato etiqueta="Último WhatsApp">{relativeTime(ultimoWa)}</Dato>}
              <Dato etiqueta="Cuenta">{ticket.user_id ? "Cliente registrado" : "Sin cuenta"}</Dato>
            </dl>
            {coincidencias.length > 0 && (
              // Solo una pista: escribir desde un número no hace a nadie dueño de una cuenta.
              <p className="mt-3 rounded-lg bg-surface-muted px-3 py-2 text-xs text-fg-muted" data-coincide>
                Este número coincide con la cuenta de{" "}
                {coincidencias.map((c, i) => (
                  <span key={c.id}>
                    {i > 0 && ", "}
                    <Link href={`/portal/clientes/${c.id}`} className="font-semibold text-brand-600 hover:underline dark:text-brand-400">
                      {c.name}
                      {c.company ? ` (${c.company})` : ""}
                    </Link>
                  </span>
                ))}
                . Compruébelo antes de dar nada por hecho.
              </p>
            )}
            {ticket.user_id && (
              <Link href={`/portal/clientes/${ticket.user_id}`} className="btn btn-outline btn-sm mt-4 w-full">
                Ver ficha del cliente
              </Link>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-fg-subtle">Datos del caso</h2>
            <dl className="mt-2">
              <Dato etiqueta="Código">
                <span className="font-mono">{ticket.code}</span>
              </Dato>
              <Dato etiqueta="Canal">{CANALES[canal].nombre}</Dato>
              <Dato etiqueta="Categoría">{ticket.category}</Dato>
              <Dato etiqueta="Creado">{formatDateTime(ticket.created_at)}</Dato>
              <Dato etiqueta="Última actividad">{relativeTime(ticket.last_activity)}</Dato>
            </dl>
          </Card>

          <Card className="p-5">
            <h2 className="mb-4 text-xs font-bold uppercase tracking-wider text-fg-subtle">Gestión</h2>
            <TicketControls
              ticketId={ticket.id}
              status={ticket.status}
              priority={ticket.priority}
              assignedTo={ticket.assigned_to}
              staff={staff}
            />
          </Card>

          {otros.length > 0 && (
            <Card className="p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-fg-subtle">Otros casos del cliente</h2>
              <ul className="mt-3 space-y-2">
                {otros.map((o) => (
                  <li key={o.id}>
                    <Link href={`/portal/tickets/${o.id}`} className="block rounded-lg border border-border-base p-2.5 hover:bg-surface-muted">
                      <span className="block truncate text-sm font-medium">{o.subject}</span>
                      <span className="text-xs text-fg-subtle">
                        {o.code} · {TICKET_STATUS_LABEL[o.status as keyof typeof TICKET_STATUS_LABEL] ?? o.status}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {pedidos.length > 0 && (
            <Card className="p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-fg-subtle">Solicitudes del cliente</h2>
              <ul className="mt-3 space-y-2">
                {pedidos.map((o) => (
                  <li key={o.id} className="rounded-lg border border-border-base p-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{o.product_name}</p>
                        <p className="text-xs text-fg-subtle">
                          {o.code} · {formatQuantity(o.quantity, o.unit)}
                        </p>
                      </div>
                      <Badge className={orderStatusClasses(o.status)}>{ORDER_STATUS_LABEL[o.status]}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}
