"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";
import { Avatar } from "./ui";
import type { PublicUser } from "@/lib/types";

const NAV = [
  { href: "/productos", label: "Productos" },
  { href: "/servicios", label: "Servicios" },
  { href: "/nosotros", label: "Nosotros" },
  { href: "/preguntas-frecuentes", label: "Preguntas frecuentes" },
  { href: "/contacto", label: "Contacto" },
];

function panelFor(role: PublicUser["role"]) {
  if (role === "admin") return { href: "/admin", label: "Administración" };
  if (role === "employee") return { href: "/portal", label: "Portal interno" };
  return { href: "/cuenta", label: "Mi cuenta" };
}

export function SiteHeader({ user }: { user: PublicUser | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Impide el desplazamiento del fondo mientras el menú móvil está abierto.
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);
  const panel = user ? panelFor(user.role) : null;

  return (
    <header
      className={`sticky top-0 z-50 border-b transition-shadow ${
        scrolled ? "border-border-base shadow-sm" : "border-transparent"
      }`}
      style={{
        backgroundColor: "var(--header-bg)",
        backdropFilter: "saturate(180%) blur(12px)",
      }}
    >
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Link href="/" className="shrink-0" aria-label="Distrisel, ir al inicio">
          <Logo />
        </Link>

        <nav
          className="hidden items-center gap-1 lg:flex"
          aria-label="Navegación principal"
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive(item.href)
                  ? "bg-surface-muted text-fg"
                  : "text-fg-muted hover:bg-surface-muted hover:text-fg"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />

          {user && panel ? (
            <Link
              href={panel.href}
              className="hidden items-center gap-2 rounded-lg border border-border-strong px-2.5 py-1.5 text-sm font-medium transition-colors hover:bg-surface-muted sm:flex"
            >
              <Avatar name={user.name} size="sm" />
              <span className="max-w-[9rem] truncate">{panel.label}</span>
            </Link>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link href="/ingresar" className="btn btn-ghost btn-sm">
                Ingresar
              </Link>
              <Link href="/registro" className="btn btn-primary btn-sm">
                Crear cuenta
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="btn btn-ghost h-9 w-9 !p-0 lg:hidden"
            aria-expanded={open}
            aria-controls="menu-movil"
            aria-label={open ? "Cerrar menú" : "Abrir menú"}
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
              {open ? (
                <path d="M18 6 6 18M6 6l12 12" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <div
          id="menu-movil"
          className="animate-fade-in border-t border-border-base bg-bg-elevated lg:hidden"
        >
          <nav className="container-page flex flex-col py-3" aria-label="Menú">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3 py-3 text-base font-medium ${
                  isActive(item.href)
                    ? "bg-surface-muted text-fg"
                    : "text-fg-muted"
                }`}
              >
                {item.label}
              </Link>
            ))}

            <div className="mt-3 flex flex-col gap-2 border-t border-border-base pt-3">
              {user && panel ? (
                <Link href={panel.href} className="btn btn-primary">
                  {panel.label}
                </Link>
              ) : (
                <>
                  <Link href="/ingresar" className="btn btn-outline">
                    Ingresar
                  </Link>
                  <Link href="/registro" className="btn btn-primary">
                    Crear cuenta
                  </Link>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
