import type { Metadata } from "next";
import {
  avisoSegundoFactor,
  exigirCambioContrasena,
  exigirSegundoFactor,
  requireRole,
} from "@/lib/auth";
import {
  adminStats,
  cuentaArranque,
  hayAdministradorPropio,
  pedidosPendientes,
  purgarSiToca,
  solicitudesDerechosPendientes,
} from "@/lib/data";
import { AvisoArranque } from "@/components/dashboard/aviso-arranque";
import { DashboardShell, type NavItem } from "@/components/dashboard/shell";
import { INACTIVIDAD_SEGUNDOS } from "@/lib/session";

export const metadata: Metadata = {
  title: { default: "Administración", template: "%s · Administración" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireRole("admin");
  await exigirCambioContrasena(user);
  await exigirSegundoFactor(user);
  const aviso = avisoSegundoFactor(user);
  const stats = adminStats();
  const arranque = cuentaArranque();
  // Los plazos de conservación se cumplen solos: la primera visita del día de
  // un administrador borra lo caducado. Casi siempre no hace nada.
  purgarSiToca();

  const nav: NavItem[] = [
    { href: "/admin", label: "Resumen", icon: "panel", exact: true },
    { href: "/admin/analitica", label: "Audiencia del sitio", icon: "analitica" },
    { href: "/admin/negocio", label: "Negocio", icon: "negocio" },
    {
      href: "/admin/usuarios",
      label: "Usuarios",
      icon: "usuarios",
      badge: stats.pendingCustomers,
    },
    {
      href: "/admin/empresas",
      label: "Empresas",
      icon: "usuarios",
      // Los pedidos para unirse esperan a una persona: que se vean sin entrar.
      badge: pedidosPendientes().length,
    },
    {
      href: "/admin/privacidad",
      label: "Privacidad",
      icon: "seguridad",
      // Una solicitud de un titular vence en quince días: que se vea sin entrar.
      badge: solicitudesDerechosPendientes(),
    },
    { href: "/admin/integraciones", label: "Integraciones", icon: "ajustes" },
    { href: "/admin/productos", label: "Productos", icon: "productos" },
    { href: "/admin/equipos", label: "Fotos de equipos", icon: "sitio" },
    { href: "/admin/faqs", label: "Preguntas frecuentes", icon: "ayuda" },
    {
      href: "/admin/mensajes",
      label: "Mensajes web",
      icon: "mensajes",
      badge: stats.newContacts,
    },
    { href: "/admin/conversaciones", label: "Asistente virtual", icon: "chat" },
    { href: "/portal/tickets", label: "Tickets", icon: "tickets" },
    { href: "/portal/cotizaciones", label: "Cotizaciones", icon: "negocio" },
    { href: "/portal/pedidos", label: "Solicitudes", icon: "pedidos" },
    { href: "/admin/ajustes", label: "Ajustes", icon: "ajustes" },
    { href: "/admin/auditoria", label: "Auditoría", icon: "auditoria" },
  ];

  return (
    <DashboardShell user={user} areaLabel="Administración" nav={nav} inactividadSegundos={INACTIVIDAD_SEGUNDOS} avisoSegundoFactor={aviso}>
      {arranque && (
        <AvisoArranque
          puedeBorrar={hayAdministradorPropio()}
          esUnoMismo={arranque.id === user.id}
        />
      )}
      {children}
    </DashboardShell>
  );
}
