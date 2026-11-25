"use client";

import { useActionState, useState, useTransition } from "react";
import {
  confirmarEnrolamientoAction,
  desactivarAction,
  iniciarEnrolamientoAction,
  type EstadoSeguridad,
} from "@/app/actions/seguridad";
import { SubmitButton } from "@/components/forms";
import { Alert, Card } from "@/components/ui";
import { CodigosRespaldo } from "./codigos-respaldo";

const inicial: EstadoSeguridad = {};

interface Props {
  /** La aplicación de autenticación está activa. */
  activo: boolean;
  obligatorio: boolean;
  /** Se puede apagar: no se exige, o le queda una llave de acceso. */
  puedeDesactivar: boolean;
  confirmadoEn: string | null;
  enrolando: boolean;
  secretoLegible: string | null;
  /** El QR ya dibujado en el servidor; aquí solo se inserta. */
  svg: string | null;
}

/** La aplicación de autenticación: activarla con el QR, o apagarla. */
export function PanelCliente(props: Props) {
  const [confirmacion, confirmar] = useActionState(confirmarEnrolamientoAction, inicial);
  const [otro, setOtro] = useState<EstadoSeguridad>({});
  const [pendiente, empezar] = useTransition();

  const lanzar = (accion: () => Promise<EstadoSeguridad>) => () => {
    empezar(async () => setOtro(await accion()));
  };

  // Los códigos recién generados solo existen en esta respuesta: en cuanto se
  // recargue la página no hay forma de volver a verlos.
  const codigos = confirmacion.codigos ?? otro.codigos;
  const error = confirmacion.error ?? otro.error;
  const aviso = confirmacion.aviso ?? otro.aviso;

  return (
    <div className="space-y-6">
      {error && <Alert tone="danger">{error}</Alert>}
      {aviso && !codigos && <Alert tone="success">{aviso}</Alert>}

      {codigos && <CodigosRespaldo codigos={codigos} aviso={aviso} />}

      {props.activo ? (
        <Card className="p-6" data-metodo="aplicacion">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                Aplicación de autenticación activa
              </p>
              <p className="mt-1 text-sm text-fg-muted">Desde el {props.confirmadoEn?.slice(0, 10)}.</p>
            </div>
            {props.puedeDesactivar && (
              <button
                type="button"
                className="btn btn-ghost text-rose-600 dark:text-rose-400"
                disabled={pendiente}
                onClick={lanzar(desactivarAction)}
              >
                Desactivar
              </button>
            )}
          </div>
        </Card>
      ) : props.enrolando ? (
        <Card className="p-6">
          <h3 className="text-base font-bold">1. Escanee el código</h3>
          <p className="mt-1 text-sm text-fg-muted">
            Abra su aplicación de autenticación, elija «añadir cuenta» y apunte
            la cámara.
          </p>

          <div className="mt-4 flex flex-wrap items-start gap-6">
            <div
              className="w-44 shrink-0 rounded-xl bg-white p-3 shadow-sm"
              // El SVG lo genera el servidor a partir de la dirección otpauth;
              // no hay nada del usuario dentro, solo el secreto y el correo.
              dangerouslySetInnerHTML={{ __html: props.svg ?? "" }}
            />
            <div className="min-w-56 flex-1">
              <p className="text-sm text-fg-muted">
                ¿No puede escanear? Elija «introducir clave manualmente» y
                teclee:
              </p>
              <p className="mt-2 break-all rounded-lg border border-border-base bg-bg-elevated px-3 py-2 font-mono text-sm tracking-wider">
                {props.secretoLegible}
              </p>
            </div>
          </div>

          <h3 className="mt-8 text-base font-bold">2. Confirme que funciona</h3>
          <p className="mt-1 text-sm text-fg-muted">
            Escriba el código que muestra la aplicación. Hasta que no coincida,
            la verificación no se activa: así nadie queda fuera de su cuenta
            por haber escaneado mal.
          </p>
          <form action={confirmar} className="mt-4 flex flex-wrap items-end gap-3">
            <div>
              <label className="label" htmlFor="codigo-enrolamiento">
                Código de seis dígitos
              </label>
              <input
                id="codigo-enrolamiento"
                name="codigo"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                className="input w-40 text-center text-xl tracking-[0.3em]"
                placeholder="000000"
              />
            </div>
            <SubmitButton className="btn btn-primary" pendingLabel="Comprobando…">
              Activar verificación
            </SubmitButton>
          </form>
        </Card>
      ) : (
        <Card className="p-6" data-metodo="aplicacion">
          <p className="text-sm text-fg-muted">
            Sin activar. Funciona con Google Authenticator, Microsoft Authenticator, Authy o
            1Password, y sirve también en un teléfono sin conexión.
          </p>
          <button
            type="button"
            className="btn btn-primary mt-4"
            disabled={pendiente}
            onClick={lanzar(iniciarEnrolamientoAction)}
          >
            {pendiente ? "Preparando…" : "Activar la aplicación de autenticación"}
          </button>
        </Card>
      )}
    </div>
  );
}
