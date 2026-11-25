"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit, db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import type { AdminState } from "./estado";
import { HOJAS_SEGURIDAD } from "@/lib/hojas-seguridad";

/* --------------------------------------------------------- productos ----- */

const productSchema = z.object({
  productId: z.coerce.number().int().optional(),
  slug: z
    .string()
    .trim()
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "Use solo minúsculas, números y guiones.",
    )
    .max(80),
  name: z.string().trim().min(2, "Escriba el nombre.").max(120),
  tagline: z.string().trim().max(200).optional(),
  category: z.string().trim().max(60).optional(),
  summary: z.string().trim().min(20, "Escriba un resumen.").max(1200),
  characteristics: z.string().trim().max(6000).optional(),
  uses: z.string().trim().max(6000).optional(),
  sectors: z.string().trim().max(600).optional(),
  unit: z.string().trim().max(30).optional(),
  minOrder: z.coerce.number().int().min(0).optional(),
  accent: z.enum(["brand", "accent"]).optional(),
  sortOrder: z.coerce.number().int().min(0).optional(),
  active: z.coerce.boolean().optional(),
  // El catálogo se ordena por sector: sin él, el producto acabaría en «Otros
  // productos», así que se pide siempre. La hoja puede faltar (el Fuel Oil).
  sector: z.enum(["industrial", "naviero"], { message: "Elija el sector." }),
  hojaSeguridad: z
    .string()
    .refine((v) => v === "" || HOJAS_SEGURIDAD.some((h) => h.clave === v), "Esa hoja de seguridad no existe.")
    .optional(),
});

export async function saveProductAction(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const admin = await requireRole("admin");

  const parsed = productSchema.safeParse({
    productId: formData.get("productId") || undefined,
    slug: formData.get("slug"),
    name: formData.get("name"),
    tagline: formData.get("tagline") || undefined,
    category: formData.get("category") || undefined,
    summary: formData.get("summary"),
    characteristics: formData.get("characteristics") || undefined,
    uses: formData.get("uses") || undefined,
    sectors: formData.get("sectors") || undefined,
    unit: formData.get("unit") || undefined,
    minOrder: formData.get("minOrder") || undefined,
    accent: formData.get("accent") || undefined,
    sortOrder: formData.get("sortOrder") || undefined,
    active: formData.get("active") === "on",
    sector: formData.get("sector"),
    hojaSeguridad: formData.get("hojaSeguridad") ?? "",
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
  // Los sectores se capturan como lista separada por comas y se guardan en JSON.
  const sectors = JSON.stringify(
    (d.sectors ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );

  const clash = db
    .prepare("SELECT id FROM products WHERE slug = ? AND id IS NOT ?")
    .get(d.slug, d.productId ?? null) as { id: number } | undefined;
  if (clash) {
    return { fieldErrors: { slug: "Ya existe un producto con este enlace." } };
  }

  try {
    if (d.productId) {
      db.prepare(
        `UPDATE products
            SET slug = ?, name = ?, tagline = ?, category = ?, summary = ?,
                characteristics = ?, uses = ?, sectors = ?, unit = ?,
                min_order = ?, accent = ?, sort_order = ?, active = ?,
                sector = ?, hoja_seguridad = ?
          WHERE id = ?`,
      ).run(
        d.slug,
        d.name,
        d.tagline ?? "",
        d.category ?? "Combustible",
        d.summary,
        d.characteristics ?? "",
        d.uses ?? "",
        sectors,
        d.unit ?? "galón",
        d.minOrder ?? 0,
        d.accent ?? "brand",
        d.sortOrder ?? 0,
        d.active ? 1 : 0,
        d.sector,
        d.hojaSeguridad || null,
        d.productId,
      );
    } else {
      db.prepare(
        `INSERT INTO products
           (slug, name, tagline, category, summary, characteristics, uses,
            sectors, unit, min_order, accent, sort_order, active, specs,
            sector, hoja_seguridad)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
      ).run(
        d.slug,
        d.name,
        d.tagline ?? "",
        d.category ?? "Combustible",
        d.summary,
        d.characteristics ?? "",
        d.uses ?? "",
        sectors,
        d.unit ?? "galón",
        d.minOrder ?? 0,
        d.accent ?? "brand",
        d.sortOrder ?? 0,
        d.active ? 1 : 0,
        d.sector,
        d.hojaSeguridad || null,
      );
    }
  } catch (error) {
    console.error("No se pudo guardar el producto:", error);
    return { error: "No se pudo guardar el producto." };
  }

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: d.productId ? "product.updated" : "product.created",
    entity: "product",
    entityId: d.slug,
    detail: d.name,
  });

  revalidatePath("/admin/productos");
  revalidatePath("/productos");
  revalidatePath(`/productos/${d.slug}`);
  revalidatePath("/");
  return { ok: true };
}

export async function toggleProductAction(formData: FormData) {
  const admin = await requireRole("admin");
  const productId = Number(formData.get("productId"));
  if (!Number.isInteger(productId)) return;

  db.prepare(
    "UPDATE products SET active = CASE active WHEN 1 THEN 0 ELSE 1 END WHERE id = ?",
  ).run(productId);

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "product.toggled",
    entity: "product",
    entityId: productId,
  });

  revalidatePath("/admin/productos");
  revalidatePath("/productos");
}

/* -------------------------------------------------------------- FAQs ----- */

const faqSchema = z.object({
  faqId: z.coerce.number().int().optional(),
  question: z.string().trim().min(8, "Escriba la pregunta.").max(300),
  answer: z.string().trim().min(20, "Escriba la respuesta.").max(4000),
  category: z.string().trim().min(2).max(60),
  sortOrder: z.coerce.number().int().min(0).optional(),
});

export async function saveFaqAction(
  _prev: AdminState,
  formData: FormData,
): Promise<AdminState> {
  const admin = await requireRole("admin");

  const parsed = faqSchema.safeParse({
    faqId: formData.get("faqId") || undefined,
    question: formData.get("question"),
    answer: formData.get("answer"),
    category: formData.get("category"),
    sortOrder: formData.get("sortOrder") || undefined,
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
  if (d.faqId) {
    db.prepare(
      "UPDATE faqs SET question = ?, answer = ?, category = ?, sort_order = ? WHERE id = ?",
    ).run(d.question, d.answer, d.category, d.sortOrder ?? 0, d.faqId);
  } else {
    db.prepare(
      "INSERT INTO faqs (question, answer, category, sort_order, active) VALUES (?, ?, ?, ?, 1)",
    ).run(d.question, d.answer, d.category, d.sortOrder ?? 999);
  }

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: d.faqId ? "faq.updated" : "faq.created",
    entity: "faq",
    entityId: d.faqId ?? d.question.slice(0, 40),
  });

  // El asistente virtual lee estas preguntas, así que su base de conocimiento
  // se actualiza junto con la página pública.
  revalidatePath("/admin/faqs");
  revalidatePath("/preguntas-frecuentes");
  return { ok: true };
}

export async function deleteFaqAction(formData: FormData) {
  const admin = await requireRole("admin");
  const faqId = Number(formData.get("faqId"));
  if (!Number.isInteger(faqId)) return;

  db.prepare("DELETE FROM faqs WHERE id = ?").run(faqId);

  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "faq.deleted",
    entity: "faq",
    entityId: faqId,
  });

  revalidatePath("/admin/faqs");
  revalidatePath("/preguntas-frecuentes");
}
