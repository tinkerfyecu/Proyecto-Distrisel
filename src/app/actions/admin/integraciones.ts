"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { guardarClientesExternos, reiniciarIntentos } from "@/lib/data";
import { proveedorClientes } from "@/lib/integraciones";
import { procesarPendientes } from "@/lib/integraciones/procesar";

/** Enviar ya lo pendiente, incluidos los que se rindieron tras varios fallos. */
export async function enviarPendientesAction(): Promise<void> {
  const admin = await requireRole("admin");
  reiniciarIntentos();
  const r = await procesarPendientes();
  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "integracion.envio_manual",
    entity: "integracion",
    detail: `${r.enviados} enviados, ${r.fallidos} con error`,
  });
  revalidatePath("/admin/integraciones");
}

/** Traer la lista de clientes del sistema conectado, si lo permite. */
export async function traerClientesAction(): Promise<void> {
  const admin = await requireRole("admin");
  const proveedor = proveedorClientes();
  if (!proveedor?.traerClientes) return;
  let detalle: string;
  try {
    const n = guardarClientesExternos(proveedor.nombre.toLowerCase().replace(/\s+/g, ""), await proveedor.traerClientes());
    detalle = `${n} clientes recibidos de ${proveedor.nombre}`;
  } catch (e) {
    detalle = `No se pudo traer la lista de ${proveedor.nombre}: ${(e as Error).message}`;
  }
  audit({
    actorId: admin.id,
    actorName: admin.name,
    action: "integracion.clientes_traidos",
    entity: "integracion",
    detail: detalle.slice(0, 300),
  });
  revalidatePath("/admin/integraciones");
}
