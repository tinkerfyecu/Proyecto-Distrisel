import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { listFaqs } from "@/lib/data";
import { deleteFaqAction } from "@/app/actions/admin";
import { FaqEditor, NewFaqForm } from "./faq-forms";
import { Alert, Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Preguntas frecuentes" };

export default async function AdminFaqsPage() {
  await requireRole("admin");
  const faqs = listFaqs(true);
  const categories = [...new Set(faqs.map((f) => f.category))];

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Preguntas frecuentes"
        description="Estas respuestas alimentan la página pública y la base de conocimiento del asistente virtual."
      />

      <div className="mb-6">
        <NewFaqForm categories={categories} />
      </div>

      <div className="mb-6">
        <Alert tone="info">
          El asistente virtual consulta estas preguntas en cada conversación. Si
          una respuesta cambia aquí, el asistente la usa de inmediato.
        </Alert>
      </div>

      <ul className="space-y-3">
        {faqs.map((faq) => (
          <li key={faq.id}>
            <Card
              as="article"
              className="group overflow-hidden"
            >
              <details className="[&_summary::-webkit-details-marker]:hidden">
                <summary className="flex cursor-pointer list-none items-start justify-between gap-4 p-5">
                  <div className="min-w-0">
                    <p className="font-semibold">{faq.question}</p>
                    <p className="mt-1 text-xs text-fg-subtle">
                      {faq.category} · orden {faq.sort_order}
                    </p>
                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-fg-muted">
                      {faq.answer}
                    </p>
                  </div>
                  <span className="btn btn-outline btn-sm shrink-0">Editar</span>
                </summary>

                <div className="border-t border-border-base bg-surface-muted p-5">
                  <FaqEditor faq={faq} categories={categories} />

                  <form
                    action={deleteFaqAction}
                    className="mt-5 border-t border-border-base pt-4"
                  >
                    <input type="hidden" name="faqId" value={faq.id} />
                    <button
                      type="submit"
                      className="btn btn-ghost btn-sm text-red-600 dark:text-red-400"
                    >
                      Eliminar esta pregunta
                    </button>
                  </form>
                </div>
              </details>
            </Card>
          </li>
        ))}
      </ul>

      <p className="mt-8 text-sm text-fg-subtle">
        Vea cómo quedan en la{" "}
        <Link
          href="/preguntas-frecuentes"
          className="font-semibold text-brand-600 hover:underline dark:text-brand-400"
        >
          página pública de preguntas frecuentes
        </Link>
        .
      </p>
    </div>
  );
}
