"use client";

import Link from "next/link";
import { useActionState } from "react";
import { solicitarCotizacionAction, type CotizacionState } from "@/app/actions/cotizaciones";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const initial: CotizacionState = {};

export function NuevaCotizacionForm({
  productos,
  productoInicial,
  direccionInicial,
}: {
  productos: { id: number; name: string; unit: string }[];
  productoInicial?: number;
  direccionInicial?: string;
}) {
  const [state, action] = useActionState(solicitarCotizacionAction, initial);
  const err = state.fieldErrors ?? {};

  if (state.ok) {
    return (
      <div data-solicitud-recibida>
        <Alert tone="success" title={`Su solicitud de cotización ${state.code} fue recibida`}>
          Nuestro equipo comercial la revisará y le avisará cuando haya una oferta.
        </Alert>
        <div className="mt-4 flex gap-2">
          <Link href={`/cuenta/cotizaciones/${state.id}`} className="btn btn-primary btn-sm">Ver la cotización</Link>
          <Link href="/cuenta/cotizaciones" className="btn btn-outline btn-sm">Mis cotizaciones</Link>
        </div>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5" data-nueva-cotizacion>
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="productId">Combustible</label>
          <select id="productId" name="productId" className="select" defaultValue={productoInicial ?? productos[0]?.id}>
            {productos.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <FieldError message={err.productId} />
        </div>
        <div>
          <label className="label" htmlFor="cantidad">Volumen (galones)</label>
          <input id="cantidad" name="cantidad" type="number" min="1" step="any" required className="input" aria-invalid={Boolean(err.cantidad)} />
          <FieldError message={err.cantidad} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="direccionEntrega">Punto de entrega</label>
          <input id="direccionEntrega" name="direccionEntrega" required className="input" defaultValue={direccionInicial} aria-invalid={Boolean(err.direccionEntrega)} />
          <FieldError message={err.direccionEntrega} />
        </div>
        <div>
          <label className="label" htmlFor="fechaDeseada">Fecha deseada <span className="font-normal text-fg-subtle">(opcional)</span></label>
          <input id="fechaDeseada" name="fechaDeseada" type="date" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="contactoSitio">Quién recibe <span className="font-normal text-fg-subtle">(opcional)</span></label>
          <input id="contactoSitio" name="contactoSitio" className="input" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="instrucciones">Indicaciones <span className="font-normal text-fg-subtle">(opcional)</span></label>
          <textarea id="instrucciones" name="instrucciones" maxLength={1000} className="textarea" />
        </div>
      </div>
      <SubmitButton pendingLabel="Enviando…">Pedir cotización</SubmitButton>
    </form>
  );
}
