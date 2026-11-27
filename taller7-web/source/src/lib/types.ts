export type Role = "customer" | "employee" | "admin";
export type UserStatus = "active" | "pending" | "suspended";

export type TicketStatus =
  | "abierto"
  | "en_progreso"
  | "esperando_cliente"
  | "resuelto"
  | "cerrado";

export type TicketPriority = "baja" | "media" | "alta" | "urgente";

export type OrderStatus =
  | "pendiente"
  | "cotizado"
  | "confirmado"
  | "despachado"
  | "entregado"
  | "cancelado";

export interface User {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  role: Role;
  company: string | null;
  ruc: string | null;
  phone: string | null;
  job_title: string | null;
  status: UserStatus;
  created_at: string;
  last_login_at: string | null;
  password_changed_at: string | null;
  debe_cambiar_contrasena: number;
  segundo_factor_plazo_hasta: string | null;
  empresa_id: number | null;
  cuenta_arranque: number;
  /** Nombre de usuario para entrar sin escribir el correo. Opcional. */
  usuario: string | null;
}

export type PublicUser = Omit<User, "password_hash">;

export interface Empresa {
  id: number;
  nombre: string;
  ruc: string | null;
  created_at: string;
}

export interface Product {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  category: string;
  summary: string;
  characteristics: string;
  uses: string;
  specs: string;
  sectors: string;
  unit: string;
  price_ref: number | null;
  min_order: number;
  accent: string;
  active: number;
  sort_order: number;
  created_at: string;
  /** «industrial» o «naviero» (src/lib/catalogo-inicial.ts); null si no se le asignó. */
  sector: string | null;
  /** Clave de su hoja de seguridad (src/lib/hojas-seguridad.ts), o null. */
  hoja_seguridad: string | null;
}

export interface Spec {
  label: string;
  value: string;
}

export interface Ticket {
  id: number;
  code: string;
  user_id: number | null;
  guest_name: string | null;
  guest_email: string | null;
  subject: string;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  source: "web" | "chatbot" | "email" | "telefono";
  /** Por dónde llegó (src/lib/mesa/canales.ts); null en los tickets de antes. */
  canal: string | null;
  guest_phone: string | null;
  guest_company: string | null;
  assigned_to: number | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
}

export interface TicketMessage {
  id: number;
  ticket_id: number;
  author_id: number | null;
  author_name: string;
  author_role: string;
  body: string;
  internal: number;
  /** «portal», «web», «correo», «whatsapp» o «whatsapp_manual»; null en los de antes. */
  via: string | null;
  externo_id: string | null;
  /** Solo en los WhatsApp que manda el equipo: el estado de entrega (src/lib/whatsapp/estados.ts). */
  entrega?: string | null;
  entrega_detalle?: string | null;
  entrega_el?: string | null;
  created_at: string;
}

export interface Order {
  id: number;
  code: string;
  user_id: number;
  product_id: number;
  quantity: number;
  unit: string;
  delivery_address: string;
  delivery_date: string | null;
  notes: string;
  status: OrderStatus;
  quoted_total: number | null;
  unit_price: number | null;
  channel: string;
  assigned_to: number | null;
  created_at: string;
  updated_at: string;
  /** Etapa operativa (src/lib/cotizaciones/reglas.ts); `status` se deriva de ella. */
  etapa: string | null;
  cotizacion_id: number | null;
  precio_aprobado_el: string | null;
  precio_aprobado_por: string | null;
  cargo_entrega: number | null;
  cancelacion_pedida_el: string | null;
  cancelacion_motivo: string | null;
  entregado_el: string | null;
}

export interface Preferences {
  user_id: number;
  default_product_id: number | null;
  delivery_address: string | null;
  city: string | null;
  contact_person: string | null;
  contact_phone: string | null;
  sector: string | null;
  notify_email: number;
  notify_price: number;
  notify_marketing: number;
  theme: "system" | "light" | "dark";
  updated_at: string;
}

export interface Faq {
  id: number;
  question: string;
  answer: string;
  category: string;
  sort_order: number;
  active: number;
}

export interface ContactMessage {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  company: string | null;
  message: string;
  handled: number;
  created_at: string;
}

export interface AuditEntry {
  id: number;
  actor_id: number | null;
  actor_name: string;
  action: string;
  entity: string;
  entity_id: string | null;
  detail: string;
  created_at: string;
}

/* -------------------------------------------------------------- etiquetas -- */

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  abierto: "Abierto",
  en_progreso: "En progreso",
  esperando_cliente: "Esperando cliente",
  resuelto: "Resuelto",
  cerrado: "Cerrado",
};

export const TICKET_PRIORITY_LABEL: Record<TicketPriority, string> = {
  baja: "Baja",
  media: "Media",
  alta: "Alta",
  urgente: "Urgente",
};

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pendiente: "Pendiente",
  cotizado: "Cotizado",
  confirmado: "Confirmado",
  despachado: "Despachado",
  entregado: "Entregado",
  cancelado: "Cancelado",
};

/**
 * Por dónde entró la venta. La mayoría del negocio de una comercializadora no
 * pasa por el portal: llega por teléfono, por WhatsApp o en una visita, y
 * saberlo cambia dónde conviene invertir.
 */
export const CANALES = ["web", "telefono", "correo", "visita", "whatsapp"] as const;
export type Canal = (typeof CANALES)[number];

export const ETIQUETA_CANAL: Record<Canal, string> = {
  web: "Portal web",
  telefono: "Teléfono",
  correo: "Correo",
  visita: "Visita comercial",
  whatsapp: "WhatsApp",
};

export const ROLE_LABEL: Record<Role, string> = {
  customer: "Cliente",
  employee: "Empleado",
  admin: "Administrador",
};

export const TICKET_CATEGORIES = [
  "General",
  "Pedidos y despachos",
  "Facturación electrónica",
  "Calidad de producto",
  "Documentación y permisos",
  "Precios y cotizaciones",
  "Soporte técnico",
] as const;

// Sin «Transporte pesado»: Distrisel no vende a ese segmento (revisión de
// contenido de noviembre de 2026). Camaronero sí, en los dos sectores.
export const SECTORS = [
  "Industrial",
  "Naviero / marítimo",
  "Generación eléctrica",
  "Camaronero",
  "Pesquero",
  "Construcción",
  "Otro",
] as const;
