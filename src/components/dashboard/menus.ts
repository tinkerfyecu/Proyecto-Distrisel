import "server-only";
import {
  adminStats,
  contarCola,
  pedidosPendientes,
  pendientesMesa,
  sinLeer,
  solicitudesDerechosPendientes,
  staffStats,
} from "@/lib/data";
import { serviciosConProblemas } from "@/lib/estado/vista";
import type { PublicUser } from "@/lib/types";
import type { NavItem } from "./shell";

/**
 * Los menús de los paneles del personal, en un solo sitio.
 *
 * Un administrador trabaja en dos zonas: la suya (`/admin`) y la mesa de ayuda,
 * que comparte con los empleados (`/portal`). Cada zona tiene su plantilla, y
 * cuando cada una pintaba su propio menú, el administrador que pulsaba «Tickets»
 * caía en el menú de un empleado: sin Usuarios, sin Ajustes, sin Estado del
 * sistema, y tenía que adivinar cómo volver. Ahora las dos plantillas piden el
 * menú aquí y un administrador ve el mismo en las dos.
 *
 * Las cifras se calculan al pintar la plantilla; son las mismas que antes.
 */
export interface MenuDelPanel {
  /** Lo que se lee encima del menú y nombra la navegación para los lectores de pantalla. */
  area: string;
  nav: NavItem[];
}

export function menuDelPanel(user: PublicUser): MenuDelPanel {
  return user.role === "admin" ? menuAdministracion(user) : menuMesa(user);
}

/** El menú de un empleado: solo la mesa de ayuda y su propia seguridad. */
function menuMesa(user: PublicUser): MenuDelPanel {
  const stats = staffStats(user.id);
  return {
    area: "Portal interno",
    nav: [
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
      { href: "/portal/pedidos", label: "Solicitudes", icon: "pedidos", badge: stats.ordersToQuote },
      { href: "/portal/respuestas", label: "Respuestas", icon: "ayuda" },
      { href: "/portal/notificaciones", label: "Avisos", icon: "mensajes", badge: sinLeer(user.id) },
      { href: "/portal/clientes", label: "Clientes", icon: "usuarios" },
      { href: "/portal/seguridad", label: "Seguridad", icon: "seguridad" },
    ],
  };
}

/**
 * El menú del administrador, por grupos: con más de veinte entradas, una lista
 * plana obligaba a leerla entera para encontrar algo. Incluye toda la mesa de
 * ayuda —también lo que antes solo veía un empleado: Mi jornada, Clientes,
 * Avisos y su propia Seguridad, a la que solo se llegaba por la banda del plazo—.
 */
function menuAdministracion(user: PublicUser): MenuDelPanel {
  const admin = adminStats();
  const mesa = staffStats(user.id);
  const general = "General";
  const ayuda = "Mesa de ayuda";
  const sitio = "Sitio y catálogo";
  const cuentas = "Cuentas y datos";
  const sistema = "Sistema";
  const propia = "Mi cuenta";
  return {
    area: "Administración",
    nav: [
      { grupo: general, href: "/admin", label: "Resumen", icon: "panel", exact: true },
      { grupo: general, href: "/admin/analitica", label: "Audiencia del sitio", icon: "analitica" },
      { grupo: general, href: "/admin/negocio", label: "Negocio", icon: "negocio" },

      { grupo: ayuda, href: "/portal", label: "Mi jornada", icon: "panel", exact: true },
      // Los mensajes del formulario de contacto son tickets del canal «Web»: ya
      // no tienen bandeja aparte. La cifra, lo que nadie ha tomado todavía.
      { grupo: ayuda, href: "/portal/tickets?filtro=sin-asignar", label: "Tickets", icon: "tickets", badge: admin.unassignedTickets },
      { grupo: ayuda, href: "/portal/whatsapp", label: "WhatsApp", icon: "mensajes", badge: pendientesMesa(user.id).whatsappSinAtender },
      { grupo: ayuda, href: "/portal/cotizaciones", label: "Cotizaciones", icon: "negocio", badge: contarCola("esperando_distrisel") },
      { grupo: ayuda, href: "/portal/pedidos", label: "Solicitudes", icon: "pedidos", badge: mesa.ordersToQuote },
      { grupo: ayuda, href: "/portal/respuestas", label: "Respuestas", icon: "ayuda" },
      { grupo: ayuda, href: "/portal/clientes", label: "Clientes", icon: "usuarios" },
      { grupo: ayuda, href: "/portal/notificaciones", label: "Avisos", icon: "mensajes", badge: sinLeer(user.id) },

      { grupo: sitio, href: "/admin/productos", label: "Productos", icon: "productos" },
      { grupo: sitio, href: "/admin/imagenes", label: "Imágenes del sitio", icon: "sitio" },
      { grupo: sitio, href: "/admin/faqs", label: "Preguntas frecuentes", icon: "ayuda" },
      { grupo: sitio, href: "/admin/conversaciones", label: "Asistente virtual", icon: "chat" },

      { grupo: cuentas, href: "/admin/usuarios", label: "Usuarios", icon: "usuarios", badge: admin.pendingCustomers },
      // Los pedidos para unirse esperan a una persona: que se vean sin entrar.
      { grupo: cuentas, href: "/admin/empresas", label: "Empresas", icon: "usuarios", badge: pedidosPendientes().length },
      // Una solicitud de un titular vence en quince días: que se vea sin entrar.
      { grupo: cuentas, href: "/admin/privacidad", label: "Privacidad", icon: "seguridad", badge: solicitudesDerechosPendientes() },

      // Lo que ahora mismo va mal, según la última pasada de vigilancia.
      { grupo: sistema, href: "/admin/estado", label: "Estado del sistema", icon: "estado", badge: serviciosConProblemas() },
      { grupo: sistema, href: "/admin/integraciones", label: "Integraciones", icon: "ajustes" },
      { grupo: sistema, href: "/admin/ajustes", label: "Ajustes", icon: "ajustes" },
      { grupo: sistema, href: "/admin/auditoria", label: "Auditoría", icon: "auditoria" },

      { grupo: propia, href: "/portal/seguridad", label: "Seguridad", icon: "seguridad" },
    ],
  };
}
