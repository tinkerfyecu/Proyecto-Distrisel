"use client";

import { useActionState } from "react";
import { updateOrderAction, type OrderState } from "@/app/actions/orders";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import { ETAPA_PEDIDO, precioEditable, type EtapaPedido } from "@/lib/cotizaciones/reglas";
import type { PublicUser } from "@/lib/types";

const initial: OrderState = {};

const ETAPAS = Object.keys(ETAPA_PEDIDO) as EtapaPedido[];

/**
 * Gestión de un pedido: etapa, precio y responsable.
 *
 * El precio solo se edita antes de confirmar; después queda fijado. Un precio
 * nuevo espera la aprobación del cliente salvo que se registre aquí que ya la
 * dio por otro canal. Pasar a una etapa anterior, o fuera del camino normal, es
 * una corrección: el servidor pide el motivo y lo deja en el historial.
 */
export function OrderControls({
  orderId,
  etapa,
  quotedTotal,
  precioAprobado,
  assignedTo,
  staff,
}: {
  orderId: number;
  etapa: EtapaPedido;
  quotedTotal: number | null;
  precioAprobado: boolean;
  assignedTo: number | null;
  staff: PublicUser[];
}) {
  const [state, action] = useActionState(updateOrderAction, initial);
  const editable = precioEditable(etapa);

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="orderId" value={orderId} />
      {/* La etapa con la que se pintó el formulario: si el selector no se tocó,
          el servidor no cambia la etapa. Sin esto, poner un precio (que pasa el
          pedido a «Cambios por aprobar») y reenviar la etapa vieja lo devolvía
          al instante a donde estaba. */}
      <input type="hidden" name="etapaAnterior" value={etapa} />

      {state.ok && <Alert tone="success">Pedido actualizado.</Alert>}
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor={`etapa-${orderId}`}>
            Etapa
          </label>
          <select id={`etapa-${orderId}`} name="etapa" className="select" defaultValue={etapa}>
            {ETAPAS.map((e) => (
              <option key={e} value={e}>
                {ETAPA_PEDIDO[e].nombre}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="label" htmlFor={`quoted-${orderId}`}>
            Total cotizado (USD)
          </label>
          {editable ? (
            <input
              id={`quoted-${orderId}`}
              name="quotedTotal"
              type="number"
              min="0"
              step="0.01"
              className="input"
              defaultValue={quotedTotal ?? ""}
              placeholder="Sin cotizar"
            />
          ) : (
            <input
              id={`quoted-${orderId}`}
              type="text"
              className="input"
              value={quotedTotal != null ? `${quotedTotal} · fijado` : "Sin precio"}
              disabled
              title="El precio queda fijado al confirmar el pedido"
            />
          )}
        </div>

        <div>
          <label className="label" htmlFor={`assigned-${orderId}`}>
            Responsable
          </label>
          <select
            id={`assigned-${orderId}`}
            name="assignedTo"
            className="select"
            defaultValue={assignedTo ?? 0}
          >
            <option value={0}>Sin asignar</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor={`interno-${orderId}`}>
            Nota interna <span className="font-normal text-fg-subtle">(vehículo, chofer)</span>
          </label>
          <input
            id={`interno-${orderId}`}
            name="interno"
            className="input"
            maxLength={500}
            title="Solo la ve el personal: no sale ni al cliente ni al seguimiento"
          />
        </div>
        <div>
          <label className="label" htmlFor={`motivo-${orderId}`}>
            Motivo <span className="font-normal text-fg-subtle">(obligatorio en una corrección)</span>
          </label>
          <input
            id={`motivo-${orderId}`}
            name="motivo"
            className="input"
            maxLength={500}
            placeholder="Por qué se corrige, o una nota para el historial"
          />
        </div>
        {editable && !precioAprobado && (
          <div>
            <label className="label" htmlFor={`aprobado-${orderId}`}>
              El cliente aprobó el precio
            </label>
            <select id={`aprobado-${orderId}`} name="aprobadoPor" className="select" defaultValue="">
              <option value="">Todavía no</option>
              <option value="telefono">Por teléfono</option>
              <option value="whatsapp">Por WhatsApp</option>
              <option value="correo">Por correo</option>
              <option value="visita">En una visita</option>
            </select>
          </div>
        )}
      </div>

      <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Guardando…">
        Guardar
      </SubmitButton>
    </form>
  );
}
