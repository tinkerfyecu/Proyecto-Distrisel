import Link from "next/link";
import { Logo } from "@/components/logo";

/**
 * El marco de las páginas de los enlaces privados. Va fuera del sitio público a
 * propósito: sin la analítica, sin el asistente y sin nada de terceros, para que
 * la dirección —que lleva el token— no salga hacia ninguna parte.
 */
export function EnlacePrivadoShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="border-b border-border-base bg-bg-elevated">
        <div className="container-page flex h-16 items-center justify-between">
          <Link href="/" aria-label="Distrisel, inicio">
            <Logo />
          </Link>
          <span className="text-xs font-medium uppercase tracking-wider text-fg-subtle">Enlace privado</span>
        </div>
      </header>
      <main id="contenido" className="container-page flex-1 py-10 sm:py-14">
        {children}
      </main>
    </div>
  );
}
