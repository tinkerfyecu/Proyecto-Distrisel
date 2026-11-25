import type { Metadata } from "next";
import Link from "next/link";
import { requireRole } from "@/lib/auth";
import {
  ETIQUETA_DISPOSITIVO,
  ETIQUETA_FUENTE,
  hayDatosAnalitica,
  paginasMasVistas,
  referentes,
  resumenAnalitica,
  serieDiaria,
  visitasPorDispositivo,
  visitasPorFuente,
} from "@/lib/analytics";
import { Alert, Card, EmptyState, PageHeader } from "@/components/ui";
import { formatDuration } from "@/lib/format";
import { BarraPartes, BarrasRanking, SerieVisitas } from "@/components/dashboard/charts";

export const metadata: Metadata = { title: "Analítica" };
export const dynamic = "force-dynamic";

const RANGOS = [
  { dias: 7, etiqueta: "7 días" },
  { dias: 30, etiqueta: "30 días" },
  { dias: 90, etiqueta: "90 días" },
];

const fmt = new Intl.NumberFormat("es-EC");

/** Variación frente al periodo anterior de la misma duración. */
function variacion(actual: number, anterior: number): { texto: string; tono: string } | null {
  if (!anterior) return null;
  const pct = Math.round(((actual - anterior) / anterior) * 100);
  if (pct === 0) return { texto: "sin cambio", tono: "text-fg-subtle" };
  return {
    texto: `${pct > 0 ? "+" : ""}${pct} %`,
    tono: pct > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400",
  };
}

function Baldosa({
  valor,
  etiqueta,
  nota,
  cambio,
}: {
  valor: string;
  etiqueta: string;
  nota?: string;
  cambio: { texto: string; tono: string } | null;
}) {
  return (
    <Card className="p-4">
      <div className="text-2xl font-extrabold tracking-tight tabular-nums">{valor}</div>
      <div className="mt-0.5 text-sm text-fg-muted">{etiqueta}</div>
      <div className="mt-2 flex items-baseline gap-2 text-xs">
        {cambio && (
          <span className={`whitespace-nowrap font-semibold ${cambio.tono}`}>{cambio.texto}</span>
        )}
        <span className="text-fg-subtle">{nota ?? "frente al periodo anterior"}</span>
      </div>
    </Card>
  );
}

export default async function AnaliticaPage({
  searchParams,
}: {
  searchParams: Promise<{ dias?: string }>;
}) {
  await requireRole("admin");

  const { dias: diasParam } = await searchParams;
  const dias = RANGOS.some((r) => String(r.dias) === diasParam) ? Number(diasParam) : 30;

  const hayDatos = hayDatosAnalitica();
  const { actual, anterior } = resumenAnalitica(dias);
  const serie = serieDiaria(dias);
  const fuentes = visitasPorFuente(dias);
  const sitios = referentes(dias);
  const paginas = paginasMasVistas(dias);
  const dispositivos = visitasPorDispositivo(dias);

  const selector = (
    <div className="flex gap-1 rounded-lg border border-border-base p-1">
      {RANGOS.map((r) => (
        <Link
          key={r.dias}
          href={`/admin/analitica?dias=${r.dias}`}
          className={`rounded-md px-3 py-1 text-sm font-semibold ${
            r.dias === dias
              ? "bg-brand-600 text-white"
              : "text-fg-muted hover:bg-surface-muted hover:text-fg"
          }`}
        >
          {r.etiqueta}
        </Link>
      ))}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Analítica del sitio"
        description={`Audiencia del sitio público en los últimos ${dias} días.`}
        actions={selector}
      />

      {!hayDatos ? (
        <Card className="p-6">
          <EmptyState
            title="Todavía no hay visitas registradas"
            description="La medición empieza en cuanto alguien entre al sitio público. Abra la portada en otra pestaña y vuelva aquí."
          />
        </Card>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Baldosa
              valor={fmt.format(actual.visitas)}
              etiqueta="Visitas"
              cambio={variacion(actual.visitas, anterior.visitas)}
            />
            <Baldosa
              valor={fmt.format(actual.vistas)}
              etiqueta="Páginas vistas"
              cambio={variacion(actual.vistas, anterior.vistas)}
            />
            <Baldosa
              valor={formatDuration(actual.duracionMediaSeg)}
              etiqueta="Tiempo medio por visita"
              cambio={variacion(actual.duracionMediaSeg, anterior.duracionMediaSeg)}
            />
            <Baldosa
              valor={`${actual.porcentajeUnaPagina} %`}
              etiqueta="Visitas de una sola página"
              nota={`${actual.paginasPorVisita} páginas por visita`}
              cambio={variacion(actual.porcentajeUnaPagina, anterior.porcentajeUnaPagina)}
            />
          </div>

          <Card className="mb-6 p-5">
            <h2 className="text-base font-bold">Visitas por día</h2>
            <p className="mb-4 mt-0.5 text-sm text-fg-muted">
              Pase el cursor por el gráfico para ver el detalle de cada día.
            </p>
            <SerieVisitas datos={serie} />
          </Card>

          {/* `items-start` para que cada tarjeta mida lo que mide su contenido:
              si no, la del reparto se estira hasta la altura de la otra. */}
          <div className="mb-6 grid items-start gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="text-base font-bold">De dónde llegan</h2>
              <p className="mb-4 mt-0.5 text-sm text-fg-muted">
                Procedencia de cada visita, clasificada por el dominio de origen.
              </p>
              {fuentes.length ? (
                <BarrasRanking
                  filas={fuentes.map((f) => ({
                    etiqueta: ETIQUETA_FUENTE[f.fuente] ?? f.fuente,
                    valor: f.visitas,
                  }))}
                />
              ) : (
                <p className="text-sm text-fg-subtle">Sin datos en este periodo.</p>
              )}

              {sitios.length > 0 && (
                <div className="mt-6 border-t border-border-base pt-4">
                  <h3 className="mb-3 text-sm font-bold">Sitios que nos enlazan</h3>
                  <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
                    {sitios.map((s) => (
                      <li key={s.host} className="flex justify-between gap-3">
                        <span className="truncate font-mono text-xs">{s.host}</span>
                        <span className="shrink-0 tabular-nums text-fg-muted">
                          {fmt.format(s.visitas)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-bold">Con qué entran</h2>
              <p className="mb-4 mt-0.5 text-sm text-fg-muted">
                Reparto de visitas por tipo de dispositivo.
              </p>
              <BarraPartes
                partes={dispositivos.map((d) => ({
                  etiqueta: ETIQUETA_DISPOSITIVO[d.dispositivo] ?? d.dispositivo,
                  valor: d.visitas,
                }))}
              />
            </Card>
          </div>

          <Card className="mb-6 p-5">
            <h2 className="text-base font-bold">Páginas más vistas</h2>
            <p className="mb-4 mt-0.5 text-sm text-fg-muted">
              Con el tiempo medio que pasa la gente en cada una.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border-base">
                    <th className="p-2 text-left text-xs font-bold uppercase tracking-wider text-fg-subtle">
                      Página
                    </th>
                    <th className="p-2 text-right text-xs font-bold uppercase tracking-wider text-fg-subtle">
                      Vistas
                    </th>
                    <th className="p-2 text-right text-xs font-bold uppercase tracking-wider text-fg-subtle">
                      Visitas
                    </th>
                    <th className="p-2 text-right text-xs font-bold uppercase tracking-wider text-fg-subtle">
                      Tiempo medio
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginas.map((p) => (
                    <tr key={p.path} className="border-b border-border-base last:border-0">
                      <td className="p-2">
                        <Link href={p.path} className="font-mono text-xs hover:underline">
                          {p.path}
                        </Link>
                      </td>
                      <td className="p-2 text-right tabular-nums">{fmt.format(p.vistas)}</td>
                      <td className="p-2 text-right tabular-nums text-fg-muted">
                        {fmt.format(p.visitas)}
                      </td>
                      <td className="p-2 text-right tabular-nums text-fg-muted">
                        {formatDuration(p.segundosMedios)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Alert tone="info" title="Cómo se mide">
        La medición es propia: los datos no salen del servidor de Distrisel y no
        interviene ningún servicio de terceros. No se usan cookies —la visita se
        agrupa con un identificador que vive en la pestaña y muere al cerrarla— ni
        se guarda la dirección IP; del sitio de procedencia se conserva solo el
        dominio. Quien navegue con la señal «no seguir» activada no se cuenta, y
        las páginas privadas del portal y de administración no se miden.
      </Alert>
    </div>
  );
}
