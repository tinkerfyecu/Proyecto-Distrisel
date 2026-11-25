import type { Metadata } from "next";
import { EnlacePrivadoShell } from "@/components/enlace-privado-shell";

export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
  // Sin dirección canónica ni tarjeta para compartir: estas páginas no son para enlazar.
  openGraph: null,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <EnlacePrivadoShell>{children}</EnlacePrivadoShell>;
}
