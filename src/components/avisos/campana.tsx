"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { marcarLeidasAction } from "@/app/actions/avisos";

interface Reciente {
  id: number;
  evento: string;
  titulo: string;
  cuerpo: string;
  enlace: string | null;
  leida: boolean;
  creada: string;
}

interface Pendiente {
  clave: string;
  texto: string;
  cuenta: number;
  enlace: string;
}

interface Datos {
  sinLeer: number;
  recientes: Reciente[];
  pendientes: Pendiente[];
}

/** Cada cuánto pregunta la campana mientras la pestaña está a la vista. */
const CADA_MS = 30_000;

/**
 * «hace 5 min». Se calcula solo en el navegador —la lista se pide al abrir—,
 * así que no hay hora del servidor que no coincida al hidratar.
 */
function hace(creada: string): string {
  const ms = Date.now() - new Date(creada.replace(" ", "T") + "Z").getTime();
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ayer" : `hace ${d} días`;
}

/**
 * La campana de avisos, arriba a la derecha de los paneles.
 *
 * Arriba, lo que está pendiente ahora mismo —un WhatsApp que nadie atendió,
 * clientes esperando—, que no se «lee»: deja de salir cuando se atiende. Debajo,
 * lo que ha pasado: un cliente respondió, le asignaron un caso, cambió una
 * cotización. Se actualiza sola; la sesión no se renueva por ello (ver la ruta).
 */
export function CampanaAvisos({ inicial, todos }: { inicial: number; todos: string }) {
  const [abierta, setAbierta] = useState(false);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [sinLeer, setSinLeer] = useState(inicial);
  const [, empezar] = useTransition();
  const caja = useRef<HTMLDivElement>(null);
  const parada = useRef(false);

  useEffect(() => setSinLeer(inicial), [inicial]);

  const refrescar = useCallback(async () => {
    if (parada.current) return;
    try {
      const r = await fetch("/api/avisos", { cache: "no-store" });
      if (!r.ok) return;
      const d = (await r.json()) as Datos | { sesion: false };
      // Sesión caducada: deja de preguntar; el aviso de inactividad ya se encarga.
      if ("sesion" in d) {
        parada.current = true;
        return;
      }
      setDatos(d);
      setSinLeer(d.sinLeer);
    } catch {
      // Sin red: lo intentará en la próxima vuelta.
    }
  }, []);

  useEffect(() => {
    const vuelta = setInterval(() => {
      if (document.visibilityState === "visible") void refrescar();
    }, CADA_MS);
    const alVolver = () => {
      if (document.visibilityState === "visible") void refrescar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(vuelta);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [refrescar]);

  useEffect(() => {
    if (!abierta) return;
    void refrescar();
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierta(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAbierta(false);
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [abierta, refrescar]);

  const marcar = (id?: number) => {
    const fd = new FormData();
    if (id) fd.set("id", String(id));
    // Se pinta ya como leído; el servidor lo confirma en la siguiente vuelta.
    setDatos((d) =>
      d ? { ...d, recientes: d.recientes.map((r) => (!id || r.id === id ? { ...r, leida: true } : r)) } : d,
    );
    setSinLeer((n) => (id ? Math.max(0, n - 1) : 0));
    empezar(async () => {
      await marcarLeidasAction(fd);
      await refrescar();
    });
  };

  const pendientes = (datos?.pendientes ?? []).filter((p) => p.cuenta > 0);

  return (
    <div ref={caja} className="relative">
      <button
        type="button"
        onClick={() => setAbierta((v) => !v)}
        className="btn btn-ghost relative h-10 w-10 !p-0"
        aria-label={sinLeer > 0 ? `Avisos: ${sinLeer} sin leer` : "Avisos"}
        aria-expanded={abierta}
        aria-haspopup="dialog"
        data-campana
      >
        <svg
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {sinLeer > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[0.6875rem] font-bold leading-none text-white tabular-nums ring-2 ring-bg-elevated"
            data-sin-leer={sinLeer}
          >
            {sinLeer > 99 ? "99+" : sinLeer}
          </span>
        )}
      </button>

      {abierta && (
        <div
          role="dialog"
          aria-label="Avisos"
          data-campana-panel
          className="animate-fade-up fixed inset-x-3 top-16 z-50 max-h-[min(80vh,36rem)] overflow-y-auto rounded-2xl border border-border-base bg-surface shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[23rem]"
        >
          <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-border-base bg-surface px-4 py-3">
            <p className="text-sm font-bold">Avisos</p>
            {sinLeer > 0 && (
              <button type="button" className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400" onClick={() => marcar()}>
                Marcar todo como leído
              </button>
            )}
          </div>

          {pendientes.length > 0 && (
            <div className="border-b border-border-base px-2 py-2">
              <p className="px-2 pb-1 text-[0.6875rem] font-bold uppercase tracking-wider text-fg-subtle">Pendiente ahora</p>
              <ul>
                {pendientes.map((p) => (
                  <li key={p.clave}>
                    <Link
                      href={p.enlace}
                      onClick={() => setAbierta(false)}
                      className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 text-sm hover:bg-surface-muted"
                      data-pendiente={p.clave}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${p.clave === "whatsapp" ? "bg-emerald-500" : "bg-amber-500"}`}
                          aria-hidden="true"
                        />
                        {p.texto}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                          p.clave === "whatsapp"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        }`}
                      >
                        {p.cuenta}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="px-2 py-2">
            {!datos ? (
              <p className="px-2 py-4 text-sm text-fg-subtle">Cargando…</p>
            ) : datos.recientes.length === 0 ? (
              <p className="px-2 py-4 text-sm text-fg-subtle">Todavía no tiene avisos.</p>
            ) : (
              <ul>
                {datos.recientes.map((r) => {
                  const contenido = (
                    <>
                      <span
                        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${r.leida ? "bg-transparent" : "bg-brand-500"}`}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm ${r.leida ? "text-fg-muted" : "font-semibold"}`}>{r.titulo}</span>
                        {r.cuerpo && <span className="block truncate text-xs text-fg-subtle">{r.cuerpo}</span>}
                        <span className="mt-0.5 block text-[0.6875rem] text-fg-subtle">{hace(r.creada)}</span>
                      </span>
                    </>
                  );
                  return (
                    <li key={r.id} data-aviso-reciente={r.evento} data-leido={r.leida ? "si" : "no"}>
                      {r.enlace ? (
                        <Link
                          href={r.enlace}
                          onClick={() => {
                            if (!r.leida) marcar(r.id);
                            setAbierta(false);
                          }}
                          className="flex gap-2.5 rounded-lg px-2 py-2 hover:bg-surface-muted"
                        >
                          {contenido}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          onClick={() => !r.leida && marcar(r.id)}
                          className="flex w-full gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-surface-muted"
                        >
                          {contenido}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="border-t border-border-base px-4 py-2.5 text-center">
            <Link href={todos} onClick={() => setAbierta(false)} className="text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400">
              Ver todos los avisos
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
