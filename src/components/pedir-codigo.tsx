"use client";

import { useActionState } from "react";
import { solicitarCodigoAction, type CodigoState } from "@/app/actions/codigos";
import { SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";

/**
 * Pedir el código de un enlace automático: un botón por canal. El código va
 * siempre al móvil del enlace —aquí solo se elige si por SMS o por WhatsApp—, y
 * la página nunca enseña el número entero.
 */
export function PedirCodigo({
  token,
  tipo,
  canales,
  destino,
}: {
  token: string;
  tipo: "cotizacion" | "seguimiento";
  canales: ("sms" | "whatsapp")[];
  destino: string;
}) {
  const [state, action] = useActionState(solicitarCodigoAction, {} as CodigoState);
  if (!canales.length) {
    return (
      <Alert tone="warn">
        Ahora mismo no podemos enviarle el código automáticamente. Llame a Distrisel y se lo damos.
      </Alert>
    );
  }
  return (
    <div className="space-y-3" data-pedir-codigo>
      <p className="text-sm text-fg-muted">
        Le enviaremos un código de seis cifras a su teléfono terminado en{" "}
        <span className="font-mono font-semibold text-fg">{destino.slice(-2)}</span>.
      </p>
      {state.ok && (
        <div data-codigo-enviado>
          <Alert tone="success">{state.mensaje}</Alert>
        </div>
      )}
      {state.error && (
        <div data-error-envio>
          <Alert tone="danger">{state.error}</Alert>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {canales.map((canal) => (
          <form key={canal} action={action}>
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="tipo" value={tipo} />
            <input type="hidden" name="canal" value={canal} />
            <SubmitButton className={canal === canales[0] ? "btn btn-primary btn-sm" : "btn btn-outline btn-sm"} pendingLabel="Enviando…">
              {state.ok ? "Enviarme otro código" : "Enviarme el código"} por {canal === "whatsapp" ? "WhatsApp" : "SMS"}
            </SubmitButton>
          </form>
        ))}
      </div>
    </div>
  );
}
