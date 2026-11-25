"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Reloj de inactividad del lado del navegador.
 *
 * El corte de verdad lo hace el servidor —el middleware mira la marca del vale
 * firmado—, pero sin esto la persona se queda mirando una página que ya está
 * muerta y solo se entera cuando intenta guardar algo. Aquí se avisa antes y
 * se lleva a la pantalla de acceso cuando el plazo vence.
 */

const EVENTOS = ["pointerdown", "keydown", "scroll", "wheel", "touchstart"] as const;

/** Antelación del aviso. */
const AVISO_SEGUNDOS = 120;

/**
 * No se avisa al servidor más seguido que esto, aunque haya mucha actividad.
 * Va atado a la ventana por el mismo motivo que `REFRESCO_MINIMO_SEGUNDOS`:
 * un latido cada minuto llega tarde si la ventana dura un minuto.
 */
const latidoCada = (ventana: number) => Math.max(10, Math.min(60, Math.floor(ventana / 4)));

export function AvisoInactividad({ segundos }: { segundos: number }) {
  const ultimaActividad = useRef(Date.now());
  const ultimoLatido = useRef(Date.now());
  const [restante, setRestante] = useState<number | null>(null);

  const marcarActividad = useCallback(() => {
    const ahora = Date.now();
    ultimaActividad.current = ahora;

    // Se avisa al servidor de tanto en tanto para que renueve la cookie: si no,
    // una jornada entera escribiendo en un formulario caducaría igual.
    if (ahora - ultimoLatido.current >= latidoCada(segundos) * 1000) {
      ultimoLatido.current = ahora;
      void fetch("/sesion/latido", { method: "POST", cache: "no-store" }).catch(() => {
        // Sin red no hay nada que hacer; el servidor decidirá al volver.
      });
    }
  }, [segundos]);

  useEffect(() => {
    for (const evento of EVENTOS) {
      window.addEventListener(evento, marcarActividad, { passive: true });
    }

    const reloj = window.setInterval(() => {
      const inactivo = Math.floor((Date.now() - ultimaActividad.current) / 1000);
      const quedan = segundos - inactivo;

      if (quedan <= 0) {
        window.location.href = "/ingresar?caducada=inactividad";
        return;
      }
      setRestante(quedan <= AVISO_SEGUNDOS ? quedan : null);
    }, 1000);

    return () => {
      for (const evento of EVENTOS) {
        window.removeEventListener(evento, marcarActividad);
      }
      window.clearInterval(reloj);
    };
  }, [segundos, marcarActividad]);

  if (restante === null) return null;

  const minutos = Math.floor(restante / 60);
  const resto = restante % 60;

  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      data-aviso-inactividad
      className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-xl border border-amber-400 bg-bg-elevated p-4 shadow-lg sm:inset-x-auto sm:right-6"
    >
      <p className="text-sm font-semibold">Su sesión está por cerrarse</p>
      <p className="mt-1 text-sm text-fg-muted">
        Por seguridad se cerrará en{" "}
        <span data-cuenta-atras className="font-mono font-semibold">
          {minutos}:{String(resto).padStart(2, "0")}
        </span>{" "}
        si no hay actividad.
      </p>
      <button
        type="button"
        className="btn btn-primary mt-3 w-full"
        onClick={marcarActividad}
      >
        Seguir trabajando
      </button>
    </div>
  );
}
