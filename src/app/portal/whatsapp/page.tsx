import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth";
import { claimTicketAction } from "@/app/actions/tickets";
import { vincularContactoAction } from "@/app/actions/whatsapp";
import { conversacionesWhatsapp, cuentasPorMovil, resumenWhatsapp, type FiltroBandeja } from "@/lib/datos/whatsapp";
import { configuracionWhatsapp } from "@/lib/whatsapp/config";
import { NOMBRE_ENTREGA } from "@/lib/whatsapp/estados";
import { formatDateTime } from "@/lib/format";
import { TICKET_STATUS_LABEL, type TicketStatus } from "@/lib/types";
import { Alert, Badge, EmptyState, PageHeader } from "@/components/ui";
import { IconoWhatsapp } from "@/components/mesa/hilo";

export const metadata: Metadata = { title: "WhatsApp" };
export const dynamic = "force-dynamic";

const FILTROS: { clave: FiltroBandeja; texto: string }[] = [
  { clave: "sin-atender", texto: "Sin atender" },
  { clave: "mios", texto: "Míos" },
  { clave: "sin-asignar", texto: "Sin asignar" },
  { clave: "ventana", texto: "Ventana abierta" },
  { clave: "todos", texto: "Todos" },
];

/**
 * La bandeja de WhatsApp: una fila por número, con su caso. Las conversaciones
 * son los tickets de siempre —con su historial, sus notas internas, quién lo
 * lleva y el estado de cada mensaje—; aquí se ve de un vistazo a quién atender,
 * cuánto le queda a la ventana de 24 horas y si un número es de un cliente.
 */
export default async function BandejaWhatsapp({ searchParams }: { searchParams: Promise<{ filtro?: string }> }) {
  const [user, sp] = await Promise.all([requireStaff(), searchParams]);
  const filtro = (FILTROS.find((f) => f.clave === sp.filtro)?.clave ?? "sin-atender") as FiltroBandeja;
  const cfg = configuracionWhatsapp();
  const filas = conversacionesWhatsapp(filtro, user.id);
  const cuentas = cuentasPorMovil();
  const resumen = resumenWhatsapp();

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="WhatsApp"
        description="Las conversaciones de WhatsApp con su caso: quién escribió, quién lo lleva y si su mensaje llegó."
      />

      {!cfg.habilitado ? (
        <Alert tone="info" title="WhatsApp no está activado en la plataforma">
          Los WhatsApp que se registraron siguen aquí, y se puede responder desde el teléfono del ejecutivo con
          «Abrir en WhatsApp». Para recibirlos y responderlos desde la plataforma hay que activarlo en el servidor
          (WHATSAPP_ENABLED).
        </Alert>
      ) : cfg.modo === "prueba" ? (
        <Alert tone="warn" title="Modo de prueba">
          Solo se escribe a los {cfg.pruebas.length} número{cfg.pruebas.length === 1 ? "" : "s"} de prueba configurados.
          Con los demás, la plataforma recibe pero no responde por WhatsApp.
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-2" data-filtros-whatsapp>
        {FILTROS.map((f) => (
          <Link
            key={f.clave}
            href={`/portal/whatsapp?filtro=${f.clave}`}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
              filtro === f.clave ? "bg-brand-600 text-white" : "border border-border-base text-fg-muted hover:bg-surface-muted hover:text-fg"
            }`}
          >
            {f.texto}
          </Link>
        ))}
        <span className="ml-auto text-xs text-fg-subtle" data-resumen-whatsapp>
          {resumen.pendientes} por enviar · {resumen.inciertos} sin confirmar · {resumen.fallidos24h} no entregados hoy
        </span>
      </div>

      {filas.length === 0 ? (
        <EmptyState
          title={filtro === "sin-atender" ? "Nadie espera respuesta por WhatsApp" : "Ninguna conversación aquí"}
          description="Cuando un cliente escriba al WhatsApp de Distrisel, su conversación aparecerá aquí y en la cola de tickets."
        />
      ) : (
        <ul className="space-y-3">
          {filas.map((c) => {
            const esperando = c.ultimo_rol === "customer" || c.ultimo_rol === "visitor";
            const sugeridas = c.user_id ? [] : (cuentas.get(c.telefono) ?? []);
            return (
              <li key={c.contacto_id} className="card p-4" data-conversacion={c.telefono}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      <IconoWhatsapp className="h-4 w-4 text-emerald-600" />
                      {c.cuenta_nombre ?? c.nombre_perfil ?? c.telefono}
                      <span className="text-sm font-normal text-fg-subtle">{c.telefono}</span>
                      {c.user_id ? (
                        <Badge className="border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-200">
                          Cliente{c.cuenta_empresa ? ` · ${c.cuenta_empresa}` : ""}
                        </Badge>
                      ) : null}
                      {c.baja_el && (
                        <Badge className="border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300" >
                          Pidió no recibir WhatsApp
                        </Badge>
                      )}
                    </p>
                    {c.ultimo_texto && (
                      <p className="mt-1 line-clamp-2 text-sm text-fg-muted">
                        {esperando ? "" : "Distrisel: "}
                        {c.ultimo_texto}
                      </p>
                    )}
                    <p className="mt-1 text-xs text-fg-subtle">
                      {c.ultimo_el ? formatDateTime(c.ultimo_el) : ""}
                      {c.ventana_abierta ? " · ventana de 24 h abierta" : " · ventana cerrada: solo desde el teléfono"}
                      {!esperando && c.ultima_entrega ? ` · ${NOMBRE_ENTREGA[c.ultima_entrega]}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {esperando && c.status && !["resuelto", "cerrado"].includes(c.status) && (
                      <Badge className="border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300">
                        Espera respuesta
                      </Badge>
                    )}
                    {c.status && <Badge>{TICKET_STATUS_LABEL[c.status as TicketStatus] ?? c.status}</Badge>}
                    <span className="text-xs text-fg-muted">{c.responsable ? `Lo lleva ${c.responsable}` : "Sin asignar"}</span>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {c.ticket_id && (
                    <Link href={`/portal/tickets/${c.ticket_id}`} className="btn btn-primary btn-sm" data-abrir-caso>
                      Abrir {c.code}
                    </Link>
                  )}
                  {c.ticket_id && !c.assigned_to && c.status && !["resuelto", "cerrado"].includes(c.status) && (
                    <form action={claimTicketAction}>
                      <input type="hidden" name="ticketId" value={c.ticket_id} />
                      <button type="submit" className="btn btn-outline btn-sm" data-tomar>Tomarlo</button>
                    </form>
                  )}
                  {sugeridas.map((s) => (
                    <form key={s.id} action={vincularContactoAction} className="flex items-center gap-2">
                      <input type="hidden" name="contactoId" value={c.contacto_id} />
                      <input type="hidden" name="userId" value={s.id} />
                      <span className="text-xs text-fg-muted">Es el móvil de la cuenta de {s.name}{s.company ? ` (${s.company})` : ""}.</span>
                      <button type="submit" className="btn btn-outline btn-sm" data-vincular={s.id}>Unir a su cuenta</button>
                    </form>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
