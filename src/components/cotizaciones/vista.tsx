import type { ReactNode } from "react";
import { Badge, Card } from "@/components/ui";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  formatPrecioUnitario,
  formatQuantity,
} from "@/lib/format";
import { ESTADO_COTIZACION, aSqlite, vigente } from "@/lib/cotizaciones/reglas";
import { CAMPOS_CAMBIO } from "@/lib/cotizaciones/formulario";
import type { CotizacionFila, Mensaje, Version } from "@/lib/datos/cotizaciones";

/**
 * Lo que ve el cliente de una cotización —en su cuenta o por el enlace privado
 * ya verificado—: el estado, la oferta vigente con su precio, las versiones
 * anteriores y la conversación. Las notas internas del personal no salen.
 */

/** Tipos de mensaje que no ve el cliente: son del trabajo interno de Distrisel. */
export const MENSAJES_INTERNOS = ["nota", "llamada", "retencion"];

export function claseEstado(estado: string): string {
  if (["aceptada", "convertida"].includes(estado)) {
    return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300";
  }
  if (["rechazada", "vencida", "cerrada"].includes(estado)) {
    return "border-border-base bg-surface-muted text-fg-subtle";
  }
  if (["cambios_solicitados", "aceptada_registro", "aceptada_aprobacion", "reabierta"].includes(estado)) {
    return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300";
  }
  return "border-brand-300 bg-brand-50 text-brand-800 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-300";
}

export function EstadoCotizacionBadge({ estado }: { estado: CotizacionFila["estado"] }) {
  return (
    <Badge className={claseEstado(estado)}>
      <span data-estado={estado}>{ESTADO_COTIZACION[estado].nombre}</span>
    </Badge>
  );
}

export function DetalleVersion({ v, ahora = new Date() }: { v: Version; ahora?: Date }) {
  const valida = vigente(v, ahora);
  return (
    <div data-version={v.numero}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-bold">Versión {v.numero}</h3>
        <p className={`text-sm font-medium ${valida ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`} data-vigencia={valida ? "vigente" : "vencida"}>
          {valida ? `Vigente hasta el ${formatDateTime(v.vence_el)}` : `Venció el ${formatDateTime(v.vence_el)}`}
        </p>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <Dato nombre="Combustible">{v.product_name}</Dato>
        <Dato nombre="Volumen">{formatQuantity(v.cantidad, v.unidad)}</Dato>
        <Dato nombre="Precio por unidad"><span data-precio-unitario>{formatPrecioUnitario(v.precio_unitario)}</span></Dato>
        <Dato nombre="Subtotal">{formatMoney(v.subtotal)}</Dato>
        <Dato nombre="Cargo de entrega">{formatMoney(v.cargo_entrega)}</Dato>
        <Dato nombre={`Impuestos (${v.impuesto_porcentaje} %)`}>{formatMoney(v.impuestos)}</Dato>
        <div className="sm:col-span-2 flex items-baseline justify-between border-t border-border-base pt-3">
          <dt className="font-semibold">Total</dt>
          <dd className="text-xl font-bold tabular-nums" data-total>{formatMoney(v.total)}</dd>
        </div>
        {v.condiciones_pago && <Dato nombre="Pago" ancho>{v.condiciones_pago}</Dato>}
        {v.condiciones_entrega && <Dato nombre="Entrega" ancho>{v.condiciones_entrega}</Dato>}
        {v.otras_condiciones && <Dato nombre="Otras condiciones" ancho>{v.otras_condiciones}</Dato>}
        <Dato nombre="Emitida">{formatDateTime(v.emitida_el)}</Dato>
      </dl>
    </div>
  );
}

function Dato({ nombre, children, ancho }: { nombre: string; children: ReactNode; ancho?: boolean }) {
  return (
    <div className={ancho ? "sm:col-span-2" : ""}>
      <dt className="text-xs text-fg-subtle">{nombre}</dt>
      <dd className="mt-0.5 text-fg">{children}</dd>
    </div>
  );
}

const NOMBRE_MENSAJE: Record<string, string> = {
  cambios: "Pidió cambios",
  oferta: "Oferta",
  contraoferta: "Nueva versión",
  rechazo_cambios: "Cambios no aceptados",
  aclaracion: "Pide una aclaración",
  aceptacion: "Aceptación",
  rechazo: "Rechazo",
  cierre: "Cierre",
  reapertura: "Reapertura",
  vencimiento: "Vencimiento",
  pedido: "Pedido",
  vinculo: "Cuenta",
  aprobacion: "Cuenta aprobada",
  revalidacion: "Precio revalidado",
  nota: "Nota interna",
  llamada: "Llamada",
  retencion: "Retención",
};

export function Conversacion({ mensajes, internos = false }: { mensajes: Mensaje[]; internos?: boolean }) {
  const visibles = internos ? mensajes : mensajes.filter((m) => !MENSAJES_INTERNOS.includes(m.tipo));
  if (!visibles.length) return <p className="text-sm text-fg-subtle">Todavía no hay mensajes.</p>;
  return (
    <ol className="space-y-3" data-conversacion>
      {visibles.map((m) => {
        const cambios = m.cambios ? (JSON.parse(m.cambios) as Record<string, string>) : null;
        return (
          <li
            key={m.id}
            data-mensaje={m.tipo}
            className={`rounded-lg border px-4 py-3 text-sm ${
              MENSAJES_INTERNOS.includes(m.tipo)
                ? "border-dashed border-amber-300 bg-amber-50/60 dark:border-amber-500/40 dark:bg-amber-500/5"
                : m.autor_tipo === "personal" || m.autor_tipo === "sistema"
                  ? "border-brand-200 bg-brand-50/60 dark:border-brand-500/30 dark:bg-brand-500/5"
                  : "border-border-base bg-bg-elevated"
            }`}
          >
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-fg-subtle">
              <span className="font-semibold text-fg">{m.autor_nombre}</span>
              <span>· {NOMBRE_MENSAJE[m.tipo] ?? m.tipo}</span>
              {m.version && <span>· versión {m.version}</span>}
              <span>· {formatDateTime(m.creado)}</span>
            </p>
            <p className="mt-1.5 whitespace-pre-line leading-relaxed text-fg-muted">{m.cuerpo}</p>
            {cambios && Object.keys(cambios).length > 0 && (
              <ul className="mt-2 space-y-0.5 text-xs text-fg-muted">
                {Object.entries(cambios).map(([k, v]) => (
                  <li key={k}>
                    <span className="font-medium">{CAMPOS_CAMBIO[k] ?? k}:</span> {v}
                  </li>
                ))}
              </ul>
            )}
            {m.tipo === "cambios" && (
              <p className="mt-2 text-xs font-medium" data-cambio-resuelto={m.resuelto_el ? "si" : "no"}>
                {m.resuelto_el ? `Respondido el ${formatDateTime(m.resuelto_el)}` : "Esperando respuesta de Distrisel"}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Cabecera de la cotización para el cliente: qué pidió y en qué punto está. */
export function ResumenSolicitud({ c }: { c: CotizacionFila }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-bold" data-codigo-cotizacion>{c.code}</span>
        <EstadoCotizacionBadge estado={c.estado} />
      </div>
      <p className="mt-2 text-sm text-fg-muted">{ESTADO_COTIZACION[c.estado].explicacion}</p>
      {c.respuesta_debida_el && c.estado === "cambios_solicitados" && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" data-esperando-distrisel>
          Sus cambios fueron recibidos y esperan una respuesta de Distrisel. No necesita enviar otra
          solicitud. Si es urgente, llámenos.
        </p>
      )}
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-fg-subtle">Pidió</dt>
          <dd>{formatQuantity(c.cantidad, c.unidad)} de {c.product_name}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-subtle">Entrega</dt>
          <dd>{c.direccion_entrega}{c.fecha_deseada ? ` · ${formatDate(c.fecha_deseada)}` : ""}</dd>
        </div>
        <div>
          <dt className="text-xs text-fg-subtle">Solicitada</dt>
          <dd>{formatDateTime(c.creada)}</dd>
        </div>
      </dl>
    </Card>
  );
}

/** ¿La cotización está vencida y sin protección, dentro de su semana? Para avisarlo. */
export function semanaDeRecuperacion(c: CotizacionFila): boolean {
  return c.estado === "vencida" && Boolean(c.borrar_desde && c.borrar_desde > aSqlite(new Date()));
}
