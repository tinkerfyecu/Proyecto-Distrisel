"use client";

import { useActionState } from "react";
import { saveSettingsAction, type AdminState } from "@/app/actions/admin";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const initial: AdminState = {};

export function SettingsForm({ settings }: { settings: Record<string, string> }) {
  const [state, action] = useActionState(saveSettingsAction, initial);

  return (
    <form action={action} className="space-y-10">
      {state.ok && (
        <Alert tone="success">
          Los ajustes se guardaron y ya están aplicados en el sitio.
        </Alert>
      )}
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      {/* Identidad */}
      <section>
        <h2 className="text-lg font-bold">Identidad de la empresa</h2>
        <p className="mb-5 mt-1 text-sm text-fg-muted">
          Estos datos aparecen en la cabecera, el pie de página y las fichas de
          contacto.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="company_name" label="Nombre comercial" settings={settings} />
          <Field name="company_legal" label="Razón social" settings={settings} />
          <Field
            name="tagline"
            label="Lema"
            settings={settings}
            className="sm:col-span-2"
          />
        </div>
      </section>

      {/* Contacto */}
      <section className="border-t border-border-base pt-8">
        <h2 className="text-lg font-bold">Datos de contacto</h2>
        <p className="mb-5 mt-1 text-sm text-fg-muted">
          Se muestran en la página de contacto, el pie del sitio y la base de
          conocimiento del asistente.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="address" label="Dirección" settings={settings} />
          <Field name="city" label="Ciudad" settings={settings} />
          <Field name="phone_pbx" label="PBX" settings={settings} />
          <Field name="phone_mobile" label="Celular" settings={settings} />
          <Field name="fax" label="Fax" settings={settings} />
          <Field name="email" label="Correo institucional" settings={settings} />
          <Field name="hours" label="Horario de atención" settings={settings} />
          <Field
            name="support_sla_hours"
            label="Horas de respuesta comprometidas"
            type="number"
            settings={settings}
          />
          <Field name="map_lat" label="Latitud del mapa" settings={settings} />
          <Field name="map_lng" label="Longitud del mapa" settings={settings} />
        </div>
      </section>

      {/* Asistente virtual */}
      <section className="border-t border-border-base pt-8">
        <h2 className="text-lg font-bold">Asistente virtual</h2>
        <p className="mb-5 mt-1 text-sm text-fg-muted">
          El asistente responde con el catálogo y las preguntas frecuentes que
          administre en esta plataforma.
        </p>

        <div className="space-y-4">
          <Field name="chatbot_name" label="Nombre del asistente" settings={settings} />
          <div>
            <label className="label" htmlFor="chatbot_greeting">
              Saludo inicial
            </label>
            <textarea
              id="chatbot_greeting"
              name="chatbot_greeting"
              className="textarea !min-h-[6rem]"
              defaultValue={settings.chatbot_greeting ?? ""}
              maxLength={600}
            />
          </div>
        </div>
      </section>

      <section className="border-t border-border-base pt-8">
        <h2 className="text-lg font-bold">Acceso</h2>
        <div className="mt-5 max-w-sm">
          <label className="label" htmlFor="2fa_plazo_dias">
            Días de margen para activar la verificación en dos pasos
          </label>
          <input
            id="2fa_plazo_dias"
            name="2fa_plazo_dias"
            type="number"
            min={0}
            max={90}
            defaultValue={settings["2fa_plazo_dias"] ?? "7"}
            className="input"
          />
          <p className="mt-2 text-xs text-fg-muted">
            El plazo empieza en el primer ingreso. Durante ese tiempo se puede
            trabajar con un aviso; después, no. Con 0 se exige desde el primer
            momento.
          </p>
        </div>
      </section>

      <section className="border-t border-border-base pt-8">
        <h2 className="text-lg font-bold">Protección de datos</h2>
        <p className="mt-1 text-sm text-fg-muted">
          Aparecen en la política de protección de datos, que la ley pide que digan (LOPDP, art. 12).
        </p>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="delegado_datos">
              Delegado de protección de datos
            </label>
            <input
              id="delegado_datos"
              name="delegado_datos"
              defaultValue={settings.delegado_datos ?? ""}
              placeholder="Nombre, correo y teléfono, si lo hay"
              className="input"
              maxLength={300}
            />
            <p className="mt-2 text-xs text-fg-muted">
              Obligatorio en los casos del art. 48. Vacío, la política dice que lo atiende la empresa.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="alojamiento_datos">
              Dónde se alojan los datos
            </label>
            <input
              id="alojamiento_datos"
              name="alojamiento_datos"
              defaultValue={settings.alojamiento_datos ?? ""}
              placeholder="Proveedor y país del servidor"
              className="input"
              maxLength={300}
            />
            <p className="mt-2 text-xs text-fg-muted">
              Si el servidor está fuera del Ecuador es una transferencia internacional (arts. 55 a 60).
            </p>
          </div>
        </div>
      </section>

      {/* Cotizaciones */}
      <section className="border-t border-border-base pt-8" data-ajustes-cotizaciones>
        <h2 className="text-lg font-bold">Cotizaciones y seguimiento</h2>
        <p className="mb-5 mt-1 text-sm text-fg-muted">
          Las cotizaciones sin venta se borran siete días naturales después de vencer: ese plazo es
          una promesa de la política de datos y no se cambia aquí.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="cotizacion_dias_validez" label="Validez por defecto de una oferta (días)" type="number" settings={settings} />
          <Field name="cotizacion_horas_respuesta" label="Horas para responder antes de que sea crítica" type="number" settings={settings} />
          <Field name="enlace_cotizacion_dias" label="Días que vale un enlace privado de cotización" type="number" settings={settings} />
          <Field name="seguimiento_dias_tras_entrega" label="Días de seguimiento tras la entrega" type="number" settings={settings} />
          <Field name="codigo_minutos" label="Minutos que vale un código por SMS o WhatsApp (3 a 30)" type="number" settings={settings} />
        </div>
        <div className="mt-4">
          <Toggle
            name="seguimiento_pin_obligatorio"
            checked={settings.seguimiento_pin_obligatorio !== "0"}
            title="Código obligatorio en los enlaces de seguimiento"
            description="Recomendado. Sin él, quien cree un enlace puede elegir compartirlo sin código: cualquiera que lo tenga verá la etapa del despacho (nunca precios)."
          />
        </div>
      </section>

      {/* Interruptores */}
      <section className="border-t border-border-base pt-8">
        <h2 className="text-lg font-bold">Funcionalidades</h2>
        <div className="mt-5 space-y-3">
          <Toggle
            name="chatbot_enabled"
            checked={settings.chatbot_enabled === "1"}
            title="Asistente virtual activo"
            description="Muestra el widget de chat en el sitio público."
          />
          <Toggle
            name="registration_open"
            checked={settings.registration_open === "1"}
            title="Registro de clientes abierto"
            description="Permite que nuevas empresas soliciten una cuenta desde la web."
          />
          <Toggle
            name="2fa_clientes"
            checked={settings["2fa_obligatorio"]?.includes("customer") ?? false}
            title="Exigir verificación en dos pasos también a los clientes"
            description="El personal la tiene obligatoria siempre. Los clientes pueden activarla por su cuenta desde su pantalla de seguridad; con esto se les exige."
          />
          <Toggle
            name="mesa_ia"
            checked={settings.mesa_ia === "1"}
            title="Borradores con IA en los tickets"
            description="Añade «Redactar con IA» y «Mejorar redacción» al responder un ticket. El texto del caso se envía a Google (Gemini), en Estados Unidos, sin nombres, correos ni números de identificación; la política de datos lo dice mientras esté activo. Las respuestas sugeridas a partir de casos anteriores funcionan siempre, sin IA y sin enviar nada fuera. Necesita la clave de IA."
          />
          <Toggle
            name="maintenance_mode"
            checked={settings.maintenance_mode === "1"}
            title="Modo mantenimiento"
            description="Marca internamente que la plataforma está en mantenimiento."
          />
        </div>
      </section>

      <SubmitButton pendingLabel="Guardando…">Guardar ajustes</SubmitButton>
    </form>
  );
}

function Field({
  name,
  label,
  settings,
  type = "text",
  className = "",
}: {
  name: string;
  label: string;
  settings: Record<string, string>;
  type?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        className="input"
        defaultValue={settings[name] ?? ""}
      />
    </div>
  );
}

function Toggle({
  name,
  title,
  description,
  checked,
}: {
  name: string;
  title: string;
  description: string;
  checked: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-base p-4 transition hover:border-brand-400">
      <input
        type="checkbox"
        name={name}
        defaultChecked={checked}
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
