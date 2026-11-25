"use server";

import { exigirIdentidadReciente } from "@/lib/identidad";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { audit, db } from "@/lib/db";
import { emailTaken, hashPassword, requireRole } from "@/lib/auth";
import { desactivarSegundoFactor } from "@/lib/segundo-factor";
import { cerrarPedidosPendientes, cuentaArranque, getUser, hayAdministradorPropio } from "@/lib/data";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE } from "@/lib/session";
import { avisarCliente } from "@/lib/integraciones/procesar";
import { alAprobarCuenta } from "@/lib/cotizaciones/operaciones";
import type { AdminState } from "./estado";

/* ---------------------------------------------------------- usuarios ----- */

const userUpdateSchema = z.object({
  userId: z.coerce.number().int().positive(),
  status: z.enum(["active", "pending", "suspended"]).optional(),
  role: z.enum(["customer", "employee", "admin"]).optional(),
});

export async function updateUserAction(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();

  const parsed = userUpdateSchema.safeParse({
    userId: formData.get("userId"),
    status: formData.get("status") || undefined,
    role: formData.get("role") || undefined,
  });
  if (!parsed.success) return { error: "Datos inválidos." };

  const { userId, status, role } = parsed.data;
  const target = getUser(userId);
  if (!target) return { error: "El usuario no existe." };

  // Nadie puede quitarse a sí mismo el acceso de administración: evita
  // quedarse sin ningún administrador activo por accidente.
  if (target.id === admin.id && (role !== undefined || status !== undefined)) {
    if (role !== "admin" || status !== "active") {
      return {
        error:
          "No puede cambiar su propio rol ni suspender su propia cuenta. Pida a otro administrador que lo haga.",
      };
    }
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  const changes: string[] = [];

  if (status && status !== target.status) {
    sets.push("status = ?");
    params.push(status);
    changes.push(`estado → ${status}`);
  }
  if (role && role !== target.role) {
    sets.push("role = ?");
    params.push(role);
    changes.push(`rol → ${role}`);
    // Quien deja de ser cliente deja la empresa: el personal ya ve todas las
    // solicitudes, y si volviera a ser cliente no debe recuperar sin más el
    // acceso a las de una empresa de la que quizá ya no forma parte.
    if (target.empresa_id && role !== "customer") {
      sets.push("empresa_id = NULL");
      changes.push("sin empresa");
    }
    if (role !== "customer") cerrarPedidosPendientes(target.id, null, admin.id);
  }

  if (!sets.length) return { ok: true };

  params.push(userId);
  db.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`).run(...params);

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "user.updated",
    entity: "user",
    entityId: userId,
    detail: `${target.email}: ${changes.join(", ")}`,
  });

  // Un cliente que queda activo se da de alta en el sistema de clientes externo
  // (si hay uno conectado; si no, queda en la bandeja esperando).
  if ((role ?? target.role) === "customer" && (status ?? target.status) === "active") {
    avisarCliente(userId);
  }
  // Aprobar la cuenta es verificar la empresa: completa los vínculos de
  // cotizaciones que esperaban por ella y hace firmes sus aceptaciones
  // condicionales (src/lib/cotizaciones/operaciones.ts). El precio no se toca.
  if (status === "active" && target.status !== "active") alAprobarCuenta(userId, admin);

  revalidatePath("/admin/usuarios");
  revalidatePath("/admin");
  return { ok: true };
}


const staffSchema = z.object({
  name: z.string().trim().min(3, "Escriba el nombre completo.").max(120),
  email: z.string().trim().email("Ingrese un correo válido.").max(160),
  jobTitle: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  role: z.enum(["employee", "admin"]),
});

/**
 * Alta de una cuenta del personal.
 *
 * La contraseña ya no la escribe administración: se genera, se enseña una vez
 * y hay que cambiarla al entrar, igual que al restablecerla. Antes la tecleaba
 * quien creaba la cuenta, en un campo visible, y nadie obligaba a cambiarla:
 * administración se quedaba sabiendo para siempre la contraseña de cada
 * empleado, y la que se teclea con prisa suele ser la misma para todos.
 */
export async function createStaffAction(
  _prev: AdminState & { provisional?: string },
  formData: FormData,
): Promise<AdminState & { provisional?: string }> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();

  const parsed = staffSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    jobTitle: formData.get("jobTitle") || undefined,
    phone: formData.get("phone") || undefined,
    role: formData.get("role"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  const d = parsed.data;
  if (emailTaken(d.email)) {
    return { fieldErrors: { email: "Ya existe una cuenta con este correo." } };
  }

  const provisional = contrasenaProvisional();
  db.prepare(
    `INSERT INTO users (email, password_hash, name, role, company, phone, job_title, status,
                        debe_cambiar_contrasena)
     VALUES (?, ?, ?, ?, 'Distrisel S.A.', ?, ?, 'active', 1)`,
  ).run(
    d.email,
    hashPassword(provisional),
    d.name,
    d.role,
    d.phone ?? null,
    d.jobTitle ?? null,
  );

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "staff.created",
    entity: "user",
    entityId: d.email,
    detail: `${d.name} — ${d.role}`,
  });

  revalidatePath("/admin/usuarios");
  return { ok: true, provisional };
}


/* -------------------------------------------------------- segundo factor -- */

const reinicioSchema = z.object({ userId: z.coerce.number().int().positive() });

/**
 * Borra el segundo factor de otra cuenta: la salida para quien perdió el
 * teléfono y los códigos de respaldo. No devuelve ningún secreto —la persona
 * se vuelve a enrolar desde su propia pantalla— y no se puede usar contra la
 * cuenta de quien la ejecuta, para que reiniciar siempre deje rastro de un
 * tercero en la bitácora.
 */
export async function reiniciarSegundoFactorAction(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();

  const parsed = reinicioSchema.safeParse({ userId: formData.get("userId") });
  if (!parsed.success) return { error: "Usuario no válido." };
  if (parsed.data.userId === admin.id) {
    return { error: "Use su propia pantalla de seguridad para esto." };
  }

  const objetivo = db
    .prepare("SELECT name FROM users WHERE id = ?")
    .get(parsed.data.userId) as { name: string } | undefined;
  if (!objetivo) return { error: "La cuenta no existe." };

  desactivarSegundoFactor(
    parsed.data.userId,
    { id: admin.id, name: admin.name },
    `reiniciada por administración para ${objetivo.name}`,
  );

  revalidatePath("/admin/usuarios");
  return { ok: true };
}

/* ---------------------------------------------------- restablecer la clave -- */

/**
 * Contraseña provisional legible: se la va a dictar una persona a otra por
 * teléfono, así que fuera las letras y los dígitos que se confunden al
 * copiarlos (ni O ni 0, ni I ni l ni 1).
 */
function contrasenaProvisional(): string {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(14);
  const texto = Array.from(bytes, (b) => letras[b % letras.length]).join("");
  return `${texto.slice(0, 5)}-${texto.slice(5, 10)}-${texto.slice(10)}`;
}

/**
 * Restablece la contraseña de otra cuenta y devuelve una provisional, que se
 * enseña una sola vez para que administración la entregue a su dueño.
 *
 * Tres cosas pasan a la vez, y las tres hacen falta:
 *
 *   · se sella el cambio, con lo que las sesiones abiertas de esa persona caen;
 *   · se marca que tiene que elegir una propia al entrar, para que quien la
 *     restableció no se quede sabiendo con qué se entra a esa cuenta;
 *   · queda en la bitácora quién lo hizo.
 *
 * No sirve contra la propia cuenta: para eso está la pantalla de seguridad, y
 * así un restablecimiento siempre deja rastro de un tercero.
 */
export async function restablecerContrasenaAction(
  _prev: AdminState & { provisional?: string },
  formData: FormData,
): Promise<AdminState & { provisional?: string }> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();

  const parsed = reinicioSchema.safeParse({ userId: formData.get("userId") });
  if (!parsed.success) return { error: "Usuario no válido." };
  if (parsed.data.userId === admin.id) {
    return { error: "Use su propia pantalla de seguridad para cambiarla." };
  }

  const objetivo = db
    .prepare("SELECT name, email FROM users WHERE id = ?")
    .get(parsed.data.userId) as { name: string; email: string } | undefined;
  if (!objetivo) return { error: "La cuenta no existe." };

  const provisional = contrasenaProvisional();
  db.prepare(
    `UPDATE users
        SET password_hash = ?, password_changed_at = datetime('now'),
            debe_cambiar_contrasena = 1
      WHERE id = ?`,
  ).run(hashPassword(provisional), parsed.data.userId);

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "password.restablecida",
    entity: "user",
    entityId: parsed.data.userId,
    detail: `para ${objetivo.name} (${objetivo.email}); tendrá que elegir una propia al entrar`,
  });

  revalidatePath("/admin/usuarios");
  return { ok: true, provisional };
}

/* ---------------------------------------------------- cuenta de arranque -- */

/**
 * Borra la cuenta «admin» de la primera vez.
 *
 * Solo si ya hay otro administrador activo: sin él, la plataforma se quedaría
 * sin nadie que la administre. Si quien la borra es ella misma, la sesión se
 * cierra y se vuelve a la pantalla de acceso.
 */
export async function eliminarCuentaArranqueAction(): Promise<void> {
  const admin = await requireRole("admin");
  await exigirIdentidadReciente();
  const arranque = cuentaArranque();
  if (!arranque || !hayAdministradorPropio()) return;

  db.prepare("DELETE FROM users WHERE cuenta_arranque = 1").run();
  audit({
    actorId: admin.id === arranque.id ? null : admin.id,
    actorName: admin.name,
    action: "usuario.arranque_eliminado",
    entity: "user",
    entityId: arranque.id,
    detail: "Se eliminó la cuenta de arranque «admin»",
  });

  if (admin.id === arranque.id) {
    (await cookies()).delete(SESSION_COOKIE);
    redirect("/ingresar");
  }
  revalidatePath("/admin", "layout");
}

