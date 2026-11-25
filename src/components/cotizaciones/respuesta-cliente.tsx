"use client";

import { useActionState, useRef, useState } from "react";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import {
  formatDateTime,
  formatMoney,
  formatPrecioUnitario,
  formatQuantity,
} from "@/lib/format";
import type { EstadoAccion } from "./form-accion";

type Accion = (previo: EstadoAccion, datos: FormData) => Promise<EstadoAccion>;

export interface OfertaParaAceptar {
  numero: number;
  product_name: string;
  cantidad: number;
  unidad: string;
  precio_unitario: number;
  total: number;
  vence_el: string;
  condiciones_pago: string;
  condiciones_entrega: string;
}

/**
 * Lo que el cliente —con cuenta, o el visitante verificado— puede hacer con la
 * oferta: aceptarla, pedir cambios o rechazarla. La misma pieza para los dos;
 * cambian las acciones del servidor y el campo que identifica la cotización.
 *
 * Aceptar pasa por una confirmación con el resumen de lo que se acepta, y la
 * versión viaja en el formulario: si entretanto Distrisel emitió otra, el
 * servidor se niega en vez de aceptar algo distinto de lo que se leyó.
 */
export function RespuestaCliente({
  code,
  ocultos,
  oferta,
  puede,
  cambiosAbiertos,
  condicion,
  aceptar,
  pedirCambios,
  rechazar,
}: {
  code: string;
  ocultos: Record<string, string>;
  oferta: OfertaParaAceptar | null;
  puede: { aceptar: boolean; pedirCambios: boolean; rechazar: boolean };
  cambiosAbiertos: number;
  /** Si aceptar será condicional, por qué. */
  condicion: string | null;
  aceptar: Accion;
  pedirCambios: Accion;
  rechazar: Accion;
}) {
  const [abierto, setAbierto] = useState<"cambios" | "rechazo" | null>(null);
  const dialogo = useRef<HTMLDialogElement>(null);
  const [estadoAceptar, accionAceptar] = useActionState(aceptar, {});
  const [estadoCambios, accionCambios] = useActionState(pedirCambios, {});
  const [estadoRechazo, accionRechazo] = useActionState(rechazar, {});

  const campos = Object.entries(ocultos).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
  const errores = (e: EstadoAccion) =>
    [e.error, ...(e.fieldErrors ? Object.values(e.fieldErrors) : [])].filter(Boolean).join(" ");

  if (!puede.aceptar && !puede.pedirCambios && !puede.rechazar) return null;

  return (
    <div className="space-y-4" data-respuesta-cliente>
      {estadoAceptar.ok && (
        <Alert tone="success" title="Aceptación registrada">
          Aceptar no crea el pedido: Distrisel lo prepara y se lo confirma.
        </Alert>
      )}
      {estadoCambios.ok && (
        <Alert tone="success" title="Cambios enviados">
          Sus cambios fueron recibidos y esperan una respuesta de Distrisel. No necesita enviar otra
          solicitud.
        </Alert>
      )}
      {estadoRechazo.ok && <Alert tone="info">Registramos que rechazó la oferta.</Alert>}
      {errores(estadoAceptar) && !dialogo.current?.open && (
        <div data-error-accion><Alert tone="danger">{errores(estadoAceptar)}</Alert></div>
      )}

      <div className="flex flex-wrap gap-2">
        {puede.aceptar && oferta && (
          <button type="button" className="btn btn-primary" onClick={() => dialogo.current?.showModal()}>
            Aceptar la versión {oferta.numero}
          </button>
        )}
        {puede.pedirCambios && (
          <button type="button" className="btn btn-outline" onClick={() => setAbierto(abierto === "cambios" ? null : "cambios")}>
            Pedir cambios
          </button>
        )}
        {puede.rechazar && (
          <button type="button" className="btn btn-ghost text-red-600 dark:text-red-400" onClick={() => setAbierto(abierto === "rechazo" ? null : "rechazo")}>
            Rechazar
          </button>
        )}
      </div>

      {abierto === "cambios" && (
        <form action={accionCambios} className="card space-y-3 p-5" data-form-cambios>
          {campos}
          <p className="text-sm text-fg-muted">
            Escriba qué quiere cambiar. Los campos de abajo son opcionales: rellene solo los que cambian.
          </p>
          {errores(estadoCambios) && <div data-error-accion><Alert tone="danger">{errores(estadoCambios)}</Alert></div>}
          <div>
            <label className="label" htmlFor="cuerpo">Qué necesita y por qué</label>
            <textarea id="cuerpo" name="cuerpo" required minLength={10} maxLength={2000} className="textarea" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="cambioCantidad">Volumen</label>
              <input id="cambioCantidad" name="cambioCantidad" className="input" placeholder="p. ej. 3000 galones" />
            </div>
            <div>
              <label className="label" htmlFor="cambioFecha">Fecha de entrega</label>
              <input id="cambioFecha" name="cambioFecha" className="input" placeholder="p. ej. el lunes 24" />
            </div>
            <div>
              <label className="label" htmlFor="cambioDireccion">Punto de entrega</label>
              <input id="cambioDireccion" name="cambioDireccion" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="cambioPrecio">Precio que esperaba</label>
              <input id="cambioPrecio" name="cambioPrecio" className="input" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="cambioCondiciones">Condiciones de pago o de entrega</label>
              <input id="cambioCondiciones" name="cambioCondiciones" className="input" />
            </div>
          </div>
          <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Enviando…">Enviar cambios</SubmitButton>
        </form>
      )}

      {abierto === "rechazo" && (
        <form action={accionRechazo} className="card space-y-3 p-5" data-form-rechazo>
          {campos}
          {errores(estadoRechazo) && <div data-error-accion><Alert tone="danger">{errores(estadoRechazo)}</Alert></div>}
          <div>
            <label className="label" htmlFor="motivoRechazo">Motivo <span className="font-normal text-fg-subtle">(opcional)</span></label>
            <textarea id="motivoRechazo" name="motivo" maxLength={1000} className="textarea" />
          </div>
          <SubmitButton className="btn btn-sm border border-red-300 text-red-700 dark:border-red-500/40 dark:text-red-300" pendingLabel="Enviando…">
            Rechazar la oferta
          </SubmitButton>
        </form>
      )}

      {puede.aceptar && oferta && (
        <dialog ref={dialogo} className="card m-auto w-[min(32rem,calc(100vw-2rem))] p-0 backdrop:bg-black/50" data-confirmar-aceptacion>
          <form action={accionAceptar} className="space-y-4 p-6">
            {campos}
            <input type="hidden" name="version" value={oferta.numero} />
            <h2 className="text-lg font-bold">¿Acepta esta oferta?</h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <dt className="text-fg-subtle">Cotización</dt><dd className="font-mono">{code} · versión {oferta.numero}</dd>
              <dt className="text-fg-subtle">Combustible</dt><dd>{oferta.product_name}</dd>
              <dt className="text-fg-subtle">Volumen</dt><dd>{formatQuantity(oferta.cantidad, oferta.unidad)}</dd>
              <dt className="text-fg-subtle">Precio por unidad</dt><dd>{formatPrecioUnitario(oferta.precio_unitario)}</dd>
              <dt className="text-fg-subtle">Total</dt><dd className="font-bold">{formatMoney(oferta.total)}</dd>
              <dt className="text-fg-subtle">Vigente hasta</dt><dd>{formatDateTime(oferta.vence_el)}</dd>
              {oferta.condiciones_pago && (<><dt className="text-fg-subtle">Pago</dt><dd>{oferta.condiciones_pago}</dd></>)}
              {oferta.condiciones_entrega && (<><dt className="text-fg-subtle">Entrega</dt><dd>{oferta.condiciones_entrega}</dd></>)}
            </dl>
            <p className="text-sm text-fg-muted">
              Aceptar <strong>no crea un pedido</strong>: Distrisel lo prepara aparte y se lo confirma.
              {condicion && <> {condicion}</>}
            </p>
            {cambiosAbiertos > 0 && (
              <label className="flex items-start gap-2.5 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
                <input type="checkbox" name="cerrarCambios" value="1" className="mt-1" required data-cerrar-cambios />
                <span>Tengo un pedido de cambios sin responder. Al aceptar esta versión, ese pedido se cierra.</span>
              </label>
            )}
            {errores(estadoAceptar) && <div data-error-accion><Alert tone="danger">{errores(estadoAceptar)}</Alert></div>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => dialogo.current?.close()}>
                Volver
              </button>
              <SubmitButton className="btn btn-primary" pendingLabel="Registrando…">
                Confirmar aceptación
              </SubmitButton>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}
