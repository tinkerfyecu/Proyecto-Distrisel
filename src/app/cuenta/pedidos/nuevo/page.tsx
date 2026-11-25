import Link from "next/link";
import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import {
  ESTADOS_EN_CURSO,
  getEmpresa,
  getPreferences,
  listProducts,
  solicitudesVisibles,
} from "@/lib/data";
import { OrderForm } from "./order-form";
import { formatDate, formatQuantity, orderStatusClasses } from "@/lib/format";
import { ORDER_STATUS_LABEL } from "@/lib/types";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Nueva solicitud" };

export default async function NuevoPedidoPage() {
  const user = await requireRole("customer");
  const prefs = getPreferences(user.id);
  const empresa = user.empresa_id ? getEmpresa(user.empresa_id) : null;
  // Lo que ya está en marcha, a la vista antes de escribir nada: la forma más
  // barata de no pedir dos veces es ver lo pedido antes de empezar.
  const enCurso = empresa
    ? solicitudesVisibles(user).filter((o) =>
        (ESTADOS_EN_CURSO as readonly string[]).includes(o.status),
      )
    : [];
  const products = listProducts().map((p) => ({
    id: p.id,
    name: p.name,
    unit: p.unit,
    minOrder: p.min_order,
    tagline: p.tagline,
  }));

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Nueva solicitud de combustible"
        description="Indique el producto, el volumen y el punto de entrega. Le enviaremos la cotización con las condiciones aplicables."
      />

      {user.status === "pending" && (
        <div className="mb-6">
          <Alert tone="warn" title="Cuenta en revisión">
            Su cuenta aún no está habilitada para pedidos. Estamos verificando la
            documentación de su empresa; mientras tanto puede{" "}
            <Link href="/cuenta/cotizaciones/nueva" className="font-semibold underline">pedir una cotización</Link>
            {" "}y negociarla. Si necesita avanzar con urgencia, abra un ticket de soporte.
          </Alert>
        </div>
      )}

      {enCurso.length > 0 && (
        <section data-en-curso className="card mb-6 p-5">
          <h2 className="text-sm font-bold">En curso en {empresa?.nombre}</h2>
          <p className="mt-1 text-xs text-fg-subtle">
            Antes de pedir, compruebe que nadie de su empresa lo pidió ya.
          </p>
          <ul className="mt-3 divide-y divide-[color:var(--border)]">
            {enCurso.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <span className="font-mono text-xs font-semibold">{o.code}</span>{" "}
                  · {o.product_name} · {formatQuantity(o.quantity, o.unit)}
                  <span className="text-fg-subtle">
                    {" "}
                    · {o.user_id === user.id ? "usted" : o.customer_name}
                    {o.delivery_date && ` · entrega ${formatDate(o.delivery_date)}`}
                  </span>
                </span>
                <Badge className={orderStatusClasses(o.status)}>
                  {ORDER_STATUS_LABEL[o.status]}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card className="p-6 sm:p-8">
        <OrderForm
          products={products}
          defaultProductId={prefs?.default_product_id ?? undefined}
          defaultAddress={prefs?.delivery_address ?? undefined}
        />
      </Card>

      <p className="mt-6 text-sm leading-relaxed text-fg-subtle">
        Enviar una solicitud no constituye una orden de compra. El precio y la
        disponibilidad se confirman en la cotización que emite nuestro equipo
        comercial.
      </p>
    </div>
  );
}
