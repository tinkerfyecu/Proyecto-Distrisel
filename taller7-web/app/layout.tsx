import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "Distrisel — Comercializadora de Combustible del Ecuador",
  description: "Catálogo y servicios de Distrisel. Versión estática de demostración.",
  robots: { index: false, follow: false },
};

const nav = [
  ["#catalogo", "Productos"], ["#servicios", "Servicios"],
  ["#equipos", "Equipos"], ["#preguntas", "Preguntas frecuentes"], ["#contacto", "Contacto"],
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <header className="sticky top-0 z-50 border-b border-border-base bg-surface">
          <div className="container-page flex flex-wrap items-center justify-between gap-3 py-3">
            <Link href="/" aria-label="Distrisel, inicio"><Logo /></Link>
            <nav aria-label="Navegación principal" className="order-3 flex w-full flex-wrap items-center gap-3 text-sm font-medium text-fg-muted lg:order-none lg:w-auto">
              {nav.map(([href, text]) => <a key={href} href={href} className="hover:text-fg">{text}</a>)}
            </nav>
            <div className="flex items-center gap-2">
              <ThemeToggle />
              <a href="https://www.distrisel.com" className="btn btn-outline btn-sm">Sitio oficial</a>
            </div>
          </div>
          <p className="border-t border-border-base bg-brand-600 px-4 py-2 text-center text-xs font-semibold text-white">Versión 2.0 · Despliegue automático con GitHub Actions y Amazon S3 — no procesa datos ni solicitudes.</p>
        </header>
        <main id="contenido">{children}</main>
        <footer className="border-t border-border-base bg-surface py-8">
          <div className="container-page flex flex-wrap items-center justify-between gap-4 text-sm text-fg-muted">
            <Logo compact />
            <p>Distrisel S.A. · Guayaquil, Ecuador</p>
            <a href="https://www.distrisel.com" className="underline">Ir a la plataforma oficial</a>
          </div>
        </footer>
      </body>
    </html>
  );
}
