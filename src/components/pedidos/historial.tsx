import { ETAPA_PEDIDO } from "@/lib/cotizaciones/reglas";
import type { EventoPedido } from "@/lib/pedidos/etapas";
import { formatDateTime } from "@/lib/format";

/**
 * El historial de un pedido. El cliente ve las etapas y los motivos; el
 * personal ve además quién hizo cada cambio y las notas internas (vehículo,
 * chofer), que nunca salen hacia el cliente ni hacia el seguimiento.
 */
export function HistorialPedido({ eventos, interno = false }: { eventos: EventoPedido[]; interno?: boolean }) {
  if (!eventos.length) return <p className="text-sm text-fg-subtle">Sin cambios registrados.</p>;
  return (
    <ol className="space-y-2" data-historial-pedido>
      {eventos.map((e) => (
        <li key={e.id} className="rounded-lg border border-border-base px-4 py-2.5 text-sm" data-evento={e.nueva} data-correccion={e.correccion ? "si" : undefined}>
          <p className="flex flex-wrap items-center gap-x-2">
            <span className="font-semibold">
              {e.anterior === e.nueva ? "Nota" : ETAPA_PEDIDO[e.nueva]?.nombre ?? e.nueva}
            </span>
            {e.correccion ? (
              <span className="rounded bg-amber-100 px-1.5 text-xs font-medium text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">corrección</span>
            ) : null}
            <span className="text-xs text-fg-subtle">{formatDateTime(e.creado)}</span>
            {interno && <span className="text-xs text-fg-subtle">· {e.actor_nombre}</span>}
          </p>
          {e.motivo && <p className="mt-1 text-fg-muted">{e.motivo}</p>}
          {interno && e.interno && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">Interno: {e.interno}</p>}
        </li>
      ))}
    </ol>
  );
}
