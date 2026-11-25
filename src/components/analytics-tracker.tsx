"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CLAVE_SIN_MEDICION } from "@/lib/privacidad";

/**
 * Mide la audiencia del sitio público.
 *
 * Sin cookies: la visita se agrupa con un identificador guardado en el
 * `sessionStorage` de la pestaña, que desaparece al cerrarla. Lo único que
 * viaja al servidor es la ruta, el referente y cuánto duró la lectura; la
 * clasificación por dispositivo y procedencia se hace allí.
 */

const CLAVE_VISITA = "distrisel.visita";
const RUTA = "/api/analitica";

function idVisita(): string {
  try {
    const guardado = sessionStorage.getItem(CLAVE_VISITA);
    if (guardado) return guardado;
    const nuevo = crypto.randomUUID();
    sessionStorage.setItem(CLAVE_VISITA, nuevo);
    return nuevo;
  } catch {
    // Navegación privada o almacenamiento bloqueado: la visita no se agrupa
    // entre páginas, pero se sigue contando.
    return crypto.randomUUID();
  }
}

/** `sendBeacon` sobrevive a que la página se cierre; `fetch` no siempre. */
function enviar(carga: Record<string, unknown>): void {
  const cuerpo = JSON.stringify(carga);
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon(RUTA, new Blob([cuerpo], { type: "application/json" }));
      return;
    }
  } catch {
    /* cae al fetch de abajo */
  }
  void fetch(RUTA, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: cuerpo,
    keepalive: true,
  }).catch(() => {});
}

/**
 * La medición de visitas se apoya en el interés legítimo (LOPDP, art. 9): no
 * guarda la dirección IP ni nada que identifique a la persona. Aun así, quien
 * se opone (art. 16) deja de ser medido: por la señal de su navegador —Do Not
 * Track o Global Privacy Control— o con el interruptor de la política de datos.
 */
function sinMedicion(): boolean {
  if (navigator.doNotTrack === "1") return true;
  if ((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl) return true;
  try {
    return localStorage.getItem(CLAVE_SIN_MEDICION) === "1";
  } catch {
    return false;
  }
}

export function AnalyticsTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const campana = searchParams.has("utm_source");

  // El identificador de la vista y el cronómetro viven en refs: cambiarlos no
  // debe repintar nada.
  const vistaActual = useRef<{ id: string; desde: number } | null>(null);
  const enviadoHasta = useRef(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (sinMedicion()) return;

    const viewId = crypto.randomUUID();
    vistaActual.current = { id: viewId, desde: Date.now() };
    enviadoHasta.current = 0;

    enviar({
      tipo: "vista",
      viewId,
      visitId: idVisita(),
      path: pathname,
      referrer: document.referrer || undefined,
      campana,
    });

    /**
     * `crecimientoMinimo` evita repetir el aviso por cada parpadeo de la
     * pestaña, pero al abandonar la página de verdad se manda lo que haya:
     * una visita de medio segundo también es un dato —es justo la que rebota—
     * y descartarla inflaría el tiempo medio.
     */
    const reportarDuracion = (crecimientoMinimo: number) => {
      const v = vistaActual.current;
      if (!v) return;
      const ms = Date.now() - v.desde;
      if (ms <= enviadoHasta.current || ms - enviadoHasta.current < crecimientoMinimo) return;
      enviadoHasta.current = ms;
      enviar({ tipo: "duracion", viewId: v.id, ms });
    };

    const alOcultar = () => {
      if (document.visibilityState === "hidden") reportarDuracion(1000);
    };
    const alSalir = () => reportarDuracion(0);

    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", alSalir);

    return () => {
      reportarDuracion(0);
      document.removeEventListener("visibilitychange", alOcultar);
      window.removeEventListener("pagehide", alSalir);
      vistaActual.current = null;
    };
  }, [pathname, campana]);

  return null;
}
