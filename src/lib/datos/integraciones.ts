import "server-only";
import { db } from "../db";
import type { ClienteExterno, VentaExterna } from "../integraciones/tipos";
import { minutosHastaReintento } from "../estado/reglas";

/**
 * La bandeja de salida hacia los sistemas externos y los clientes que llegan
 * de ellos. Lo que se envía se anota primero aquí: si el sistema no está
 * conectado o falla, se queda pendiente y se reintenta, sin perder nada.
 */

/** A partir de qué estado una solicitud se factura. Cambiarlo es cambiar esta línea. */
export const ESTADOS_QUE_FACTURAN = ["despachado", "entregado"] as const;

/** Tras tantos fallos seguidos se deja de reintentar sola; se reintenta a mano. */
export const MAX_INTENTOS = 5;

export type TipoEvento = "cliente.enviar" | "venta.facturar";

export interface EventoIntegracion {
  id: number;
  tipo: TipoEvento;
  referencia: string;
  carga: string;
  estado: "pendiente" | "enviado" | "error";
  intentos: number;
  ultimo_error: string | null;
  id_externo: string | null;
  creado: string;
  actualizado: string;
}

/* ------------------------------------------------- de la base al contrato */

/**
 * Un cliente para el sistema externo. Con empresa vinculada se factura a la
 * empresa —razón social y RUC suyos—; si no, a lo que declaró la cuenta.
 */
export function clienteExternoDe(userId: number): ClienteExterno | null {
  const u = db
    .prepare(
      `SELECT u.name, u.email, u.phone, u.company, u.ruc, e.nombre AS empresa, e.ruc AS empresa_ruc,
              p.delivery_address, p.city
         FROM users u
         LEFT JOIN empresas e ON e.id = u.empresa_id
         LEFT JOIN preferences p ON p.user_id = u.id
        WHERE u.id = ? AND u.role = 'customer'`,
    )
    .get(userId) as
    | {
        name: string; email: string; phone: string | null; company: string | null; ruc: string | null;
        empresa: string | null; empresa_ruc: string | null; delivery_address: string | null; city: string | null;
      }
    | undefined;
  if (!u) return null;
  const identificacion = (u.empresa_ruc ?? u.ruc ?? "").replace(/\D/g, "");
  if (!identificacion) return null;
  return {
    identificacion,
    tipoIdentificacion: identificacion.length === 13 ? "RUC" : "CEDULA",
    razonSocial: u.empresa ?? u.company ?? u.name,
    correo: u.email,
    telefono: u.phone,
    direccion: u.delivery_address,
    ciudad: u.city,
    contacto: u.name,
  };
}

export function ventaExternaDe(orderId: number): VentaExterna | null {
  const o = db
    .prepare(
      `SELECT o.*, p.slug, p.name AS producto FROM orders o JOIN products p ON p.id = o.product_id
        WHERE o.id = ?`,
    )
    .get(orderId) as
    | {
        code: string; user_id: number; quantity: number; unit: string; unit_price: number | null;
        quoted_total: number | null; created_at: string; notes: string; slug: string; producto: string;
        delivery_address: string; cargo_entrega: number | null;
      }
    | undefined;
  if (!o || o.quoted_total == null) return null;
  const cliente = clienteExternoDe(o.user_id);
  if (!cliente) return null;
  const precio = o.unit_price ?? o.quoted_total / o.quantity;
  return {
    codigo: o.code,
    fecha: new Date().toISOString().slice(0, 10),
    cliente: { ...cliente, direccion: o.delivery_address || cliente.direccion },
    lineas: [
      { codigo: o.slug, descripcion: o.producto, cantidad: o.quantity, unidad: o.unit, precioUnitario: Math.round(precio * 10000) / 10000 },
      // El transporte que se cotizó aparte (pedidos que salen de una cotización)
      // va en su propia línea, para que la factura sume lo mismo que se aceptó.
      ...(o.cargo_entrega
        ? [{ codigo: "transporte", descripcion: "Cargo de entrega", cantidad: 1, unidad: "servicio", precioUnitario: o.cargo_entrega }]
        : []),
    ],
    subtotal: Math.round((o.quoted_total + (o.cargo_entrega ?? 0)) * 100) / 100,
    moneda: "USD",
    observaciones: o.notes,
  };
}

/* ---------------------------------------------------------- la bandeja -- */

/**
 * Anota que hay que enviar (o volver a enviar) los datos de un cliente. Si ya
 * había un envío pendiente suyo, se actualiza en lugar de añadir otro: lo que
 * importa es mandar sus datos de ahora, no cada versión intermedia.
 */
export function encolarCliente(userId: number): boolean {
  const cliente = clienteExternoDe(userId);
  if (!cliente) return false;
  const carga = JSON.stringify(cliente);
  const actualizado = db
    .prepare(
      `UPDATE integracion_eventos SET carga = ?, actualizado = datetime('now')
        WHERE tipo = 'cliente.enviar' AND referencia = ? AND estado != 'enviado'`,
    )
    .run(carga, String(userId)).changes;
  if (!actualizado) {
    db.prepare(
      "INSERT INTO integracion_eventos (tipo, referencia, carga) VALUES ('cliente.enviar', ?, ?)",
    ).run(String(userId), carga);
  }
  return true;
}

/**
 * Anota que hay que facturar una solicitud. Una sola vez por solicitud: si ya
 * está anotada, no hace nada —el índice único de la tabla lo asegura aunque dos
 * personas la despachen a la vez—. Sin precio no se puede facturar.
 */
export function encolarVenta(orderId: number): boolean {
  const venta = ventaExternaDe(orderId);
  if (!venta) return false;
  return (
    db
      .prepare(
        "INSERT OR IGNORE INTO integracion_eventos (tipo, referencia, carga) VALUES ('venta.facturar', ?, ?)",
      )
      .run(venta.codigo, JSON.stringify(venta)).changes > 0
  );
}

export function eventosPorEnviar(tipo: TipoEvento): EventoIntegracion[] {
  return db
    .prepare(
      `SELECT * FROM integracion_eventos
        WHERE tipo = ? AND estado != 'enviado' AND intentos < ?
          AND (siguiente_intento IS NULL OR siguiente_intento <= datetime('now'))
        ORDER BY id`,
    )
    .all(tipo, MAX_INTENTOS) as EventoIntegracion[];
}

/**
 * Se anota el intento **antes** de llamar, no después. Así, si el proceso cae a
 * mitad de una llamada que sí llegó, el evento ya dice que hubo un intento, y la
 * siguiente pasada pregunta antes de volver a crear o facturar.
 */
export function anotarIntento(id: number): void {
  db.prepare(
    "UPDATE integracion_eventos SET intentos = intentos + 1, actualizado = datetime('now') WHERE id = ?",
  ).run(id);
}

export function marcarEnviado(id: number, idExterno: string | null): void {
  db.prepare(
    `UPDATE integracion_eventos
        SET estado = 'enviado', id_externo = ?, ultimo_error = NULL, actualizado = datetime('now')
      WHERE id = ?`,
  ).run(idExterno, id);
}

/**
 * Cada fallo espera más que el anterior antes de reintentarse: 5, 10, 20 y 40
 * minutos. Reintentar en cada pasada contra un sistema caído gastaba los cinco
 * intentos en cinco minutos, y no lo ayuda a levantarse.
 */
export function marcarError(id: number, error: string): void {
  const fila = db.prepare("SELECT intentos FROM integracion_eventos WHERE id = ?").get(id) as { intentos: number } | undefined;
  const minutos = 5 * minutosHastaReintento(fila?.intentos ?? 1);
  db.prepare(
    `UPDATE integracion_eventos
        SET estado = 'error', ultimo_error = ?, actualizado = datetime('now'), siguiente_intento = datetime('now', ?)
      WHERE id = ?`,
  ).run(error.slice(0, 500), `+${minutos} minutes`, id);
}

/**
 * Cuando Listo Soft vuelve después de estar caído, lo que se rindió durante la
 * caída recibe un intento más, enseguida. Uno solo: si vuelve a fallar con el
 * sistema ya en pie, el problema es del dato, y se queda para revisarlo a mano.
 */
export function rescatarAgotados(): number {
  return db
    .prepare(
      `UPDATE integracion_eventos SET intentos = ?, siguiente_intento = NULL
        WHERE estado = 'error' AND intentos >= ?`,
    )
    .run(MAX_INTENTOS - 1, MAX_INTENTOS).changes;
}

/* ------------------------------------------- qué registro es cada cliente -- */

/** El identificador que el sistema dio a esa identificación la última vez. */
export function idEnlazado(sistema: string, identificacion: string): string | null {
  const f = db
    .prepare("SELECT id_externo FROM clientes_enlazados WHERE sistema = ? AND identificacion = ?")
    .get(sistema, identificacion) as { id_externo: string } | undefined;
  return f?.id_externo ?? null;
}

export function enlazarCliente(sistema: string, identificacion: string, idExterno: string): void {
  db.prepare(
    `INSERT INTO clientes_enlazados (sistema, identificacion, id_externo) VALUES (?, ?, ?)
     ON CONFLICT(sistema, identificacion) DO UPDATE SET
       id_externo = excluded.id_externo, actualizado = datetime('now')`,
  ).run(sistema, identificacion, idExterno);
}

/** Vuelve a dar intentos a los que se rindieron, para reintentarlos a mano. */
export function reiniciarIntentos(): number {
  return db
    .prepare("UPDATE integracion_eventos SET intentos = 0, siguiente_intento = NULL WHERE estado = 'error'")
    .run().changes;
}

export function listarEventos(limite = 50): EventoIntegracion[] {
  return db
    .prepare("SELECT * FROM integracion_eventos ORDER BY id DESC LIMIT ?")
    .all(limite) as EventoIntegracion[];
}

export function contarEventos(): Record<"pendiente" | "enviado" | "error", number> {
  const filas = db
    .prepare("SELECT estado, COUNT(*) AS n FROM integracion_eventos GROUP BY estado")
    .all() as { estado: "pendiente" | "enviado" | "error"; n: number }[];
  const r = { pendiente: 0, enviado: 0, error: 0 };
  for (const f of filas) r[f.estado] = f.n;
  return r;
}

/* ------------------------------------------------- clientes que llegan -- */

export interface ClienteExternoGuardado {
  id: number;
  origen: string;
  identificacion: string;
  razon_social: string;
  correo: string | null;
  telefono: string | null;
  recibido: string;
  empresa: string | null;
}

/** Guarda o actualiza los clientes recibidos. No toca ninguna cuenta. */
export function guardarClientesExternos(origen: string, clientes: ClienteExterno[]): number {
  const guardar = db.prepare(
    `INSERT INTO clientes_externos (origen, identificacion, razon_social, correo, telefono, datos)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(origen, identificacion) DO UPDATE SET
       razon_social = excluded.razon_social, correo = excluded.correo,
       telefono = excluded.telefono, datos = excluded.datos, recibido = datetime('now')`,
  );
  db.transaction(() => {
    for (const c of clientes) {
      guardar.run(origen, c.identificacion, c.razonSocial, c.correo, c.telefono, JSON.stringify(c));
    }
  })();
  return clientes.length;
}

/** Los recibidos, con la empresa de la plataforma que tiene su mismo RUC, si la hay. */
export function listarClientesExternos(limite = 100): ClienteExternoGuardado[] {
  return db
    .prepare(
      `SELECT c.id, c.origen, c.identificacion, c.razon_social, c.correo, c.telefono, c.recibido,
              e.nombre AS empresa
         FROM clientes_externos c
         LEFT JOIN empresas e ON e.ruc = c.identificacion
        ORDER BY c.recibido DESC LIMIT ?`,
    )
    .all(limite) as ClienteExternoGuardado[];
}
