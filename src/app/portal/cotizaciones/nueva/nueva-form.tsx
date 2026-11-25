"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { crearCotizacionPersonalAction, type CotizacionState } from "@/app/actions/cotizaciones";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const initial: CotizacionState = {};

export function NuevaCotizacionPersonalForm({
  clientes,
  productos,
}: {
  clientes: { id: number; nombre: string }[];
  productos: { id: number; name: string }[];
}) {
  const [state, action] = useActionState(crearCotizacionPersonalAction, initial);
  const [cliente, setCliente] = useState("");
  const err = state.fieldErrors ?? {};

  if (state.ok) {
    return (
      <Alert tone="success" title={`Solicitud ${state.code} registrada`}>
        <Link href={`/portal/cotizaciones/${state.id}`} className="font-semibold underline">Prepararle la oferta</Link>
      </Alert>
    );
  }

  return (
    <form action={action} className="space-y-5">
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      <div>
        <label className="label" htmlFor="customerId">Cliente con cuenta</label>
        <select id="customerId" name="customerId" className="select" value={cliente} onChange={(e) => setCliente(e.target.value)}>
          <option value="">— No tiene cuenta —</option>
          {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <FieldError message={err.customerId} />
      </div>
      {!cliente && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="contactoNombre">Nombre del contacto</label>
            <input id="contactoNombre" name="contactoNombre" className="input" />
            <FieldError message={err.contactoNombre} />
          </div>
          <div>
            <label className="label" htmlFor="contactoCorreo">Correo</label>
            <input id="contactoCorreo" name="contactoCorreo" type="email" className="input" />
            <FieldError message={err.contactoCorreo} />
          </div>
          <div>
            <label className="label" htmlFor="contactoTelefono">Teléfono</label>
            <input id="contactoTelefono" name="contactoTelefono" className="input" />
          </div>
          <div>
            <label className="label" htmlFor="contactoEmpresa">Empresa</label>
            <input id="contactoEmpresa" name="contactoEmpresa" className="input" />
          </div>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="productId">Combustible</label>
          <select id="productId" name="productId" className="select">
            {productos.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="cantidad">Volumen (galones)</label>
          <input id="cantidad" name="cantidad" type="number" min="1" step="any" required className="input" />
          <FieldError message={err.cantidad} />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="direccionEntrega">Punto de entrega</label>
          <input id="direccionEntrega" name="direccionEntrega" required className="input" />
          <FieldError message={err.direccionEntrega} />
        </div>
        <div>
          <label className="label" htmlFor="fechaDeseada">Fecha deseada</label>
          <input id="fechaDeseada" name="fechaDeseada" type="date" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="contactoSitio">Quién recibe</label>
          <input id="contactoSitio" name="contactoSitio" className="input" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="instrucciones">Indicaciones</label>
          <textarea id="instrucciones" name="instrucciones" className="textarea" />
        </div>
      </div>
      <SubmitButton pendingLabel="Registrando…">Registrar solicitud</SubmitButton>
    </form>
  );
}
