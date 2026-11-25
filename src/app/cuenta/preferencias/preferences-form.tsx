"use client";

import { useActionState } from "react";
import {
  savePreferencesAction,
  type AccountState,
} from "@/app/actions/account";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import { SECTORS, type Preferences } from "@/lib/types";

const initial: AccountState = {};

export function PreferencesForm({
  prefs,
  products,
}: {
  prefs: Preferences | null;
  products: { id: number; name: string }[];
}) {
  const [state, action] = useActionState(savePreferencesAction, initial);

  return (
    <form action={action} className="space-y-8">
      {state.ok && (
        <Alert tone="success">Sus preferencias se guardaron correctamente.</Alert>
      )}
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <section>
        <h2 className="text-lg font-bold">Entrega habitual</h2>
        <p className="mb-5 mt-1 text-sm text-fg-muted">
          Estos datos se usan para precargar sus nuevas solicitudes.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label" htmlFor="deliveryAddress">
              Punto de entrega
            </label>
            <input
              id="deliveryAddress"
              name="deliveryAddress"
              className="input"
              defaultValue={prefs?.delivery_address ?? ""}
              placeholder="Planta, muelle o dirección de consumo"
            />
          </div>

          <div>
            <label className="label" htmlFor="city">
              Ciudad
            </label>
            <input
              id="city"
              name="city"
              className="input"
              defaultValue={prefs?.city ?? ""}
              placeholder="Guayaquil"
            />
          </div>

          <div>
            <label className="label" htmlFor="sector">
              Sector
            </label>
            <select
              id="sector"
              name="sector"
              className="select"
              defaultValue={prefs?.sector ?? ""}
            >
              <option value="">Sin especificar</option>
              {SECTORS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label" htmlFor="contactPerson">
              Contacto operativo
            </label>
            <input
              id="contactPerson"
              name="contactPerson"
              className="input"
              defaultValue={prefs?.contact_person ?? ""}
              placeholder="Quién recibe el despacho"
            />
          </div>

          <div>
            <label className="label" htmlFor="contactPhone">
              Teléfono del contacto
            </label>
            <input
              id="contactPhone"
              name="contactPhone"
              className="input"
              defaultValue={prefs?.contact_phone ?? ""}
              placeholder="+593 99 123 4567"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="label" htmlFor="defaultProductId">
              Producto habitual
            </label>
            <select
              id="defaultProductId"
              name="defaultProductId"
              className="select"
              defaultValue={prefs?.default_product_id ?? ""}
            >
              <option value="">Sin preferencia</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      <section className="border-t border-border-base pt-8">
        <h2 className="text-lg font-bold">Notificaciones</h2>
        <p className="mb-5 mt-1 text-sm text-fg-muted">
          Elija qué avisos quiere recibir por correo electrónico.
        </p>

        <div className="space-y-3">
          <Toggle
            name="notifyEmail"
            defaultChecked={prefs ? prefs.notify_email === 1 : true}
            title="Avisos de mis solicitudes y tickets"
            description="Cambios de estado, cotizaciones y respuestas de nuestro equipo."
          />
          <Toggle
            name="notifyPrice"
            defaultChecked={prefs ? prefs.notify_price === 1 : true}
            title="Cambios de precio y disponibilidad"
            description="Le avisamos cuando varían las condiciones de los productos que consume."
          />
          <Toggle
            name="notifyMarketing"
            defaultChecked={prefs ? prefs.notify_marketing === 1 : false}
            title="Novedades comerciales"
            description="Nuevos productos y servicios de Distrisel. Puede desactivarlo cuando quiera."
          />
        </div>
      </section>

      <SubmitButton pendingLabel="Guardando…">Guardar preferencias</SubmitButton>
    </form>
  );
}

function Toggle({
  name,
  title,
  description,
  defaultChecked,
}: {
  name: string;
  title: string;
  description: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-base p-4 transition hover:border-brand-400">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="mt-0.5 h-4 w-4 rounded border-border-strong accent-[var(--color-brand-600)]"
      />
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-fg-muted">
          {description}
        </span>
      </span>
    </label>
  );
}
