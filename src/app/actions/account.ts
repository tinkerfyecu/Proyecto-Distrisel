"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { cookies } from "next/headers";
import { audit, db } from "@/lib/db";
import {
  comprobarPermitido,
  direccionCliente,
  registrarAcierto,
  registrarFallo,
} from "@/lib/intentos";
import { hashPassword, marcaContrasena, requireRole, requireUser } from "@/lib/auth";
import { AVISO_CONTRASENA_LARGA, contrasenaDemasiadoLarga } from "@/lib/contrasenas";
import { crearPedidoEmpresa, empresaQuePuedePedir, registrarConsentimiento } from "@/lib/data";
import { avisarCliente } from "@/lib/integraciones/procesar";
import { SESSION_COOKIE, cookieOptions, signSession } from "@/lib/session";
import { SECTORS } from "@/lib/types";

export interface AccountState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
}

/* ----------------------------------------------------- preferencias ------ */

const prefsSchema = z.object({
  defaultProductId: z.coerce.number().int().optional(),
  deliveryAddress: z.string().trim().max(300).optional(),
  city: z.string().trim().max(120).optional(),
  contactPerson: z.string().trim().max(120).optional(),
  contactPhone: z.string().trim().max(40).optional(),
  sector: z.string().trim().max(60).optional(),
  notifyEmail: z.coerce.boolean().optional(),
  notifyPrice: z.coerce.boolean().optional(),
  notifyMarketing: z.coerce.boolean().optional(),
});

export async function savePreferencesAction(
  _prev: AccountState,
  formData: FormData,
): Promise<AccountState> {
  const user = await requireUser();

  const parsed = prefsSchema.safeParse({
    defaultProductId: formData.get("defaultProductId") || undefined,
    deliveryAddress: formData.get("deliveryAddress") || undefined,
    city: formData.get("city") || undefined,
    contactPerson: formData.get("contactPerson") || undefined,
    contactPhone: formData.get("contactPhone") || undefined,
    sector: formData.get("sector") || undefined,
    notifyEmail: formData.get("notifyEmail") === "on",
    notifyPrice: formData.get("notifyPrice") === "on",
    notifyMarketing: formData.get("notifyMarketing") === "on",
  });

  if (!parsed.success) {
    return { error: "Revise los datos: alguno supera la longitud permitida." };
  }

  const d = parsed.data;
  // Las comunicaciones comerciales son un consentimiento (LOPDP, arts. 8 y 16):
  // cada vez que cambia se deja constancia, con la versión de la política.
  const antes = db
    .prepare("SELECT notify_marketing FROM preferences WHERE user_id = ?")
    .get(user.id) as { notify_marketing: number } | undefined;
  const sector =
    d.sector && (SECTORS as readonly string[]).includes(d.sector)
      ? d.sector
      : null;

  db.prepare(
    `INSERT INTO preferences
       (user_id, default_product_id, delivery_address, city, contact_person,
        contact_phone, sector, notify_email, notify_price, notify_marketing, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       default_product_id = excluded.default_product_id,
       delivery_address   = excluded.delivery_address,
       city               = excluded.city,
       contact_person     = excluded.contact_person,
       contact_phone      = excluded.contact_phone,
       sector             = excluded.sector,
       notify_email       = excluded.notify_email,
       notify_price       = excluded.notify_price,
       notify_marketing   = excluded.notify_marketing,
       updated_at         = datetime('now')`,
  ).run(
    user.id,
    d.defaultProductId && d.defaultProductId > 0 ? d.defaultProductId : null,
    d.deliveryAddress ?? null,
    d.city ?? null,
    d.contactPerson ?? null,
    d.contactPhone ?? null,
    sector,
    d.notifyEmail ? 1 : 0,
    d.notifyPrice ? 1 : 0,
    d.notifyMarketing ? 1 : 0,
  );

  if ((antes?.notify_marketing ?? 0) !== (d.notifyMarketing ? 1 : 0)) {
    registrarConsentimiento({
      userId: user.id,
      correo: user.email,
      finalidad: "comunicaciones",
      otorgado: Boolean(d.notifyMarketing),
    });
  }

  audit({
    actorId: user.id,
    actorName: user.name,
    action: "preferences.updated",
    entity: "user",
    entityId: user.id,
  });

  revalidatePath("/cuenta/preferencias");
  revalidatePath("/cuenta");
  return { ok: true };
}

/* ----------------------------------------------------------- perfil ------ */

const profileSchema = z.object({
  name: z.string().trim().min(3, "Escriba su nombre completo.").max(120),
  company: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(40).optional(),
  jobTitle: z.string().trim().max(120).optional(),
});

export async function updateProfileAction(
  _prev: AccountState,
  formData: FormData,
): Promise<AccountState> {
  const user = await requireUser();

  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
    company: formData.get("company") || undefined,
    phone: formData.get("phone") || undefined,
    jobTitle: formData.get("jobTitle") || undefined,
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0])] = issue.message;
    }
    return { fieldErrors };
  }

  const d = parsed.data;
  db.prepare(
    "UPDATE users SET name = ?, company = ?, phone = ?, job_title = ? WHERE id = ?",
  ).run(
    d.name,
    d.company ?? null,
    d.phone ?? null,
    d.jobTitle ?? null,
    user.id,
  );

  audit({
    actorId: user.id,
    actorName: d.name,
    action: "profile.updated",
    entity: "user",
    entityId: user.id,
  });

  // Sus datos cambiaron: el sistema de clientes externo tiene que saberlo.
  if (user.role === "customer" && user.status === "active") avisarCliente(user.id);

  revalidatePath("/cuenta/perfil");
  return { ok: true };
}

/* -------------------------------------------------------- contraseña ---- */

const passwordSchema = z
  .object({
    current: z.string().min(1, "Ingrese su contraseña actual."),
    next: z
      .string()
      .min(8, "La nueva contraseña debe tener al menos 8 caracteres.")
      .refine((v) => !contrasenaDemasiadoLarga(v), AVISO_CONTRASENA_LARGA),
    confirm: z.string(),
  })
  .refine((d) => d.next === d.confirm, {
    path: ["confirm"],
    message: "Las contraseñas no coinciden.",
  });

export async function changePasswordAction(
  _prev: AccountState,
  formData: FormData,
): Promise<AccountState> {
  const user = await requireUser();

  const parsed = passwordSchema.safeParse({
    current: formData.get("current"),
    next: formData.get("next"),
    confirm: formData.get("confirm"),
  });

  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0]);
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { fieldErrors };
  }

  const row = db
    .prepare("SELECT password_hash FROM users WHERE id = ?")
    .get(user.id) as { password_hash: string } | undefined;

  // Con una sesión robada, este formulario serviría para adivinar la
  // contraseña actual y quedarse con la cuenta. Mismo límite que al entrar.
  const ip = await direccionCliente();
  const bloqueo = comprobarPermitido("cambio", user.email, ip);
  if (bloqueo) return { error: bloqueo };

  if (!row || !bcrypt.compareSync(parsed.data.current, row.password_hash)) {
    registrarFallo("cambio", user.email, ip);
    return { fieldErrors: { current: "La contraseña actual no es correcta." } };
  }
  registrarAcierto("cambio", user.email);

  // La contraseña nueva no puede ser la de siempre: cambiarla por la misma da
  // la sensación de haber hecho algo sin haber hecho nada.
  if (bcrypt.compareSync(parsed.data.next, row.password_hash)) {
    return {
      fieldErrors: { next: "La contraseña nueva tiene que ser distinta de la actual." },
    };
  }

  // Se sella el momento del cambio. A partir de aquí, cualquier vale de sesión
  // firmado antes deja de valer: es lo que hace que cambiar la contraseña
  // expulse a quien la hubiera conseguido, y no solo impida futuros ingresos.
  db.prepare(
    `UPDATE users
        SET password_hash = ?, password_changed_at = datetime('now'),
            debe_cambiar_contrasena = 0
      WHERE id = ?`,
  ).run(hashPassword(parsed.data.next), user.id);

  const marca = db
    .prepare("SELECT password_changed_at FROM users WHERE id = ?")
    .get(user.id) as { password_changed_at: string };

  // Y se vuelve a firmar el vale de esta pestaña, que si no quedaría caducado
  // junto con los demás: quien cambia su contraseña no espera que lo echen.
  const store = await cookies();
  store.set(
    SESSION_COOKIE,
    await signSession({
      uid: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      pwd: marcaContrasena(marca.password_changed_at),
    }),
    cookieOptions,
  );

  audit({
    actorId: user.id,
    actorName: user.name,
    action: "password.changed",
    entity: "user",
    entityId: user.id,
    detail: "las demás sesiones quedaron cerradas",
  });

  return { ok: true };
}

/* -------------------------------------------- pedir unirse a la empresa -- */

/**
 * Para la cuenta cuyo RUC coincide con una empresa que se dio de alta después
 * de registrarse. Pide; no vincula. Lo decide administración.
 */
export async function pedirUnirseAction(): Promise<void> {
  const user = await requireRole("customer");
  const empresa = empresaQuePuedePedir(user);
  if (!empresa) return;
  crearPedidoEmpresa(user.id, empresa.id);
  audit({
    actorId: user.id,
    actorName: user.name,
    action: "empresa.pedida",
    entity: "empresa",
    entityId: empresa.id,
    detail: `${user.email} pide unirse a ${empresa.nombre}`,
  });
  revalidatePath("/cuenta", "layout");
  revalidatePath("/admin/empresas");
}
