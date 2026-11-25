import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // better-sqlite3 is a native addon: keep it external to the server bundle.
  serverExternalPackages: ["better-sqlite3"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // La política de contenido ya lo dice con frame-ancestors; esto es
          // para los navegadores viejos que no la entienden.
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Solo HTTPS durante un año: un navegador que ya visitó el sitio no
          // vuelve a intentar HTTP, que es por donde se intercepta una
          // conexión en una red ajena. Sin includeSubDomains ni preload a
          // propósito: comprometería a otros subdominios del dominio, que
          // pueden no tener HTTPS.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          // Nada de cámara, micrófono, ubicación ni pagos: la plataforma no los
          // usa, y así una página comprometida tampoco puede pedirlos.
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
