import Link from "next/link";
import type { HTMLAttributes, ReactNode } from "react";

/* ------------------------------------------------------------- insignias -- */

export function Badge({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`badge ${className || "border-border-base bg-surface-muted text-fg-muted"}`}
    >
      {children}
    </span>
  );
}

/* --------------------------------------------------------------- tarjetas -- */

export function Card({
  children,
  className = "",
  as: Tag = "div",
  ...resto
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article" | "li";
} & Omit<HTMLAttributes<HTMLElement>, "className" | "children">) {
  // El resto pasa tal cual —atributos data-*, aria-*, id—: antes se perdían
  // en silencio, porque TypeScript deja escribir data-* en cualquier componente.
  return (
    <Tag className={`card ${className}`} {...resto}>
      {children}
    </Tag>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "default",
  href,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: "default" | "warn" | "danger" | "good";
  href?: string;
}) {
  const toneRing: Record<string, string> = {
    default: "",
    warn: "ring-1 ring-amber-400/40",
    danger: "ring-1 ring-red-400/40",
    good: "ring-1 ring-emerald-400/40",
  };
  const toneText: Record<string, string> = {
    default: "text-fg",
    warn: "text-amber-600 dark:text-amber-400",
    danger: "text-red-600 dark:text-red-400",
    good: "text-emerald-600 dark:text-emerald-400",
  };

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
          {label}
        </p>
        {icon && <span className="text-fg-subtle">{icon}</span>}
      </div>
      <p className={`mt-2 text-3xl font-bold tabular-nums ${toneText[tone]}`}>
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-fg-subtle">{hint}</p>}
      {href && (
        <p className="atajo-flecha mt-2 text-xs font-semibold text-brand-600 dark:text-brand-400" aria-hidden>
          Ver →
        </p>
      )}
    </>
  );

  const cls = `card p-5 ${toneRing[tone]} ${href ? "card-hover tarjeta-atajo block" : ""}`;
  return href ? (
    <Link href={href} className={cls}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/* -------------------------------------------------------------- secciones -- */

export function SectionHeading({
  eyebrow,
  title,
  description,
  center = false,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  center?: boolean;
}) {
  return (
    <div className={`max-w-2xl ${center ? "mx-auto text-center" : ""}`}>
      {eyebrow && (
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-brand-600 dark:text-brand-400">
          {eyebrow}
        </p>
      )}
      <h2 className="text-balance text-3xl font-bold sm:text-4xl">{title}</h2>
      {description && (
        <p className="mt-3 text-pretty text-base leading-relaxed text-fg-muted">
          {description}
        </p>
      )}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {description && (
          <p className="mt-1.5 text-sm text-fg-muted">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/* ----------------------------------------------------------- estado vacío -- */

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      {icon && (
        <div className="mb-4 grid h-12 w-12 place-items-center rounded-full bg-surface-muted text-fg-subtle">
          {icon}
        </div>
      )}
      <p className="font-semibold text-fg">{title}</p>
      {description && (
        <p className="mt-1.5 max-w-sm text-sm text-fg-muted">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/* ----------------------------------------------------------------- avisos -- */

export function Alert({
  tone = "info",
  title,
  children,
}: {
  tone?: "info" | "success" | "warn" | "danger";
  title?: string;
  children?: ReactNode;
}) {
  const tones: Record<string, string> = {
    info: "border-brand-200 bg-brand-50 text-brand-900 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-200",
    success:
      "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200",
    warn: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
    danger:
      "border-red-200 bg-red-50 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200",
  };
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? "mt-1" : ""}>{children}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------- avatar -- */

export function Avatar({
  name,
  size = "md",
  tone = "brand",
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  tone?: "brand" | "accent" | "muted";
}) {
  const sizes = {
    sm: "h-7 w-7 text-[0.625rem]",
    md: "h-9 w-9 text-xs",
    lg: "h-12 w-12 text-sm",
  };
  const tones = {
    brand: "bg-brand-600 text-white",
    accent: "bg-accent-500 text-amber-950",
    muted: "bg-surface-muted text-fg-muted border border-border-base",
  };
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full font-bold ${sizes[size]} ${tones[tone]}`}
      aria-hidden="true"
    >
      {letters}
    </span>
  );
}
