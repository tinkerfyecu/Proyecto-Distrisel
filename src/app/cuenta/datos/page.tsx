import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { consentimientosDe, solicitudesDerechosDe } from "@/lib/data";
import { DERECHOS, DIAS_RESPUESTA, FINALIDADES, type TipoDerecho } from "@/lib/privacidad";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge, Card, PageHeader } from "@/components/ui";
import { SolicitarDerecho } from "./solicitar-form";

export const metadata: Metadata = { title: "Mis datos" };

const ESTADO = {
  pendiente: { texto: "Pendiente", clase: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300" },
  atendida: { texto: "Atendida", clase: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300" },
  rechazada: { texto: "Rechazada", clase: "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-300" },
};

/**
 * Los derechos de la LOPDP, sin escribir a nadie: descargar los datos al
 * momento, ver qué consentimientos se dieron, y pedir lo demás con su plazo a
 * la vista.
 */
export default async function MisDatosPage() {
  const user = await requireRole("customer");
  const solicitudes = solicitudesDerechosDe(user.id);
  const consentimientos = consentimientosDe(user.id);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Mis datos"
        description="Sus derechos sobre sus datos personales, según la Ley Orgánica de Protección de Datos Personales del Ecuador."
      />

      <Card className="p-6">
        <h2 className="text-lg font-bold">Descargar todo lo que tenemos de usted</h2>
        <p className="mt-1 text-sm text-fg-muted">
          Su cuenta, preferencias, solicitudes, tickets, conversaciones con el asistente y
          consentimientos, en un archivo JSON que puede abrir o llevar a otro proveedor
          (acceso y portabilidad, arts. 13 y 17). Al momento, sin esperar a nadie.
        </p>
        <a href="/cuenta/datos/descargar" className="btn btn-primary mt-4" data-descargar-datos>
          Descargar mis datos
        </a>
      </Card>

      <Card className="p-6">
        <h2 className="text-lg font-bold">Lo que puede pedirnos</h2>
        <ul className="mt-3 space-y-2 text-sm text-fg-muted">
          {(Object.entries(DERECHOS) as [TipoDerecho, (typeof DERECHOS)[TipoDerecho]][]).map(([clave, d]) => (
            <li key={clave}>
              <span className="font-semibold text-fg">{d.nombre}</span> (art. {d.articulo}): {d.texto}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-fg-muted">
          Las comunicaciones comerciales se activan y desactivan en{" "}
          <Link href="/cuenta/preferencias" className="font-semibold text-brand-600 hover:underline dark:text-brand-400">
            Preferencias
          </Link>
          , sin pedirlo a nadie.
        </p>
        <div className="mt-5 border-t border-border-base pt-5">
          <SolicitarDerecho
            dias={DIAS_RESPUESTA}
            opciones={Object.entries(DERECHOS).map(([valor, d]) => ({ valor, etiqueta: `${d.nombre} (art. ${d.articulo})` }))}
          />
        </div>
      </Card>

      {solicitudes.length > 0 && (
        <Card className="p-6">
          <h2 className="text-lg font-bold">Sus solicitudes</h2>
          <ul className="mt-3 divide-y divide-[color:var(--border)]" data-mis-solicitudes>
            {solicitudes.map((s) => (
              <li key={s.id} className="py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{DERECHOS[s.tipo].nombre}</span>
                  <Badge className={ESTADO[s.estado].clase}>{ESTADO[s.estado].texto}</Badge>
                </div>
                <p className="mt-1 text-xs text-fg-subtle">
                  Enviada el {formatDateTime(s.creada)}
                  {s.estado === "pendiente" && ` · respuesta a más tardar el ${formatDate(s.vence)}`}
                </p>
                {s.respuesta && <p className="mt-2 text-fg-muted">{s.respuesta}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="p-6">
        <h2 className="text-lg font-bold">Consentimientos que nos dio</h2>
        {consentimientos.length === 0 ? (
          <p className="mt-2 text-sm text-fg-subtle">No hay ninguno registrado.</p>
        ) : (
          <ul className="mt-3 space-y-1 text-sm text-fg-muted" data-consentimientos>
            {consentimientos.map((c, i) => (
              <li key={i}>
                {c.otorgado ? "Aceptó" : "Retiró"}: {FINALIDADES[c.finalidad]} ·{" "}
                <span className="text-fg-subtle">
                  {formatDateTime(c.creado)}, política del {c.version}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-fg-subtle">
          Puede retirar un consentimiento cuando quiera, sin dar razones (art. 8). Lo hecho
          antes de retirarlo sigue siendo válido. Ver la{" "}
          <Link href="/politica-de-datos" className="underline">
            política de protección de datos
          </Link>
          .
        </p>
      </Card>
    </div>
  );
}
