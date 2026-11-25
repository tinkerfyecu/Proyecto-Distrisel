"use client";

import { useActionState, useState } from "react";
import { saveFaqAction, type AdminState } from "@/app/actions/admin";
import { FieldError, SubmitButton } from "@/components/forms";
import { Alert } from "@/components/ui";
import type { Faq } from "@/lib/types";

const initial: AdminState = {};

function Fields({
  faq,
  errors,
  categories,
}: {
  faq?: Faq;
  errors: Record<string, string>;
  categories: string[];
}) {
  const id = faq?.id ?? "nueva";
  return (
    <div className="space-y-4">
      <div>
        <label className="label" htmlFor={`question-${id}`}>
          Pregunta
        </label>
        <input
          id={`question-${id}`}
          name="question"
          required
          className="input"
          defaultValue={faq?.question}
          aria-invalid={Boolean(errors.question)}
        />
        <FieldError message={errors.question} />
      </div>

      <div>
        <label className="label" htmlFor={`answer-${id}`}>
          Respuesta
        </label>
        <textarea
          id={`answer-${id}`}
          name="answer"
          required
          className="textarea !min-h-[8rem]"
          defaultValue={faq?.answer}
          aria-invalid={Boolean(errors.answer)}
        />
        <FieldError message={errors.answer} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`category-${id}`}>
            Categoría
          </label>
          <input
            id={`category-${id}`}
            name="category"
            required
            list="faq-categorias"
            className="input"
            defaultValue={faq?.category ?? "General"}
          />
          <datalist id="faq-categorias">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <FieldError message={errors.category} />
        </div>

        <div>
          <label className="label" htmlFor={`sort-${id}`}>
            Orden
          </label>
          <input
            id={`sort-${id}`}
            name="sortOrder"
            type="number"
            min="0"
            className="input"
            defaultValue={faq?.sort_order ?? 999}
          />
        </div>
      </div>
    </div>
  );
}

/** Edición en línea de una pregunta existente. */
export function FaqEditor({
  faq,
  categories,
}: {
  faq: Faq;
  categories: string[];
}) {
  const [state, action] = useActionState(saveFaqAction, initial);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="faqId" value={faq.id} />
      {state.ok && <Alert tone="success">Pregunta actualizada.</Alert>}
      {state.error && <Alert tone="danger">{state.error}</Alert>}
      <Fields faq={faq} errors={state.fieldErrors ?? {}} categories={categories} />
      <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Guardando…">
        Guardar cambios
      </SubmitButton>
    </form>
  );
}

/** Alta de una pregunta nueva. */
export function NewFaqForm({ categories }: { categories: string[] }) {
  const [state, action] = useActionState(saveFaqAction, initial);
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="btn btn-primary"
      >
        Nueva pregunta
      </button>
    );
  }

  return (
    <div className="card w-full p-6">
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">Nueva pregunta frecuente</h2>
          <p className="mt-1 text-sm text-fg-muted">
            Aparecerá en la página pública y el asistente virtual podrá usarla
            para responder.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="btn btn-ghost btn-sm"
        >
          Cerrar
        </button>
      </div>

      {state.ok && <Alert tone="success">La pregunta se publicó.</Alert>}
      {state.error && <Alert tone="danger">{state.error}</Alert>}

      <form action={action} className="mt-4 space-y-4">
        <Fields errors={state.fieldErrors ?? {}} categories={categories} />
        <SubmitButton pendingLabel="Publicando…">Publicar pregunta</SubmitButton>
      </form>
    </div>
  );
}
