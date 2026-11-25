"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveProductAction, type AdminState } from "@/app/actions/admin";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import { SECTORES_CATALOGO } from "@/lib/catalogo-inicial";
import { HOJAS_SEGURIDAD } from "@/lib/hojas-seguridad";

const initial: AdminState = {};

export interface ProductFormValues {
  id?: number;
  slug: string;
  name: string;
  tagline: string;
  category: string;
  summary: string;
  characteristics: string;
  uses: string;
  sectors: string;
  unit: string;
  minOrder: number;
  accent: string;
  sortOrder: number;
  active: boolean;
  sector: string | null;
  hojaSeguridad: string | null;
}

export function ProductForm({ product }: { product?: ProductFormValues }) {
  const [state, action] = useActionState(saveProductAction, initial);
  const err = state.fieldErrors ?? {};
  const editing = Boolean(product?.id);

  return (
    <form action={action} className="space-y-6">
      {product?.id && (
        <input type="hidden" name="productId" value={product.id} />
      )}

      {state.ok && (
        <Alert tone="success">
          {editing
            ? "El producto se actualizó y ya está visible en el sitio."
            : "El producto se creó correctamente."}
        </Alert>
      )}
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">
            Nombre
          </label>
          <input
            id="name"
            name="name"
            required
            className="input"
            defaultValue={product?.name}
            aria-invalid={Boolean(err.name)}
          />
          <FieldError message={err.name} />
        </div>

        <div>
          <label className="label" htmlFor="slug">
            Enlace (slug)
          </label>
          <input
            id="slug"
            name="slug"
            required
            className="input font-mono"
            defaultValue={product?.slug}
            placeholder="diesel-2"
            aria-invalid={Boolean(err.slug)}
          />
          <FieldError message={err.slug} />
          <p className="mt-1 text-xs text-fg-subtle">
            La ficha quedará en /productos/<em>enlace</em>.
          </p>
        </div>

        <div className="sm:col-span-2">
          <label className="label" htmlFor="tagline">
            Descripción corta
          </label>
          <input
            id="tagline"
            name="tagline"
            className="input"
            defaultValue={product?.tagline}
            placeholder="Producto de mayor demanda del sector industrial y naviero"
          />
        </div>

        <div>
          <label className="label" htmlFor="category">
            Categoría
          </label>
          <input
            id="category"
            name="category"
            className="input"
            defaultValue={product?.category ?? "Combustible"}
            placeholder="Diesel, Gasolina, Fuel Oil…"
          />
          <p className="mt-1 text-xs text-fg-subtle">
            No se enseña en la ficha: la leen los buscadores.
          </p>
        </div>

        <div>
          <label className="label" htmlFor="sector">
            Sector
          </label>
          <select
            id="sector"
            name="sector"
            required
            className="select"
            defaultValue={product?.sector ?? ""}
            aria-invalid={Boolean(err.sector)}
          >
            <option value="" disabled>
              Elija el sector…
            </option>
            {SECTORES_CATALOGO.map((s) => (
              <option key={s.clave} value={s.clave}>
                {s.nombre}
              </option>
            ))}
          </select>
          <FieldError message={err.sector} />
          <p className="mt-1 text-xs text-fg-subtle">
            El catálogo agrupa los productos por sector.
          </p>
        </div>

        <div>
          <label className="label" htmlFor="hojaSeguridad">
            Hoja de seguridad
          </label>
          <select
            id="hojaSeguridad"
            name="hojaSeguridad"
            className="select"
            defaultValue={product?.hojaSeguridad ?? ""}
            aria-invalid={Boolean(err.hojaSeguridad)}
          >
            <option value="">Sin hoja publicada</option>
            {HOJAS_SEGURIDAD.map((h) => (
              <option key={h.clave} value={h.clave}>
                {h.titulo} (EP PETROECUADOR)
              </option>
            ))}
          </select>
          <FieldError message={err.hojaSeguridad} />
          <p className="mt-1 text-xs text-fg-subtle">
            La que se abre desde la ficha del producto.
          </p>
        </div>

        <div>
          <label className="label" htmlFor="accent">
            Color de acento
          </label>
          <select
            id="accent"
            name="accent"
            className="select"
            defaultValue={product?.accent ?? "brand"}
          >
            <option value="brand">Azul</option>
            <option value="accent">Ámbar</option>
          </select>
        </div>

        <div>
          <label className="label" htmlFor="unit">
            Unidad de venta
          </label>
          <input
            id="unit"
            name="unit"
            className="input"
            defaultValue={product?.unit ?? "galón"}
          />
        </div>

        <div>
          <label className="label" htmlFor="minOrder">
            Volumen mínimo referencial
          </label>
          <input
            id="minOrder"
            name="minOrder"
            type="number"
            min="0"
            className="input"
            defaultValue={product?.minOrder ?? 0}
          />
        </div>

        <div>
          <label className="label" htmlFor="sortOrder">
            Orden de aparición
          </label>
          <input
            id="sortOrder"
            name="sortOrder"
            type="number"
            min="0"
            className="input"
            defaultValue={product?.sortOrder ?? 0}
          />
        </div>

        <div className="flex items-end">
          <label className="flex cursor-pointer items-center gap-2.5 pb-2.5 text-sm">
            <input
              type="checkbox"
              name="active"
              defaultChecked={product?.active ?? true}
              className="h-4 w-4 rounded border-border-strong accent-[var(--color-brand-600)]"
            />
            Visible en el sitio público
          </label>
        </div>
      </div>

      <div>
        <label className="label" htmlFor="summary">
          Resumen
        </label>
        <textarea
          id="summary"
          name="summary"
          required
          className="textarea"
          defaultValue={product?.summary}
          placeholder="Dos o tres frases que expliquen para qué sirve el producto."
          aria-invalid={Boolean(err.summary)}
        />
        <FieldError message={err.summary} />
      </div>

      <div>
        <label className="label" htmlFor="characteristics">
          Características
        </label>
        <textarea
          id="characteristics"
          name="characteristics"
          className="textarea !min-h-[10rem]"
          defaultValue={product?.characteristics}
        />
        <p className="mt-1 text-xs text-fg-subtle">
          Separe los párrafos con una línea en blanco.
        </p>
      </div>

      <div>
        <label className="label" htmlFor="uses">
          Usos
        </label>
        <textarea
          id="uses"
          name="uses"
          className="textarea !min-h-[8rem]"
          defaultValue={product?.uses}
        />
      </div>

      <div>
        <label className="label" htmlFor="sectors">
          Sectores
        </label>
        <input
          id="sectors"
          name="sectors"
          className="input"
          defaultValue={product?.sectors}
          placeholder="Industrial, Naviero de cabotaje, Generación eléctrica"
        />
        <p className="mt-1 text-xs text-fg-subtle">
          Sepárelos con comas.
        </p>
      </div>

      <div className="flex flex-wrap gap-3 border-t border-border-base pt-6">
        <SubmitButton pendingLabel="Guardando…">
          {editing ? "Guardar cambios" : "Crear producto"}
        </SubmitButton>
        <Link href="/admin/productos" className="btn btn-outline">
          Volver al listado
        </Link>
      </div>
    </form>
  );
}
