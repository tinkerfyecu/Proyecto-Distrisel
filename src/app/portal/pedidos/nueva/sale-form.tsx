"use client";

import { useActionState, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { createStaffOrderAction, type OrderState } from "@/app/actions/orders";
import { Alert } from "@/components/ui";
import { CANALES, ETIQUETA_CANAL } from "@/lib/types";

export interface ClienteOpcion {
  id: number;
  name: string;
  company: string | null;
  status: string;
  direccion: string | null;
  productoHabitual: number | null;
}

export interface ProductoOpcion {
  id: number;
  name: string;
  unit: string;
  minOrder: number;
}

export interface EjecutivoOpcion {
  id: number;
  name: string;
}

const ESTADOS = [
  ["pendiente", "Pendiente — todavía sin cotizar"],
  ["cotizado", "Cotizada — enviada al cliente"],
  ["confirmado", "Confirmada — el cliente aceptó"],
  ["despachado", "Despachada — en camino"],
  ["entregado", "Entregada — despacho cumplido"],
] as const;

const fmtDinero = new Intl.NumberFormat("es-EC", {
  style: "currency",
  currency: "USD",
});

function Boton() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary" disabled={pending}>
      {pending ? "Registrando…" : "Registrar venta"}
    </button>
  );
}

export function SaleForm({
  clientes,
  productos,
  ejecutivos,
  yoId,
}: {
  clientes: ClienteOpcion[];
  productos: ProductoOpcion[];
  ejecutivos: EjecutivoOpcion[];
  yoId: number;
}) {
  const [state, action] = useActionState<OrderState, FormData>(
    createStaffOrderAction,
    {},
  );

  const [clienteId, setClienteId] = useState<string>("");
  const [productoId, setProductoId] = useState<string>(String(productos[0]?.id ?? ""));
  const [cantidad, setCantidad] = useState("5000");
  const [precio, setPrecio] = useState("");
  const [direccion, setDireccion] = useState("");

  const cliente = clientes.find((c) => String(c.id) === clienteId);
  const producto = productos.find((p) => String(p.id) === productoId);

  // El total se calcula a la vista: es el número que el ejecutivo confirma por
  // teléfono, y verlo antes de guardar evita cotizaciones con un cero de más.
  const total = useMemo(() => {
    const q = Number(cantidad);
    const p = Number(precio);
    if (!q || !p || Number.isNaN(q) || Number.isNaN(p)) return null;
    return Math.round(q * p * 100) / 100;
  }, [cantidad, precio]);

  const bajoMinimo =
    producto && Number(cantidad) > 0 && Number(cantidad) < producto.minOrder;

  /** Al elegir cliente se traen sus datos guardados; se pueden cambiar. */
  function elegirCliente(id: string) {
    setClienteId(id);
    const c = clientes.find((x) => String(x.id) === id);
    if (!c) return;
    if (c.direccion) setDireccion(c.direccion);
    if (c.productoHabitual) setProductoId(String(c.productoHabitual));
  }

  if (state.ok && state.code) {
    return (
      <Alert tone="success" title={`Venta ${state.code} registrada`}>
        <p>La solicitud ya aparece en la cola y en el panel del cliente.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/portal/pedidos" className="btn btn-outline btn-sm">
            Ver las solicitudes
          </Link>
          <Link href="/portal/pedidos/nueva" className="btn btn-primary btn-sm">
            Registrar otra
          </Link>
        </div>
      </Alert>
    );
  }

  const err = state.fieldErrors ?? {};

  return (
    <form action={action} className="grid gap-5">
      {state.error && <Alert tone="warn" title="No se pudo registrar">{state.error}</Alert>}

      <div>
        <label htmlFor="customerId" className="label">
          Cliente
        </label>
        <select
          id="customerId"
          name="customerId"
          className="input"
          value={clienteId}
          onChange={(e) => elegirCliente(e.target.value)}
          required
        >
          <option value="">Seleccione el cliente…</option>
          {clientes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.company ? `${c.company} — ${c.name}` : c.name}
              {c.status === "pending" ? " (en revisión)" : ""}
            </option>
          ))}
        </select>
        {err.customerId && <p className="mt-1 text-sm text-red-600">{err.customerId}</p>}
        {cliente?.status === "pending" && (
          <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
            Esta cuenta sigue en revisión. Puede registrar la venta, pero conviene
            cerrar antes el expediente.
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="productId" className="label">
            Producto
          </label>
          <select
            id="productId"
            name="productId"
            className="input"
            value={productoId}
            onChange={(e) => setProductoId(e.target.value)}
            required
          >
            {productos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {err.productId && <p className="mt-1 text-sm text-red-600">{err.productId}</p>}
        </div>

        <div>
          <label htmlFor="quantity" className="label">
            Volumen ({producto?.unit === "galón" ? "galones" : producto?.unit ?? "galones"})
          </label>
          <input
            id="quantity"
            name="quantity"
            type="number"
            min="1"
            // `step="any"`: con un paso fijo el navegador rechaza en silencio
            // cualquier volumen que no caiga justo en la rejilla —12.000 con
            // paso de 100 desde 1 es inválido— y el formulario no se envía.
            // Aquí el personal necesita poder escribir el número que sea.
            step="any"
            className="input"
            value={cantidad}
            onChange={(e) => setCantidad(e.target.value)}
            required
          />
          {err.quantity && <p className="mt-1 text-sm text-red-600">{err.quantity}</p>}
          {bajoMinimo && !err.quantity && (
            <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
              Por debajo del mínimo referencial ({producto!.minOrder}). Puede
              registrarla igual; queda anotado en la bitácora.
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="unitPrice" className="label">
            Precio por {producto?.unit ?? "galón"} (USD)
          </label>
          <input
            id="unitPrice"
            name="unitPrice"
            type="number"
            min="0"
            step="0.0001"
            className="input"
            placeholder="Déjelo vacío si aún no hay precio"
            value={precio}
            onChange={(e) => setPrecio(e.target.value)}
          />
          {err.unitPrice && <p className="mt-1 text-sm text-red-600">{err.unitPrice}</p>}
        </div>
        <div className="flex flex-col justify-end">
          <div className="rounded-xl border border-border-base bg-surface-muted px-4 py-3">
            <div className="text-xs text-fg-subtle">Total de la venta</div>
            <div className="text-xl font-extrabold tabular-nums">
              {total == null ? "Sin cotizar" : fmtDinero.format(total)}
            </div>
          </div>
        </div>
      </div>

      <div>
        <label htmlFor="deliveryAddress" className="label">
          Punto de entrega
        </label>
        <input
          id="deliveryAddress"
          name="deliveryAddress"
          className="input"
          value={direccion}
          onChange={(e) => setDireccion(e.target.value)}
          placeholder="Planta, muelle o dirección de descarga"
          required
        />
        {err.deliveryAddress && (
          <p className="mt-1 text-sm text-red-600">{err.deliveryAddress}</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="deliveryDate" className="label">
            Fecha de entrega
          </label>
          <input id="deliveryDate" name="deliveryDate" type="date" className="input" />
        </div>
        <div>
          <label htmlFor="channel" className="label">
            Llegó por
          </label>
          <select id="channel" name="channel" className="input" defaultValue="telefono">
            {CANALES.map((c) => (
              <option key={c} value={c}>
                {ETIQUETA_CANAL[c]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="assignedTo" className="label">
            Responsable
          </label>
          <select id="assignedTo" name="assignedTo" className="input" defaultValue={yoId}>
            {ejecutivos.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <label htmlFor="status" className="label">
          Estado inicial
        </label>
        <select id="status" name="status" className="input" defaultValue="cotizado">
          {ESTADOS.map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
        <p className="mt-1 text-sm text-fg-subtle">
          Sin precio la venta se guarda como pendiente, porque no hay cotización
          que el cliente pueda aceptar.
        </p>
      </div>

      <div>
        <label htmlFor="notes" className="label">
          Notas del despacho
        </label>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          className="input"
          placeholder="Nave, tanque, restricciones de acceso, precalentamiento…"
        />
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border-base pt-5">
        <Boton />
        <Link href="/portal/pedidos" className="btn btn-outline">
          Cancelar
        </Link>
      </div>
    </form>
  );
}
