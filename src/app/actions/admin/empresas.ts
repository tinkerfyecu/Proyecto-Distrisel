"use server";

import { exigirIdentidadReciente } from "@/lib/identidad";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { cerrarPedidosPendientes, getEmpresa, getUser } from "@/lib/data";
import { avisarCliente } from "@/lib/integraciones/procesar";
import type { AdminState } from "./estado";

/* ---------------------------------------------------------- empresas ----- */

/** El RUC ecuatoriano: trece dígitos. Se guarda sin espacios ni guiones. */
const rucSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.replace(/[\s-]/g, "") : v),
  z.string().regex(/^\d{13}$/, "El RUC tiene trece dígitos.").optional().or(z.literal("")),
);

const empresaSchema = z.object({
  nombre: z.string().trim().min(2, "Escriba el nombre de la empresa.").max(160),
  ruc: rucSchema,
});

function empresaPorRuc(ruc: string): { id: number } | undefined {
  return db.prepare("SELECT id FROM empresas WHERE ruc = ?").get(ruc) as { id: number } | undefined;
}

export async function crearEmpresaAction(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const admin = await requireRole("admin");
  const parsed = empresaSchema.safeParse({
    nombre: formData.get("nombre"),
    ruc: formData.get("ruc") ?? "",
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors };
  }
  const ruc = parsed.data.ruc || null;
  if (ruc && empresaPorRuc(ruc)) {
    return { fieldErrors: { ruc: "Ya hay una empresa con ese RUC." } };
  }
  const r = db
    .prepare("INSERT INTO empresas (nombre, ruc) VALUES (?, ?)")
    .run(parsed.data.nombre, ruc);
  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "empresa.creada",
    entity: "empresa",
    entityId: Number(r.lastInsertRowid),
    detail: `${parsed.data.nombre}${ruc ? ` (${ruc})` : ""}`,
  });
  revalidatePath("/admin/empresas");
  return { ok: true };
}

const vincularSchema = z.object({
  userId: z.coerce.number().int().positive(),
  // Un número, o «nueva»: crearla con el nombre y el RUC que dio la cuenta.
  empresa: z.union([z.literal("nueva"), z.coerce.number().int().positive()]),
});

/**
 * Vincula una cuenta de cliente a una empresa.
 *
 * Desde ese momento ve las solicitudes de todas las cuentas de la empresa, con
 * sus direcciones, volúmenes y precios. Por eso lo decide administración y no
 * el RUC que la persona escribió al registrarse: copiar el de otra empresa le
 * abriría sus pedidos.
 */
export async function vincularEmpresaAction(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();
  const parsed = vincularSchema.safeParse({
    userId: formData.get("userId"),
    empresa: formData.get("empresa"),
  });
  if (!parsed.success) return { error: "Elija una empresa." };

  const cuenta = getUser(parsed.data.userId);
  if (!cuenta) return { error: "La cuenta no existe." };
  if (cuenta.role !== "customer") {
    return { error: "Solo las cuentas de cliente pertenecen a una empresa." };
  }

  let empresaId: number;
  if (parsed.data.empresa === "nueva") {
    const nombre = cuenta.company?.trim();
    if (!nombre) return { error: "La cuenta no indica empresa: créela a mano primero." };
    const ruc = cuenta.ruc?.replace(/[\s-]/g, "") || null;
    const existente = ruc && /^\d{13}$/.test(ruc) ? empresaPorRuc(ruc) : undefined;
    // Si ya existe una con ese RUC se usa esa: dos empresas con el mismo RUC
    // partirían en dos las solicitudes de una sola.
    empresaId =
      existente?.id ??
      Number(
        db
          .prepare("INSERT INTO empresas (nombre, ruc) VALUES (?, ?)")
          .run(nombre, ruc && /^\d{13}$/.test(ruc) ? ruc : null).lastInsertRowid,
      );
  } else {
    if (!getEmpresa(parsed.data.empresa)) return { error: "La empresa no existe." };
    empresaId = parsed.data.empresa;
  }

  db.prepare("UPDATE users SET empresa_id = ? WHERE id = ?").run(empresaId, cuenta.id);
  cerrarPedidosPendientes(cuenta.id, empresaId, admin.id);
  // Desde ahora se le factura a la empresa: el sistema externo tiene que saberlo.
  if (cuenta.status === "active") avisarCliente(cuenta.id);
  const empresa = getEmpresa(empresaId);
  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "empresa.vinculada",
    entity: "user",
    entityId: cuenta.id,
    detail: `${cuenta.email} → ${empresa?.nombre ?? empresaId}`,
  });
  revalidatePath("/admin/empresas");
  revalidatePath("/admin/usuarios");
  revalidatePath("/cuenta", "layout");
  return { ok: true };
}

/**
 * Aprobar o rechazar un pedido para unirse a una empresa.
 *
 * Es el único paso que convierte un RUC escrito al registrarse en acceso a las
 * solicitudes de una empresa, y lo da una persona de Distrisel.
 */
export async function resolverPedidoEmpresaAction(formData: FormData): Promise<void> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();
  const pedidoId = Number(formData.get("pedidoId"));
  const decision = formData.get("decision");
  if (!Number.isInteger(pedidoId) || pedidoId <= 0) return;
  if (decision !== "aprobar" && decision !== "rechazar") return;

  const pedido = db
    .prepare("SELECT * FROM pedidos_empresa WHERE id = ? AND estado = 'pendiente'")
    .get(pedidoId) as { id: number; user_id: number; empresa_id: number } | undefined;
  if (!pedido) return;
  const cuenta = getUser(pedido.user_id);
  const empresa = getEmpresa(pedido.empresa_id);
  if (!cuenta || !empresa) return;

  // Si entretanto dejó de ser cliente o ya está en otra empresa, aprobar no
  // tiene sentido: se rechaza en vez de mover a nadie de sitio sin verlo.
  const aprobar = decision === "aprobar" && cuenta.role === "customer" && !cuenta.empresa_id;

  db.transaction(() => {
    db.prepare(
      `UPDATE pedidos_empresa SET estado = ?, resuelto = datetime('now'), resuelto_por = ?
        WHERE id = ?`,
    ).run(aprobar ? "aprobado" : "rechazado", admin.id, pedido.id);
    if (aprobar) {
      db.prepare("UPDATE users SET empresa_id = ? WHERE id = ?").run(empresa.id, cuenta.id);
    }
  })();
  if (aprobar && cuenta.status === "active") avisarCliente(cuenta.id);

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: aprobar ? "empresa.pedido_aprobado" : "empresa.pedido_rechazado",
    entity: "user",
    entityId: cuenta.id,
    detail: `${cuenta.email} → ${empresa.nombre}`,
  });
  revalidatePath("/admin/empresas");
  revalidatePath("/admin/usuarios");
  revalidatePath("/cuenta", "layout");
}

export async function desvincularEmpresaAction(formData: FormData): Promise<void> {
  const admin = await requireRole("admin");
  const userId = Number(formData.get("userId"));
  const cuenta = Number.isInteger(userId) && userId > 0 ? getUser(userId) : null;
  if (!cuenta?.empresa_id) return;
  const empresa = getEmpresa(cuenta.empresa_id);
  db.prepare("UPDATE users SET empresa_id = NULL WHERE id = ?").run(cuenta.id);
  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "empresa.desvinculada",
    entity: "user",
    entityId: cuenta.id,
    detail: `${cuenta.email} ✕ ${empresa?.nombre ?? cuenta.empresa_id}`,
  });
  revalidatePath("/admin/empresas");
  revalidatePath("/admin/usuarios");
  revalidatePath("/cuenta", "layout");
}
