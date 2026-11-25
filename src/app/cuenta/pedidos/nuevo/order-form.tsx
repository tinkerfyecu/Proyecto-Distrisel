"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createOrderAction, type OrderState } from "@/app/actions/orders";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import { formatDate, formatQuantity, unitPlural } from "@/lib/format";
import { ORDER_STATUS_LABEL, type OrderStatus } from "@/lib/types";

/** `intento` cuenta las respuestas: cada una vuelve a montar el formulario. */
const initial: OrderState & { intento?: number } = {};

export interface ProductOption {
  id: number;
  name: string;
  unit: string;
  minOrder: number;
  tagline: string;
}

export function OrderForm({
  products,
  defaultProductId,
  defaultAddress,
}: {
  products: ProductOption[];
  defaultProductId?: number;
  defaultAddress?: string;
}) {
  const [productId, setProductId] = useState<number>(
    defaultProductId ?? products[0]?.id ?? 0,
  );
  // Tras cada respuesta, React vacía el formulario y deja el producto en el
  // de por defecto, mientras el botón de confirmar decía otro: el servidor
  // veía un producto distinto del confirmado y volvía a preguntar. Ahora el
  // formulario se monta de nuevo con lo que se envió.
  const [state, action] = useActionState(
    async (previo: OrderState & { intento?: number }, datos: FormData) => {
      setProductId(Number(datos.get("productId")));
      const respuesta = await createOrderAction(previo, datos);
      return { ...respuesta, intento: (previo.intento ?? 0) + 1 };
    },
    initial,
  );

  const selected = products.find((p) => p.id === productId);
  const err = state.fieldErrors ?? {};
  // Al volver con un aviso, React vacía el formulario. Se rellena con lo que se
  // había escrito: pedir que lo tecleen otra vez para confirmar sería absurdo.
  const v = state.valores ?? {};

  if (state.ok) {
    return (
      <Alert tone="success" title={`Solicitud ${state.code} registrada`}>
        <p>
          Nuestro equipo comercial revisará su solicitud y le enviará la
          cotización con las condiciones aplicables.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/cuenta/pedidos" className="btn btn-primary btn-sm">
            Ver mis solicitudes
          </Link>
          <Link href="/cuenta/pedidos/nuevo" className="btn btn-outline btn-sm">
            Crear otra
          </Link>
        </div>
      </Alert>
    );
  }

  return (
    <form key={state.intento ?? 0} action={action} className="space-y-5">
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      {state.parecidas && state.parecidas.length > 0 && (
        <div data-parecidas>
          <Alert tone="warn" title="Puede que esto ya esté pedido">
            <p>
              {state.parecidas.length === 1
                ? "Hay una solicitud en curso del mismo producto, con una entrega cercana:"
                : "Hay solicitudes en curso del mismo producto, con entregas cercanas:"}
            </p>
            <ul className="mt-2 space-y-1">
              {state.parecidas.map((o) => (
                <li key={o.code}>
                  <span className="font-mono text-xs font-semibold">{o.code}</span> ·{" "}
                  {o.propia ? "pedida por usted" : `pedida por ${o.quien}`} ·{" "}
                  {formatQuantity(o.cantidad, o.unidad)}
                  {o.entrega ? ` · entrega ${formatDate(o.entrega)}` : " · sin fecha"} ·{" "}
                  {ORDER_STATUS_LABEL[o.estado as OrderStatus]}
                </li>
              ))}
            </ul>
            <p className="mt-2">
              Si es otro despacho y no la misma necesidad, envíela igualmente.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {/* El botón dice qué se confirmó: producto y fecha. Si alguien cambia
                  cualquiera de los dos antes de pulsarlo, el servidor vuelve a mirar. */}
              <button
                type="submit"
                name="confirmarParecida"
                value={`${v.productId}|${v.deliveryDate ?? ""}`}
                className="btn btn-primary btn-sm"
              >
                Enviar de todos modos
              </button>
              <Link href="/cuenta/pedidos" className="btn btn-outline btn-sm">
                Ver las solicitudes
              </Link>
            </div>
          </Alert>
        </div>
      )}

      <div>
        <label className="label" htmlFor="productId">
          Producto
        </label>
        <select
          id="productId"
          name="productId"
          className="select"
          defaultValue={productId}
          onChange={(e) => setProductId(Number(e.target.value))}
          required
        >
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {selected && (
          <p className="mt-1.5 text-xs text-fg-subtle">{selected.tagline}</p>
        )}
        <FieldError message={err.productId} />
      </div>

      <div>
        <label className="label" htmlFor="quantity">
          Volumen requerido
        </label>
        <div className="flex gap-2">
          <input
            id="quantity"
            name="quantity"
            type="number"
            min={selected?.minOrder ?? 1}
            step="1"
            required
            className="input"
            defaultValue={v.quantity}
            placeholder={String(selected?.minOrder ?? 1000)}
            aria-invalid={Boolean(err.quantity)}
          />
          <span className="grid shrink-0 place-items-center rounded-lg border border-border-strong bg-surface-muted px-4 text-sm font-medium text-fg-muted">
            {unitPlural(selected?.unit ?? "galón")}
          </span>
        </div>
        {selected && (
          <p className="mt-1.5 text-xs text-fg-subtle">
            Volumen mínimo referencial:{" "}
            {formatQuantity(selected.minOrder, selected.unit)}.
          </p>
        )}
        <FieldError message={err.quantity} />
      </div>

      <div>
        <label className="label" htmlFor="deliveryAddress">
          Punto de entrega
        </label>
        <input
          id="deliveryAddress"
          name="deliveryAddress"
          required
          className="input"
          defaultValue={v.deliveryAddress ?? defaultAddress}
          placeholder="Planta, muelle o dirección de consumo"
          aria-invalid={Boolean(err.deliveryAddress)}
        />
        <FieldError message={err.deliveryAddress} />
      </div>

      <div>
        <label className="label" htmlFor="deliveryDate">
          Fecha deseada{" "}
          <span className="font-normal text-fg-subtle">(opcional)</span>
        </label>
        <input
          id="deliveryDate"
          name="deliveryDate"
          type="date"
          className="input"
          defaultValue={v.deliveryDate}
        />
        <p className="mt-1.5 text-xs text-fg-subtle">
          La fecha se confirma según disponibilidad y programación logística.
        </p>
      </div>

      <div>
        <label className="label" htmlFor="notes">
          Observaciones{" "}
          <span className="font-normal text-fg-subtle">(opcional)</span>
        </label>
        <textarea
          id="notes"
          name="notes"
          className="textarea"
          maxLength={1000}
          defaultValue={v.notes}
          placeholder="Nombre de la nave, número de tanque, requisitos de precalentamiento, contacto en sitio…"
        />
      </div>

      <div className="flex flex-wrap gap-3">
        <SubmitButton pendingLabel="Enviando solicitud…">
          Enviar solicitud
        </SubmitButton>
        <Link href="/cuenta/pedidos" className="btn btn-outline">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
