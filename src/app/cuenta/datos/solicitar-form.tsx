"use client";

import { useActionState } from "react";
import { solicitarDerechoAction, type PrivacidadState } from "@/app/actions/privacidad";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

const inicial: PrivacidadState = {};

export function SolicitarDerecho({
  opciones,
  dias,
}: {
  opciones: { valor: string; etiqueta: string }[];
  dias: number;
}) {
  const [estado, accion] = useActionState(solicitarDerechoAction, inicial);
  return (
    <form action={accion} className="space-y-4" data-solicitar-derecho>
      {estado.ok && (
        <Alert tone="success" title="Solicitud registrada">
          La atenderemos en un plazo máximo de {dias} días. Verá aquí abajo cuándo vence y la
          respuesta.
        </Alert>
      )}
      {estado.error && <Alert tone="danger">{estado.error}</Alert>}
      <div>
        <label className="label" htmlFor="tipo-derecho">
          Qué quiere hacer
        </label>
        <select id="tipo-derecho" name="tipo" className="select" defaultValue="" required>
          <option value="" disabled>
            Elija un derecho…
          </option>
          {opciones.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.etiqueta}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="detalle-derecho">
          Detalle <span className="font-normal text-fg-subtle">(opcional, salvo para corregir un dato)</span>
        </label>
        <textarea id="detalle-derecho" name="detalle" className="textarea" maxLength={2000} />
        <FieldError message={estado.fieldErrors?.detalle} />
      </div>
      <SubmitButton pendingLabel="Enviando…">Enviar solicitud</SubmitButton>
    </form>
  );
}
