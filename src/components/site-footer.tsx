import Link from "next/link";
import { Logo } from "./logo";
import { getSettings } from "@/lib/db";
import { telHref } from "@/lib/format";
import { listProducts } from "@/lib/data";
import { SECTORES_CATALOGO } from "@/lib/catalogo-inicial";

// El Ministerio de Energía y el del Ambiente se fusionaron en el Ministerio de
// Ambiente y Energía (Decreto Ejecutivo 94): un solo enlace en lugar de dos.
const ENTES = [
  { label: "Ministerio de Ambiente y Energía", href: "https://www.ambienteyenergia.gob.ec/" },
  { label: "EP PETROECUADOR", href: "https://www.eppetroecuador.ec" },
  { label: "Agencia de Regulación y Control de Energía", href: "https://www.controlrecursosyenergia.gob.ec/" },
];

export function SiteFooter() {
  const s = getSettings();
  const year = new Date().getFullYear();
  // Del catálogo, no escritos aquí: un producto nuevo o retirado desde
  // administración aparece o desaparece también del pie.
  const productos = listProducts();

  return (
    <footer className="mt-24 border-t border-border-base bg-bg-elevated">
      <div className="container-page py-14">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-fg-muted">
              {s.company_legal ??
                "Distrisel S.A. — Comercializadora de Combustible del Ecuador"}
            </p>
            <p className="mt-3 text-sm text-fg-muted">
              Distribuimos combustible al sector industrial y naviero del
              Ecuador de manera responsable.
            </p>
          </div>

          {SECTORES_CATALOGO.map((sector) => (
            <div key={sector.clave} data-pie-sector={sector.clave}>
              <h3 className="text-sm font-bold">
                <Link className="hover:text-brand-600 dark:hover:text-brand-400" href={`/productos#${sector.clave}`}>
                  {sector.nombre}
                </Link>
              </h3>
              <ul className="mt-3 space-y-2 text-sm text-fg-muted">
                {productos
                  .filter((p) => p.sector === sector.clave)
                  .map((p) => (
                    <li key={p.id}>
                      <Link className="hover:text-fg" href={`/productos/${p.slug}`}>
                        {p.name}
                      </Link>
                    </li>
                  ))}
              </ul>
            </div>
          ))}

          <div>
            <h3 className="text-sm font-bold">Plataforma</h3>
            <ul className="mt-3 space-y-2 text-sm text-fg-muted">
              <li>
                <Link className="hover:text-fg" href="/nosotros">
                  Sobre nosotros
                </Link>
              </li>
              <li>
                <Link className="hover:text-fg" href="/servicios">
                  Servicios
                </Link>
              </li>
              <li>
                <Link
                  className="hover:text-fg"
                  href="/preguntas-frecuentes"
                >
                  Preguntas frecuentes
                </Link>
              </li>
              <li>
                <Link className="hover:text-fg" href="/ingresar">
                  Acceso de clientes
                </Link>
              </li>
              <li>
                <Link className="hover:text-fg" href="/registro">
                  Solicitar cuenta
                </Link>
              </li>
              <li>
                <Link className="hover:text-fg" href="/contacto">
                  Contacto
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold">Contacto</h3>
            <address className="mt-3 space-y-2 text-sm not-italic text-fg-muted">
              <p>{s.address}</p>
              <p>{s.city}</p>
              <p>
                PBX:{" "}
                <a className="hover:text-fg" href={telHref(s.phone_pbx)}>
                  {s.phone_pbx}
                </a>
              </p>
              <p>
                Celular:{" "}
                <a className="hover:text-fg" href={telHref(s.phone_mobile)}>
                  {s.phone_mobile}
                </a>
              </p>
              <p>
                <a className="hover:text-fg" href={`mailto:${s.email}`}>
                  {s.email}
                </a>
              </p>
              <p className="text-fg-subtle">{s.hours}</p>
            </address>
          </div>
        </div>

        <div className="mt-12 border-t border-border-base pt-7">
          <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
            Entes de control
          </p>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-fg-muted">
            {ENTES.map((e) => (
              <li key={e.href}>
                <a
                  href={e.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-fg"
                >
                  {e.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-border-base pt-6 text-xs text-fg-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {year} {s.company_legal ?? "Distrisel S.A."}. Todos los derechos
            reservados.
          </p>
          <Link href="/politica-de-datos" className="hover:text-fg">
            Políticas de protección de datos personales
          </Link>
        </div>
      </div>
    </footer>
  );
}
