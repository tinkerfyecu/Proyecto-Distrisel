"use client";

import { useId, useState } from "react";

/**
 * Gráficos de la analítica.
 *
 * Todo es SVG en línea: no hay ninguna librería de gráficos, así que no
 * engordan el JavaScript que llega al navegador. Los colores salen de los
 * tokens del tema, de modo que el mismo gráfico se lee en claro y en oscuro.
 *
 * La serie temporal es de una sola magnitud, así que va en un solo tono y no
 * necesita leyenda: el título dice qué se está mirando. Las barras de origen y
 * de páginas ordenan por tamaño, que ya es la comparación; repartir colores por
 * categoría gastaría el canal de identidad en repetir lo que dice la longitud.
 * El reparto por dispositivo sí es de identidad —tres partes de un todo— y usa
 * tres tonos validados, con etiqueta directa en cada uno.
 */

const EJE = "var(--fg-subtle)";
const TRAZO = "var(--color-brand-600)";

function formatearNumero(n: number): string {
  return new Intl.NumberFormat("es-EC").format(n);
}

/* ------------------------------------------------------- serie de visitas -- */

export interface PuntoSerie {
  dia: string;
  visitas: number;
  vistas: number;
}

const DIA_CORTO = new Intl.DateTimeFormat("es-EC", {
  day: "numeric",
  month: "short",
  timeZone: "America/Guayaquil",
});

/**
 * Visitas por día: área con línea encima y un punto destacado en el último
 * valor. Al pasar el ratón aparece una guía vertical con el dato del día.
 */
export function SerieVisitas({ datos }: { datos: PuntoSerie[] }) {
  const id = useId();
  const [activo, setActivo] = useState<number | null>(null);

  if (datos.length === 0) return null;

  const W = 760;
  const H = 220;
  const M = { arriba: 16, derecha: 12, abajo: 26, izquierda: 38 };
  const anchoUtil = W - M.izquierda - M.derecha;
  const altoUtil = H - M.arriba - M.abajo;

  const maximo = Math.max(...datos.map((d) => d.visitas), 1);
  // Techo redondeado hacia arriba para que la etiqueta superior sea un número
  // limpio y la línea no toque el borde del área de dibujo.
  const paso = Math.max(1, Math.ceil(maximo / 4 / 5) * 5);
  const techo = paso * 4;

  const x = (i: number) =>
    M.izquierda + (datos.length === 1 ? anchoUtil / 2 : (i / (datos.length - 1)) * anchoUtil);
  const y = (v: number) => M.arriba + altoUtil - (v / techo) * altoUtil;

  const linea = datos.map((d, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(d.visitas)}`).join(" ");
  const area = `${linea} L${x(datos.length - 1)},${M.arriba + altoUtil} L${x(0)},${M.arriba + altoUtil} Z`;

  const ticks = [0, paso, paso * 2, paso * 3, techo];
  // Como mucho seis etiquetas en el eje de fechas, o se solapan.
  const cadaCuantas = Math.max(1, Math.ceil(datos.length / 6));

  const punto = activo != null ? datos[activo] : null;

  return (
    <figure className="m-0">
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label={`Visitas diarias de los últimos ${datos.length} días`}
          onMouseLeave={() => setActivo(null)}
          onMouseMove={(ev) => {
            const caja = ev.currentTarget.getBoundingClientRect();
            const px = ((ev.clientX - caja.left) / caja.width) * W;
            const i = Math.round(((px - M.izquierda) / anchoUtil) * (datos.length - 1));
            setActivo(Math.min(datos.length - 1, Math.max(0, i)));
          }}
        >
          <defs>
            <linearGradient id={`relleno-${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={TRAZO} stopOpacity="0.28" />
              <stop offset="100%" stopColor={TRAZO} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={M.izquierda}
                x2={W - M.derecha}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--border)"
                strokeWidth="1"
              />
              <text x={M.izquierda - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={EJE}>
                {t}
              </text>
            </g>
          ))}

          <path d={area} fill={`url(#relleno-${id})`} />
          <path d={linea} fill="none" stroke={TRAZO} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />

          {datos.map((d, i) =>
            i % cadaCuantas === 0 || i === datos.length - 1 ? (
              <text key={d.dia} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill={EJE}>
                {DIA_CORTO.format(new Date(d.dia + "T12:00:00"))}
              </text>
            ) : null,
          )}

          {/* Último valor siempre marcado: es el que se busca al abrir. */}
          <circle
            cx={x(datos.length - 1)}
            cy={y(datos[datos.length - 1].visitas)}
            r="4"
            fill={TRAZO}
            stroke="var(--surface)"
            strokeWidth="2"
          />

          {activo != null && (
            <g>
              <line
                x1={x(activo)}
                x2={x(activo)}
                y1={M.arriba}
                y2={M.arriba + altoUtil}
                stroke={TRAZO}
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={x(activo)}
                cy={y(datos[activo].visitas)}
                r="5"
                fill={TRAZO}
                stroke="var(--surface)"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>

        {punto && (
          <div
            className="pointer-events-none absolute top-2 rounded-lg border border-border-base bg-surface px-3 py-2 text-xs shadow-soft"
            style={{
              left: `${(x(activo!) / W) * 100}%`,
              transform: `translateX(${activo! > datos.length / 2 ? "-108%" : "8%"})`,
            }}
          >
            <div className="font-semibold">
              {DIA_CORTO.format(new Date(punto.dia + "T12:00:00"))}
            </div>
            <div className="mt-0.5 tabular-nums text-fg-muted">
              {formatearNumero(punto.visitas)} visitas · {formatearNumero(punto.vistas)} páginas
            </div>
          </div>
        )}
      </div>

      {/* La tabla es el plan B de accesibilidad y de impresión. */}
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-fg-subtle">Ver los datos en tabla</summary>
        <div className="mt-2 max-h-56 overflow-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <th className="p-1 text-left font-semibold text-fg-subtle">Día</th>
                <th className="p-1 text-right font-semibold text-fg-subtle">Visitas</th>
                <th className="p-1 text-right font-semibold text-fg-subtle">Páginas</th>
              </tr>
            </thead>
            <tbody>
              {datos.map((d) => (
                <tr key={d.dia}>
                  <td className="p-1">{DIA_CORTO.format(new Date(d.dia + "T12:00:00"))}</td>
                  <td className="p-1 text-right tabular-nums">{d.visitas}</td>
                  <td className="p-1 text-right tabular-nums">{d.vistas}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/* ------------------------------------------------------ barras ordenadas -- */

export interface FilaBarra {
  etiqueta: string;
  valor: number;
  nota?: string;
  formato?: "numero" | "dinero";
}

const fmtDinero = new Intl.NumberFormat("es-EC", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/** Ranking horizontal: un solo tono, porque lo que compara es la longitud. */
export function BarrasRanking({
  filas,
  sufijo = "visitas",
}: {
  filas: FilaBarra[];
  sufijo?: string;
}) {
  const total = filas.reduce((s, f) => s + f.valor, 0);
  const maximo = Math.max(...filas.map((f) => f.valor), 1);

  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {filas.map((f) => {
        const porcentaje = total ? Math.round((f.valor / total) * 100) : 0;
        return (
          <li key={f.etiqueta}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate font-medium">{f.etiqueta}</span>
              <span className="shrink-0 tabular-nums text-fg-muted">
                {f.formato === "dinero" ? fmtDinero.format(f.valor) : formatearNumero(f.valor)}
                <span className="ml-1.5 text-xs text-fg-subtle">{porcentaje}%</span>
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-muted">
              <div
                className="h-full rounded-full bg-brand-600 dark:bg-brand-400"
                style={{ width: `${Math.max(2, (f.valor / maximo) * 100)}%` }}
                title={`${formatearNumero(f.valor)} ${sufijo}`}
              />
            </div>
            {f.nota && <p className="mt-1 text-xs text-fg-subtle">{f.nota}</p>}
          </li>
        );
      })}
    </ul>
  );
}

/* --------------------------------------------------- reparto por partes -- */

export interface Parte {
  etiqueta: string;
  valor: number;
}

/**
 * Tres tonos validados para separación de daltonismo sobre las superficies de
 * Distrisel (ΔE 9.2 en claro, 9.4 en oscuro). Cada tramo lleva además su
 * etiqueta y su porcentaje, así que el color nunca es el único indicio.
 */
const TONOS_PARTES = [
  { claro: "#2a78d6", oscuro: "#3987e5" },
  { claro: "#eb6834", oscuro: "#d95926" },
  { claro: "#1baf7a", oscuro: "#199e70" },
];

export function BarraPartes({ partes }: { partes: Parte[] }) {
  const total = partes.reduce((s, p) => s + p.valor, 0);
  if (!total) return null;

  return (
    <div>
      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full">
        {partes.map((p, i) => (
          <div
            key={p.etiqueta}
            className="h-full first:rounded-l-full last:rounded-r-full"
            style={{
              width: `${(p.valor / total) * 100}%`,
              background: `var(--parte-${i})`,
            }}
          />
        ))}
      </div>
      <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0">
        {partes.map((p, i) => (
          <li key={p.etiqueta} className="flex items-center gap-2 text-sm">
            <span
              aria-hidden="true"
              className="size-2.5 shrink-0 rounded-sm"
              style={{ background: `var(--parte-${i})` }}
            />
            <span className="grow">{p.etiqueta}</span>
            <span className="tabular-nums text-fg-muted">
              {formatearNumero(p.valor)}
              <span className="ml-1.5 text-xs text-fg-subtle">
                {Math.round((p.valor / total) * 100)}%
              </span>
            </span>
          </li>
        ))}
      </ul>
      <style>{`
        :root { ${TONOS_PARTES.map((t, i) => `--parte-${i}: ${t.claro};`).join(" ")} }
        @media (prefers-color-scheme: dark) {
          :root:not([data-theme="light"]) { ${TONOS_PARTES.map((t, i) => `--parte-${i}: ${t.oscuro};`).join(" ")} }
        }
        :root[data-theme="dark"] { ${TONOS_PARTES.map((t, i) => `--parte-${i}: ${t.oscuro};`).join(" ")} }
      `}</style>
    </div>
  );
}

/* ------------------------------------------------------- serie mensual --- */

export interface PuntoMes {
  mes: string;
  ingresos: number;
  volumen: number;
  pedidos: number;
}

const MES_CORTO = new Intl.DateTimeFormat("es-EC", {
  month: "short",
  timeZone: "America/Guayaquil",
});

/**
 * Columnas por mes. Dinero y galones son magnitudes distintas, así que cada
 * una va en su propio gráfico con el mismo eje de tiempo: dos escalas en un
 * solo par de ejes es la forma más fácil de mentir con un gráfico.
 */
export function SerieMensual({
  datos,
  campo,
  formato,
}: {
  datos: PuntoMes[];
  campo: "ingresos" | "volumen";
  formato: "dinero" | "numero";
}) {
  const [activo, setActivo] = useState<number | null>(null);
  if (!datos.length) return null;

  const valor = (p: PuntoMes) => (campo === "ingresos" ? p.ingresos : p.volumen);
  const escribir = (n: number) =>
    formato === "dinero" ? fmtDinero.format(n) : formatearNumero(Math.round(n));

  const maximo = Math.max(...datos.map(valor), 1);
  const W = 520;
  const H = 200;
  const M = { arriba: 12, derecha: 8, abajo: 24, izquierda: 8 };
  const alto = H - M.arriba - M.abajo;
  const ancho = (W - M.izquierda - M.derecha) / datos.length;
  // 2px de aire entre columnas: el separador que las lee como piezas distintas.
  const barra = Math.max(4, ancho - 6);

  const punto = activo != null ? datos[activo] : null;
  const totalPeriodo = datos.reduce((s, p) => s + valor(p), 0);

  return (
    <figure className="m-0">
      <div className="mb-2 text-sm text-fg-muted">
        Total del periodo:{" "}
        <strong className="tabular-nums text-fg">{escribir(totalPeriodo)}</strong>
      </div>
      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label={`${campo === "ingresos" ? "Ventas" : "Volumen"} por mes`}
          onMouseLeave={() => setActivo(null)}
        >
          <line
            x1={M.izquierda}
            x2={W - M.derecha}
            y1={M.arriba + alto}
            y2={M.arriba + alto}
            stroke="var(--border)"
            strokeWidth="1"
          />
          {datos.map((p, i) => {
            const v = valor(p);
            const h = v > 0 ? Math.max(3, (v / maximo) * alto) : 0;
            const x = M.izquierda + i * ancho + (ancho - barra) / 2;
            return (
              <g key={p.mes} onMouseEnter={() => setActivo(i)}>
                {/* Zona sensible de altura completa: apuntar a una columna baja
                    con el ratón es incómodo si el blanco es la columna misma. */}
                <rect
                  x={M.izquierda + i * ancho}
                  y={M.arriba}
                  width={ancho}
                  height={alto}
                  fill="transparent"
                />
                {h > 0 && (
                  <rect
                    x={x}
                    y={M.arriba + alto - h}
                    width={barra}
                    height={h}
                    rx="3"
                    fill="var(--color-brand-600)"
                    opacity={activo == null || activo === i ? 1 : 0.45}
                  />
                )}
                {(i % Math.ceil(datos.length / 6) === 0 || i === datos.length - 1) && (
                  <text
                    x={M.izquierda + i * ancho + ancho / 2}
                    y={H - 7}
                    textAnchor="middle"
                    fontSize="10"
                    fill={EJE}
                  >
                    {MES_CORTO.format(new Date(p.mes + "-15T12:00:00"))}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {punto && (
          <div
            className="pointer-events-none absolute top-0 rounded-lg border border-border-base bg-surface px-3 py-2 text-xs shadow-soft"
            style={{
              left: `${((M.izquierda + activo! * ancho + ancho / 2) / W) * 100}%`,
              transform: `translateX(${activo! > datos.length / 2 ? "-105%" : "5%"})`,
            }}
          >
            <div className="font-semibold">
              {new Intl.DateTimeFormat("es-EC", {
                month: "long",
                year: "numeric",
                timeZone: "America/Guayaquil",
              }).format(new Date(punto.mes + "-15T12:00:00"))}
            </div>
            <div className="mt-0.5 tabular-nums text-fg-muted">
              {escribir(valor(punto))} · {punto.pedidos} solicitudes
            </div>
          </div>
        )}
      </div>
    </figure>
  );
}

/* ------------------------------------------------------------- embudo ---- */

export interface EtapaEmbudo {
  estado: string;
  pedidos: number;
}

/**
 * Etapas del recorrido de una solicitud. El orden importa —una etapa va
 * después de otra—, así que esto es una escala ordinal: un solo tono en pasos
 * de claridad monótona, no colores de categoría. Los pasos salen de la rampa
 * secuencial azul y están comprobados en ambos temas.
 */
const RAMPA_EMBUDO = {
  claro: ["#86b6ef", "#5598e7", "#2a78d6", "#1c5cab", "#104281"],
  oscuro: ["#184f95", "#256abf", "#3987e5", "#6da7ec", "#9ec5f4"],
};

export function Embudo({ etapas }: { etapas: EtapaEmbudo[] }) {
  const maximo = Math.max(...etapas.map((e) => e.pedidos), 1);

  return (
    <div>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {etapas.map((e, i) => {
          const pct = Math.round((e.pedidos / maximo) * 100);
          const anterior = i > 0 ? etapas[i - 1].pedidos : null;
          const caida = anterior && anterior > 0 ? Math.round(((anterior - e.pedidos) / anterior) * 100) : 0;
          return (
            <li key={e.estado} className="flex items-center gap-2 sm:gap-3">
              <span className="w-20 shrink-0 text-sm font-medium sm:w-28">{e.estado}</span>
              <div className="relative h-7 min-w-0 flex-1 overflow-hidden rounded-md bg-surface-muted">
                <div
                  className="h-full rounded-md"
                  style={{
                    width: `${Math.max(2, pct)}%`,
                    background: `var(--embudo-${i})`,
                  }}
                />
              </div>
              <span className="w-16 shrink-0 text-right text-sm tabular-nums sm:w-24">
                {formatearNumero(e.pedidos)}
                {caida > 0 && (
                  <span className="ml-1.5 text-xs text-fg-subtle">−{caida}%</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <style>{`
        :root { ${RAMPA_EMBUDO.claro.map((c, i) => `--embudo-${i}: ${c};`).join(" ")} }
        @media (prefers-color-scheme: dark) {
          :root:not([data-theme="light"]) { ${RAMPA_EMBUDO.oscuro.map((c, i) => `--embudo-${i}: ${c};`).join(" ")} }
        }
        :root[data-theme="dark"] { ${RAMPA_EMBUDO.oscuro.map((c, i) => `--embudo-${i}: ${c};`).join(" ")} }
      `}</style>
    </div>
  );
}
