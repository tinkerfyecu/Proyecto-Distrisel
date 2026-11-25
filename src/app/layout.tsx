import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { themeScript } from "@/components/theme-toggle";
import { siteUrl } from "@/lib/site-url";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: "Distrisel — Comercializadora de Combustible del Ecuador",
    template: "%s · Distrisel",
  },
  description:
    "Distrisel S.A. distribuye Diesel, biocombustibles y sus mezclas, gasolinas, crudo reducido y Fuel Oil al sector industrial y naviero del Ecuador, con asesoría técnica, coordinación logística y soporte en línea.",
  keywords: [
    "combustible Ecuador",
    "Diesel 2",
    "Diesel Premium",
    "Fuel Oil",
    "Gasolina Extra con Etanol",
    "diesel naviero",
    "comercializadora de combustible",
    "Guayaquil",
    "sector naviero",
    "combustible industrial",
  ],
  authors: [{ name: "Distrisel S.A." }],
  openGraph: {
    type: "website",
    locale: "es_EC",
    siteName: "Distrisel",
    title: "Distrisel — Comercializadora de Combustible del Ecuador",
    description:
      "Combustible para el sector industrial y naviero nacional del Ecuador. Asesoría técnica, coordinación logística y soporte en línea.",
  },
  twitter: {
    // La imagen la pone sola la convención de archivo (`opengraph-image.jpg`),
    // que Next publica también como `twitter:image`. Aquí solo hace falta pedir
    // la tarjeta grande, que enseña la imagen en vez de una miniatura al lado.
    card: "summary_large_image",
    title: "Distrisel — Comercializadora de Combustible del Ecuador",
    description:
      "Combustible para el sector industrial y naviero nacional del Ecuador.",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f9fc" },
    { media: "(prefers-color-scheme: dark)", color: "#070d1a" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        {/* Aplica el tema guardado antes del primer pintado. */}
        {/* Con el nonce de la respuesta: sin él, la política de contenido
            bloquearía este guion igual que bloquearía uno inyectado. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen antialiased">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-brand-600 focus:px-4 focus:py-2 focus:font-semibold focus:text-white"
        >
          Saltar al contenido
        </a>
        {children}
      </body>
    </html>
  );
}
