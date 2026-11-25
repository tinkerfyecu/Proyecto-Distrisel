"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import {
  opcionesLlaveAction,
  quitarLlaveAction,
  registrarLlaveAction,
  type EstadoSeguridad,
} from "@/app/actions/seguridad";
import { Alert, Card } from "@/components/ui";
import { CodigosRespaldo } from "./codigos-respaldo";

interface Llave {
  id: number;
  nombre: string;
  creada: string;
  usada: string | null;
}

/** El nombre que se propone para la llave, por el equipo desde el que se crea. */
function nombrePropuesto(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Teléfono Android";
  if (/Mac OS X/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Equipo con Windows";
  return "Mi llave de acceso";
}

/**
 * Las llaves de acceso: añadir una (el navegador pide huella, rostro o PIN) y
 * quitar las que ya no se usan.
 */
export function PanelLlaves({
  llaves,
  puedeQuitarUltima,
}: {
  llaves: Llave[];
  /** A quien está obligado y no tiene la aplicación no se le deja sin ninguna. */
  puedeQuitarUltima: boolean;
}) {
  const [estado, setEstado] = useState<EstadoSeguridad>({});
  const [nombre, setNombre] = useState("");
  const [pendiente, empezar] = useTransition();
  // En el servidor se supone que sí: así la primera pintura coincide en los
  // dos lados, y el navegador corrige después si no las admite.
  const soporta = useSyncExternalStore(
    () => () => {},
    () => browserSupportsWebAuthn(),
    () => true,
  );

  const anadir = () =>
    empezar(async () => {
      setEstado({});
      const r = await opcionesLlaveAction();
      if ("error" in r) return setEstado({ error: r.error });
      let respuesta;
      try {
        respuesta = await startRegistration({ optionsJSON: r.opciones });
      } catch (e) {
        // Cancelar el diálogo del sistema no es un fallo de la plataforma: se
        // dice qué pasó sin alarmar.
        const cancelada = (e as Error).name === "NotAllowedError";
        return setEstado({
          error: cancelada
            ? "Se canceló antes de terminar. Vuelva a intentarlo cuando quiera."
            : `El navegador no pudo crear la llave: ${(e as Error).message}`,
        });
      }
      setEstado(await registrarLlaveAction(respuesta, nombre || nombrePropuesto()));
      setNombre("");
    });

  const quitar = (id: number) =>
    empezar(async () => {
      const datos = new FormData();
      datos.set("llaveId", String(id));
      setEstado(await quitarLlaveAction(datos));
    });

  return (
    <div className="space-y-4" data-metodo="llaves">
      {estado.error && <Alert tone="danger">{estado.error}</Alert>}
      {estado.aviso && !estado.codigos && <Alert tone="success">{estado.aviso}</Alert>}
      {estado.codigos && <CodigosRespaldo codigos={estado.codigos} aviso={estado.aviso} />}

      <Card className="p-6">
        {llaves.length > 0 ? (
          <ul className="divide-y divide-[color:var(--border)]" aria-label="Sus llaves de acceso">
            {llaves.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0" data-llave={l.nombre}>
                <div>
                  <p className="font-semibold">{l.nombre}</p>
                  <p className="text-xs text-fg-subtle">
                    Añadida el {l.creada.slice(0, 10)} ·{" "}
                    {l.usada ? `usada por última vez el ${l.usada.slice(0, 10)}` : "aún sin usar"}
                  </p>
                </div>
                {(llaves.length > 1 || puedeQuitarUltima) && (
                  <button
                    type="button"
                    className="btn btn-ghost text-rose-600 dark:text-rose-400"
                    disabled={pendiente}
                    onClick={() => quitar(l.id)}
                  >
                    Quitar
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-fg-muted">
            Sin llaves. Con una, el segundo paso es la huella, el rostro o el PIN de su teléfono o
            su equipo: no hay códigos que copiar, y no sirve en un sitio falso que imite a éste.
          </p>
        )}

        {soporta ? (
          <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-border-base pt-5">
            <div className="min-w-56 flex-1">
              <label className="label" htmlFor="nombre-llave">
                Nombre para reconocerla
              </label>
              <input
                id="nombre-llave"
                className="input"
                value={nombre}
                maxLength={60}
                onChange={(e) => setNombre(e.target.value)}
                placeholder={`por ejemplo, ${nombrePropuesto()}`}
              />
            </div>
            <button type="button" className="btn btn-primary" disabled={pendiente} onClick={anadir}>
              {pendiente ? "Esperando al dispositivo…" : "Añadir llave de acceso"}
            </button>
          </div>
        ) : (
          <p className="mt-4 text-sm text-fg-muted">
            Este navegador no admite llaves de acceso. Pruebe desde el teléfono o con un navegador
            actualizado.
          </p>
        )}
      </Card>
    </div>
  );
}
