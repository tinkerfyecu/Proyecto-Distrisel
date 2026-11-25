import type { Metadata } from "next";
import { exigirCambioContrasena, requireRole } from "@/lib/auth";
import { cotizacionesQueEsperanAlCliente, customerStats, sinLeer } from "@/lib/data";
import { mantenerSiToca } from "@/lib/cotizaciones/mantenimiento";
import { DashboardShell, type NavItem } from "@/components/dashboard/shell";
import { INACTIVIDAD_SEGUNDOS } from "@/lib/session";

export const metadata: Metadata = {
  title: { default: "Mi cuenta", template: "%s · Mi cuenta · Distrisel" },
  robots: { index: false, follow: false },
};

export default async function CuentaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireRole("customer");
  await exigirCambioContrasena(user);
  // El paso del tiempo (vencer, borrar) se aplica al abrir el panel, una vez
  // por minuto como mucho: así lo que se ve ya está al día.
  mantenerSiToca();
  const stats = customerStats(user.id, user.empresa_id);

  const nav: NavItem[] = [
    { href: "/cuenta", label: "Resumen", icon: "panel", exact: true },
    {
      href: "/cuenta/cotizaciones",
      label: "Cotizaciones",
      icon: "negocio",
      badge: cotizacionesQueEsperanAlCliente(user),
    },
    {
      href: "/cuenta/pedidos",
      label: "Solicitudes",
      icon: "pedidos",
      badge: stats.activeOrders,
    },
    {
      href: "/cuenta/tickets",
      label: "Soporte",
      icon: "tickets",
      badge: stats.openTickets,
    },
    { href: "/cuenta/notificaciones", label: "Avisos", icon: "mensajes", badge: sinLeer(user.id) },
    { href: "/cuenta/preferencias", label: "Preferencias", icon: "preferencias" },
    { href: "/cuenta/perfil", label: "Mi perfil", icon: "perfil" },
    { href: "/cuenta/seguridad", label: "Seguridad", icon: "seguridad" },
    { href: "/cuenta/datos", label: "Mis datos", icon: "auditoria" },
  ];

  return (
    <DashboardShell
      user={user}
      areaLabel="Portal de clientes"
      nav={nav}
      inactividadSegundos={INACTIVIDAD_SEGUNDOS}
      campana={{ sinLeer: sinLeer(user.id), todos: "/cuenta/notificaciones" }}
    >
      {children}
    </DashboardShell>
  );
}
