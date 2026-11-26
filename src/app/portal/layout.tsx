import type { Metadata } from "next";
import {
  avisoSegundoFactor,
  exigirCambioContrasena,
  exigirSegundoFactor,
  requireStaff,
} from "@/lib/auth";
import { contarCola, pendientesMesa, sinLeer, staffStats } from "@/lib/data";
import { mantenerSiToca } from "@/lib/cotizaciones/mantenimiento";
import { DashboardShell, type NavItem } from "@/components/dashboard/shell";
import { INACTIVIDAD_SEGUNDOS } from "@/lib/session";

export const metadata: Metadata = {
  title: { default: "Portal interno", template: "%s · Portal · Distrisel" },
  robots: { index: false, follow: false },
};

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireStaff();
  await exigirCambioContrasena(user);
  await exigirSegundoFactor(user);
  const aviso = avisoSegundoFactor(user);
  mantenerSiToca();
  const stats = staffStats(user.id);

  const nav: NavItem[] = [
    { href: "/portal", label: "Mi jornada", icon: "panel", exact: true },
    {
      href: "/portal/tickets",
      label: "Tickets",
      icon: "tickets",
      badge: stats.assignedOpen + stats.unassigned,
    },
    // Quien escribió por WhatsApp y espera: la ventana de 24 horas corre.
    { href: "/portal/whatsapp", label: "WhatsApp", icon: "mensajes", badge: pendientesMesa(user.id).whatsappSinAtender },
    {
      href: "/portal/cotizaciones",
      label: "Cotizaciones",
      icon: "negocio",
      badge: contarCola("esperando_distrisel"),
    },
    {
      href: "/portal/pedidos",
      label: "Solicitudes",
      icon: "pedidos",
      badge: stats.ordersToQuote,
    },
    { href: "/portal/respuestas", label: "Respuestas", icon: "ayuda" },
    { href: "/portal/notificaciones", label: "Avisos", icon: "mensajes", badge: sinLeer(user.id) },
    { href: "/portal/clientes", label: "Clientes", icon: "usuarios" },
    { href: "/portal/seguridad", label: "Seguridad", icon: "seguridad" },
  ];

  return (
    <DashboardShell
      user={user}
      areaLabel="Portal interno"
      nav={nav}
      inactividadSegundos={INACTIVIDAD_SEGUNDOS}
      avisoSegundoFactor={aviso}
      campana={{ sinLeer: sinLeer(user.id), todos: "/portal/notificaciones" }}
    >
      {children}
    </DashboardShell>
  );
}
