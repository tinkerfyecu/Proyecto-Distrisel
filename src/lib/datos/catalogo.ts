import "server-only";
import { db } from "../db";
import type { Faq, Product, Spec } from "../types";

/** Productos del catálogo y preguntas frecuentes. */

/* ------------------------------------------------------------- productos -- */

export function listProducts(includeInactive = false): Product[] {
  const where = includeInactive ? "" : "WHERE active = 1";
  return db
    .prepare(`SELECT * FROM products ${where} ORDER BY sort_order, name`)
    .all() as Product[];
}

export function getProductBySlug(slug: string): Product | null {
  return (
    (db.prepare("SELECT * FROM products WHERE slug = ?").get(slug) as
      | Product
      | undefined) ?? null
  );
}

export function getProduct(id: number): Product | null {
  return (
    (db.prepare("SELECT * FROM products WHERE id = ?").get(id) as
      | Product
      | undefined) ?? null
  );
}

/** Los campos `specs` y `sectors` se guardan como JSON. */
export function parseSpecs(product: Product): Spec[] {
  try {
    const parsed = JSON.parse(product.specs);
    return Array.isArray(parsed) ? (parsed as Spec[]) : [];
  } catch {
    return [];
  }
}

export function parseSectors(product: Product): string[] {
  try {
    const parsed = JSON.parse(product.sectors);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ FAQs -- */

export function listFaqs(includeInactive = false): Faq[] {
  const where = includeInactive ? "" : "WHERE active = 1";
  return db
    .prepare(`SELECT * FROM faqs ${where} ORDER BY sort_order, id`)
    .all() as Faq[];
}
