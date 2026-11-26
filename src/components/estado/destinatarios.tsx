"use client";

import { useActionState } from "react";
import {
  actualizarDestinatarioAction,
  borrarDestinatarioAction,
  crearDestinatarioAction,
  enviarPruebaAction,
  type AdminState,
} from "@/app/actions/admin";
import type { Destinatario } from "@/lib/estado/cola-alertas";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const inicial: AdminState = {};

/** Alta de quien recibe los avisos. Correo, móvil o los dos. */
export function NuevoDestinatario() {
  const [estado, accion] = useActionState(crearDestinatarioAction, inicial);
  return (
    <form action={accion} className="grid gap-3 sm:grid-cols-2" data-nuevo-destinatario>
      <div>
        <label className="label" htmlFor="dest-nombre">Nombre</label>
        <input id="dest-nombre" name="nombre" className="input" required maxLength={80} autoComplete="off" />
        <FieldError message={estado.fieldErrors?.nombre} />
      </div>
      <div>
        <label className="label" htmlFor="dest-correo">Correo</label>
        <input id="dest-correo" name="correo" type="email" className="input" maxLength={160} autoComplete="off" />
        <FieldError message={estado.fieldErrors?.correo} />
      </div>
      <div>
        <label className="label" htmlFor="dest-telefono">Móvil para WhatsApp</label>
        <input id="dest-telefono" name="telefono" type="tel" className="input" maxLength={40} autoComplete="off" placeholder="09…" />
        <FieldError message={estado.fieldErrors?.telefono} />
      </div>
      <label className="flex items-center gap-2 self-end pb-2 text-sm">
        <input type="checkbox" name="degradados" className="h-4 w-4 rounded border-border-strong accent-[var(--color-brand-600)]" />
        También cuando algo va degradado, no solo caído
      </label>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="consiente" className="mt-0.5 h-4 w-4 rounded border-border-strong accent-[var(--color-brand-600)]" />
        <span>Esta persona aceptó recibir estos avisos por WhatsApp. <span className="text-fg-subtle">Sin su consentimiento, WhatsApp no deja escribirle: los avisos le llegan solo por correo.</span></span>
      </label>
      {estado.error && <div className="sm:col-span-2"><Alert tone="danger">{estado.error}</Alert></div>}
      {estado.ok && <div className="sm:col-span-2"><Alert tone="success">Añadido. Puede mandarle un aviso de prueba.</Alert></div>}
      <div className="sm:col-span-2">
        <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Guardando…">Añadir destinatario</SubmitButton>
      </div>
    </form>
  );
}

const PREFERENCIAS = [
  ["activo", "Activo"],
  ["por_correo", "Por correo"],
  ["por_whatsapp", "Por WhatsApp"],
  ["caidas", "Caídas"],
  ["degradados", "Degradados"],
  ["recuperaciones", "Recuperaciones"],
] as const;

/** Las preferencias de uno. Se vuelve a montar con lo guardado (`key`) tras cada envío. */
export function FilaDestinatario({ d }: { d: Destinatario }) {
  const clave = PREFERENCIAS.map(([k]) => d[k]).join("");
  return (
    <li className="border-b border-border-base py-4 last:border-0" data-destinatario={d.nombre}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">{d.nombre}</p>
        <p className="text-xs text-fg-muted">{[d.correo, d.telefono].filter(Boolean).join(" · ")}</p>
      </div>
      <form key={clave} action={actualizarDestinatarioAction} className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <input type="hidden" name="id" value={d.id} />
        {PREFERENCIAS.map(([k, texto]) => {
          const sinCanal = (k === "por_correo" && !d.correo) || (k === "por_whatsapp" && (!d.telefono || !d.whatsapp_consentido_el));
          return (
            <label key={k} className={`flex items-center gap-1.5 ${sinCanal ? "opacity-50" : ""}`}>
              <input type="checkbox" name={k} className="h-4 w-4 rounded border-border-strong accent-[var(--color-brand-600)]" defaultChecked={Boolean(d[k])} disabled={sinCanal} />
              {texto}
            </label>
          );
        })}
        <SubmitButton className="btn btn-outline btn-sm" pendingLabel="Guardando…">Guardar</SubmitButton>
      </form>
      <form action={borrarDestinatarioAction} className="mt-2">
        <input type="hidden" name="id" value={d.id} />
        <button type="submit" className="text-xs font-medium text-red-700 hover:underline dark:text-red-300">Quitar</button>
      </form>
    </li>
  );
}

export function EnviarPrueba({ hayCanal }: { hayCanal: boolean }) {
  const [estado, accion] = useActionState(enviarPruebaAction, inicial);
  return (
    <form action={accion} className="space-y-2" data-enviar-prueba>
      <SubmitButton className="btn btn-outline btn-sm" pendingLabel="Enviando…">Enviar un aviso de prueba</SubmitButton>
      {!hayCanal && <p className="text-xs text-fg-subtle">Sin ningún canal configurado no saldrá nada.</p>}
      {estado.error && <Alert tone={estado.ok ? "warn" : "danger"}>{estado.error}</Alert>}
      {estado.ok && !estado.error && <Alert tone="success">Enviado a todos los destinatarios activos.</Alert>}
    </form>
  );
}
