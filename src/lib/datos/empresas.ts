import "server-only";
import { db } from "../db";
import type { Empresa, PublicUser } from "../types";
import { USER_FIELDS } from "./comun";
import { ESTADOS_EN_CURSO } from "./solicitudes";

/** Empresas, sus cuentas y los pedidos para unirse a una. */

/* --------------------------------------------------------------- empresas -- */

export interface EmpresaConCuentas extends Empresa {
  cuentas: PublicUser[];
  en_curso: number;
}

export function getEmpresa(id: number): Empresa | null {
  return (
    (db.prepare("SELECT * FROM empresas WHERE id = ?").get(id) as Empresa | undefined) ?? null
  );
}

export function cuentasDeEmpresa(empresaId: number): PublicUser[] {
  return db
    .prepare(`SELECT ${USER_FIELDS} FROM users WHERE empresa_id = ? ORDER BY name`)
    .all(empresaId) as PublicUser[];
}

export function listarEmpresas(): EmpresaConCuentas[] {
  const empresas = db.prepare("SELECT * FROM empresas ORDER BY nombre").all() as Empresa[];
  const enCurso = db.prepare(
    `SELECT COUNT(*) AS n FROM orders o JOIN users u ON u.id = o.user_id
      WHERE u.empresa_id = ? AND o.status IN (${ESTADOS_EN_CURSO.map(() => "?").join(", ")})`,
  );
  return empresas.map((e) => ({
    ...e,
    cuentas: cuentasDeEmpresa(e.id),
    en_curso: (enCurso.get(e.id, ...ESTADOS_EN_CURSO) as { n: number }).n,
  }));
}

/**
 * Clientes que todavía no pertenecen a ninguna empresa. Los que esperan la
 * respuesta a un pedido para unirse no están aquí: tienen su propia lista.
 */
export function clientesSinEmpresa(): PublicUser[] {
  return db
    .prepare(
      `SELECT ${USER_FIELDS} FROM users u
        WHERE role = 'customer' AND empresa_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM pedidos_empresa p
                           WHERE p.user_id = u.id AND p.estado = 'pendiente')
        ORDER BY created_at DESC`,
    )
    .all() as PublicUser[];
}

/* ------------------------------------------------- pedidos para unirse -- */

/** El RUC solo con sus dígitos: cada uno lo escribe con espacios o guiones. */
export function rucNormalizado(ruc: string | null | undefined): string {
  return (ruc ?? "").replace(/\D/g, "");
}

export function empresaPorRuc(ruc: string | null | undefined): Empresa | null {
  const digitos = rucNormalizado(ruc);
  if (digitos.length !== 13) return null;
  return (
    (db.prepare("SELECT * FROM empresas WHERE ruc = ?").get(digitos) as Empresa | undefined) ??
    null
  );
}

export type EstadoPedidoEmpresa = "pendiente" | "aprobado" | "rechazado";

export interface PedidoEmpresa {
  id: number;
  user_id: number;
  empresa_id: number;
  empresa_nombre: string;
  estado: EstadoPedidoEmpresa;
  creado: string;
}

/** El último pedido de una cuenta, sea cual sea su estado. */
export function ultimoPedidoEmpresa(userId: number): PedidoEmpresa | null {
  return (
    (db
      .prepare(
        `SELECT p.id, p.user_id, p.empresa_id, e.nombre AS empresa_nombre, p.estado, p.creado
           FROM pedidos_empresa p JOIN empresas e ON e.id = p.empresa_id
          WHERE p.user_id = ? ORDER BY p.id DESC LIMIT 1`,
      )
      .get(userId) as PedidoEmpresa | undefined) ?? null
  );
}

/**
 * La empresa a la que una cuenta puede pedir unirse, si hay alguna: es cliente,
 * no está en ninguna, su RUC coincide con el de una empresa, y no tiene ya un
 * pedido pendiente ni uno rechazado para esa empresa. Lo rechazado no se puede
 * volver a pedir: insistir hasta que alguien apruebe por cansancio es justo lo
 * que hay que evitar.
 */
export function empresaQuePuedePedir(
  user: Pick<PublicUser, "id" | "role" | "empresa_id" | "ruc">,
): Empresa | null {
  if (user.role !== "customer" || user.empresa_id) return null;
  const empresa = empresaPorRuc(user.ruc);
  if (!empresa) return null;
  const previo = db
    .prepare(
      `SELECT 1 FROM pedidos_empresa
        WHERE user_id = ? AND empresa_id = ? AND estado IN ('pendiente','rechazado')`,
    )
    .get(user.id, empresa.id);
  return previo ? null : empresa;
}

/** Registra el pedido. No vincula nada: eso solo lo hace administración. */
export function crearPedidoEmpresa(userId: number, empresaId: number): void {
  db.prepare("INSERT INTO pedidos_empresa (user_id, empresa_id) VALUES (?, ?)").run(
    userId,
    empresaId,
  );
}

/**
 * Cierra los pedidos para unirse que una cuenta tuviera abiertos: vincularla a
 * mano los deja sin objeto. El de la misma empresa cuenta como aprobado; los
 * demás, como rechazados, para que no sigan en la lista esperando respuesta.
 */
export function cerrarPedidosPendientes(userId: number, empresaId: number | null, adminId: number) {
  db.prepare(
    `UPDATE pedidos_empresa
        SET estado = CASE WHEN empresa_id = ? THEN 'aprobado' ELSE 'rechazado' END,
            resuelto = datetime('now'), resuelto_por = ?
      WHERE user_id = ? AND estado = 'pendiente'`,
  ).run(empresaId, adminId, userId);
}

export interface PedidoPendiente {
  id: number;
  creado: string;
  empresa_id: number;
  empresa_nombre: string;
  empresa_ruc: string | null;
  user_id: number;
  name: string;
  email: string;
  company: string | null;
  ruc: string | null;
  status: PublicUser["status"];
}

/** Los pedidos que esperan respuesta; con `empresaId`, solo los de esa empresa. */
export function pedidosPendientes(empresaId?: number): PedidoPendiente[] {
  return db
    .prepare(
      `SELECT p.id, p.creado, e.id AS empresa_id, e.nombre AS empresa_nombre,
              e.ruc AS empresa_ruc, u.id AS user_id, u.name, u.email, u.company,
              u.ruc, u.status
         FROM pedidos_empresa p
         JOIN empresas e ON e.id = p.empresa_id
         JOIN users u ON u.id = p.user_id
        WHERE p.estado = 'pendiente' ${empresaId ? "AND p.empresa_id = ?" : ""}
        ORDER BY p.creado`,
    )
    .all(...(empresaId ? [empresaId] : [])) as PedidoPendiente[];
}
