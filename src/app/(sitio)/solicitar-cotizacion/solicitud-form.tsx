"use client";

import Link from "next/link";
import { useActionState } from "react";
import { solicitarCotizacionPublicaAction } from "@/app/actions/cotizacion-publica";
import type { CotizacionState } from "@/app/actions/cotizaciones";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const initial: CotizacionState = {};

export function SolicitudPublicaForm({
  productos,
  productoInicial,
  codigosAutomaticos,
}: {
  productos: { id: number; name: string; unit: string }[];
  productoInicial?: number;
  /** Si el código le llega solo al móvil, o se lo da el ejecutivo por teléfono. */
  codigosAutomaticos: boolean;
}) {
  const [state, action] = useActionState(solicitarCotizacionPublicaAction, initial);
  const err = state.fieldErrors ?? {};

  if (state.ok) {
    return (
      <div data-solicitud-recibida>
        <Alert tone="success" title={`Su solicitud de cotización ${state.code} fue recibida`}>
          Nuestro equipo comercial la revisará y le avisará al correo indicado cuando haya una
          oferta. Guarde el código: es la referencia de su solicitud.
        </Alert>
        <p className="mt-4 text-sm text-fg-muted">
          ¿Va a comprar con regularidad?{" "}
          <Link href="/registro" className="font-semibold text-brand-600 underline dark:text-brand-400">
            Cree su cuenta de cliente
          </Link>{" "}
          y gestione sus cotizaciones desde ahí.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5" data-solicitud-publica>
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-bold">Lo que necesita</legend>
        <div>
          <label className="label" htmlFor="productId">Combustible</label>
          <select id="productId" name="productId" className="select" defaultValue={productoInicial ?? productos[0]?.id} required>
            {productos.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <FieldError message={err.productId} />
        </div>
        <div>
          <label className="label" htmlFor="cantidad">Volumen (galones)</label>
          <input id="cantidad" name="cantidad" type="number" min="1" step="any" required className="input" placeholder="2000" aria-invalid={Boolean(err.cantidad)} />
          <FieldError message={err.cantidad} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="direccionEntrega">Punto de entrega</label>
          <input id="direccionEntrega" name="direccionEntrega" required className="input" placeholder="Dirección, planta o muelle" aria-invalid={Boolean(err.direccionEntrega)} />
          <FieldError message={err.direccionEntrega} />
        </div>
        <div>
          <label className="label" htmlFor="fechaDeseada">Fecha deseada <span className="font-normal text-fg-subtle">(opcional)</span></label>
          <input id="fechaDeseada" name="fechaDeseada" type="date" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="contactoSitio">Quién recibe en el sitio <span className="font-normal text-fg-subtle">(opcional)</span></label>
          <input id="contactoSitio" name="contactoSitio" className="input" placeholder="Nombre y teléfono" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="instrucciones">Indicaciones <span className="font-normal text-fg-subtle">(opcional)</span></label>
          <textarea id="instrucciones" name="instrucciones" maxLength={1000} className="textarea" placeholder="Horarios de recepción, accesos, frecuencia de compra…" />
        </div>
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-bold">Sus datos</legend>
        <div>
          <label className="label" htmlFor="nombre">Nombre completo</label>
          <input id="nombre" name="nombre" required autoComplete="name" className="input" aria-invalid={Boolean(err.nombre)} />
          <FieldError message={err.nombre} />
        </div>
        <div>
          <label className="label" htmlFor="correo">Correo electrónico</label>
          <input id="correo" name="correo" type="email" required autoComplete="email" className="input" placeholder="nombre@empresa.com" aria-invalid={Boolean(err.correo)} />
          <FieldError message={err.correo} />
        </div>
        <div>
          <label className="label" htmlFor="telefono">
            {codigosAutomaticos ? "Teléfono móvil" : "Teléfono"} <span className="font-normal text-fg-subtle">(recomendado)</span>
          </label>
          <input id="telefono" name="telefono" autoComplete="tel" inputMode="tel" className="input" placeholder={codigosAutomaticos ? "099 123 4567" : "+593 99 123 4567"} />
          <p className="mt-1 text-xs text-fg-subtle" data-ayuda-telefono={codigosAutomaticos ? "automatico" : "manual"}>
            {codigosAutomaticos
              ? "Ahí le llega, por SMS o WhatsApp, el código para abrir su cotización: quien vea el correo sin su teléfono no ve el precio. Sin móvil, se lo da su ejecutivo por teléfono."
              : "Por teléfono le damos el código para abrir su cotización. Si no puede recibir llamadas, indíquelo en las indicaciones y le ofreceremos otra forma."}
          </p>
        </div>
        <div>
          <label className="label" htmlFor="canal">Prefiere que le contactemos por</label>
          <select id="canal" name="canal" className="select" defaultValue="telefono">
            <option value="telefono">Teléfono</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="correo">Correo</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="empresa">Empresa <span className="font-normal text-fg-subtle">(opcional)</span></label>
          <input id="empresa" name="empresa" autoComplete="organization" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="ruc">RUC <span className="font-normal text-fg-subtle">(opcional)</span></label>
          <input id="ruc" name="ruc" inputMode="numeric" className="input" aria-invalid={Boolean(err.ruc)} />
          <FieldError message={err.ruc} />
        </div>
      </fieldset>

      {/* Campo trampa contra envíos automatizados: oculto para las personas. */}
      <div aria-hidden="true" className="hidden">
        <label htmlFor="website">No complete este campo</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>

      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" name="aceptaPolitica" value="1" className="mt-1" required />
        <span className="text-fg-muted">
          Autorizo a Distrisel S.A. a usar estos datos para preparar la cotización y avisarme de su
          estado, según su{" "}
          <Link href="/politica-de-datos" target="_blank" className="font-semibold text-brand-600 underline dark:text-brand-400">
            política de protección de datos
          </Link>
          .
        </span>
      </label>
      <FieldError message={err.aceptaPolitica} />

      <SubmitButton className="btn btn-primary w-full sm:w-auto" pendingLabel="Enviando…">
        Solicitar cotización
      </SubmitButton>
    </form>
  );
}
