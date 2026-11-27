"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Avatar } from "@/components/ui";
import { AvisoInactividad } from "@/components/aviso-inactividad";
import { CampanaAvisos } from "@/components/avisos/campana";
import { Icon, type IconName } from "./icons";
import { logoutAction } from "@/app/actions/auth";
import { ROLE_LABEL, type PublicUser } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  badge?: number;
  /** Coincidencia exacta: para el enlace raíz de cada panel. */
  exact?: boolean;
  /** Encabezado bajo el que va; las entradas de un grupo van seguidas. */
  grupo?: string;
}

/**
 * Estructura compartida por los tres paneles (cliente, empleado y
 * administración): barra lateral fija en escritorio, cajón deslizante en móvil.
 */
export function DashboardShell({
  user,
  areaLabel,
  nav,
  inactividadSegundos,
  avisoSegundoFactor,
  campana,
  children,
}: {
  user: PublicUser;
  areaLabel: string;
  nav: NavItem[];
  /** Ventana de inactividad; la fija el servidor y solo se pinta la cuenta atrás. */
  inactividadSegundos: number;
  /** Recordatorio del segundo factor mientras quede plazo; null si no toca. */
  avisoSegundoFactor?: { destino: string; dias: number } | null;
  /** Avisos sin leer al pintar, y la página con todos. La campana se actualiza sola después. */
  campana?: { sinLeer: number; todos: string };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  // Se compara solo la ruta: «Tickets» del administrador lleva un filtro en la
  // dirección (`?filtro=sin-asignar`) y, comparándola entera, no se marcaba nunca.
  const isActive = (item: NavItem) => {
    const ruta = item.href.split("?")[0];
    return item.exact ? pathname === ruta : pathname === ruta || pathname.startsWith(`${ruta}/`);
  };

  const navList = (
    <nav className="flex flex-1 flex-col gap-1" aria-label={areaLabel}>
      {nav.map((item, i) => {
        const active = isActive(item);
        const abreGrupo = item.grupo && item.grupo !== nav[i - 1]?.grupo;
        return (
          <Fragment key={item.href}>
          {abreGrupo && (
            <p
              className={`px-3 pb-1 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-fg-subtle ${i > 0 ? "pt-3" : ""}`}
              data-grupo-menu
            >
              {item.grupo}
            </p>
          )}
          <Link
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              active
                ? "bg-brand-600 text-white"
                : "text-fg-muted hover:bg-surface-muted hover:text-fg"
            }`}
          >
            <Icon name={item.icon} />
            <span className="flex-1 truncate">{item.label}</span>
            {item.badge != null && item.badge > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[0.6875rem] font-bold tabular-nums ${
                  active ? "bg-white/20 text-white" : "bg-brand-500/15 text-brand-600 dark:text-brand-300"
                }`}
              >
                {item.badge > 99 ? "99+" : item.badge}
              </span>
            )}
          </Link>
          </Fragment>
        );
      })}
    </nav>
  );

  const footer = (
    <div className="border-t border-border-base pt-4">
      <Link
        href="/"
        className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg"
      >
        <Icon name="sitio" />
        Ver el sitio público
      </Link>
      <form action={logoutAction}>
        <button
          type="submit"
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-fg-muted transition-colors hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-[1.15rem] w-[1.15rem]"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
          </svg>
          Cerrar sesión
        </button>
      </form>
    </div>
  );

  const identity = (
    <div className="flex items-center gap-3 rounded-xl border border-border-base bg-surface-muted p-3">
      <Avatar name={user.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{user.name}</p>
        <p className="truncate text-xs text-fg-subtle">
          {ROLE_LABEL[user.role]}
          {user.company ? ` · ${user.company}` : ""}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:flex">
      {/* Barra lateral en escritorio */}
      {/* Con su propio desplazamiento: el menú de administración ya no cabe en una
          pantalla de portátil, y sin él «Cerrar sesión» quedaba fuera de alcance. */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r border-border-base bg-bg-elevated px-4 py-5 lg:flex">
        <Link href="/" aria-label="Distrisel, ir al inicio">
          <Logo compact />
        </Link>
        <p className="px-1 text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-fg-subtle">
          {areaLabel}
        </p>
        {navList}
        {identity}
        {footer}
      </aside>

      {/* Cajón en móvil */}
      {open && (
        <>
          <div
            className="animate-fade-in fixed inset-0 z-50 bg-slate-950/50 lg:hidden"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <aside className="animate-fade-in fixed inset-y-0 left-0 z-50 flex w-72 flex-col gap-4 overflow-y-auto border-r border-border-base bg-bg-elevated px-4 py-5 lg:hidden">
            <div className="flex items-center justify-between">
              <Logo compact />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="btn btn-ghost h-9 w-9 !p-0"
                aria-label="Cerrar menú"
              >
                <svg
                  className="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <p className="px-1 text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-fg-subtle">
              {areaLabel}
            </p>
            {navList}
            {identity}
            {footer}
          </aside>
        </>
      )}

      <div className="min-w-0 flex-1">
        {/* Barra superior en móvil */}
        <header className="sticky top-0 z-40 flex h-16 items-center gap-3 border-b border-border-base bg-bg-elevated px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="btn btn-ghost h-10 w-10 !p-0"
            aria-label="Abrir menú"
          >
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
          <Logo compact />
          <div className="ml-auto flex items-center gap-1">
            {campana && <CampanaAvisos inicial={campana.sinLeer} todos={campana.todos} />}
            <ThemeToggle />
          </div>
        </header>

        {/* Barra superior en escritorio */}
        <div className="sticky top-0 z-30 hidden h-16 items-center justify-end gap-2 border-b border-border-base bg-bg-elevated px-6 lg:flex">
          {campana && <CampanaAvisos inicial={campana.sinLeer} todos={campana.todos} />}
          <ThemeToggle />
        </div>

        {avisoSegundoFactor && (
          <div
            data-aviso-2fa
            className="border-b border-amber-300 bg-amber-50 px-4 py-3 text-sm sm:px-6 lg:px-8 dark:border-amber-500/40 dark:bg-amber-500/10"
          >
            <span className="font-semibold">
              Le {avisoSegundoFactor.dias === 1 ? "queda 1 día" : `quedan ${avisoSegundoFactor.dias} días`}
            </span>{" "}
            para activar la verificación en dos pasos. Pasado el plazo no podrá
            seguir trabajando sin ella.{" "}
            <Link
              href={avisoSegundoFactor.destino}
              className="font-semibold underline"
            >
              Activarla ahora
            </Link>
          </div>
        )}

        <main id="contenido" className="px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
          {children}
        </main>

        <AvisoInactividad segundos={inactividadSegundos} />
      </div>
    </div>
  );
}
