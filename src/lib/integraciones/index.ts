import "server-only";
import { configuracionListoSoft, listoSoftClientes, listoSoftFacturacion } from "./listosoft";
import type { ProveedorClientes, ProveedorFacturacion } from "./tipos";

/**
 * Qué sistema externo atiende cada cosa. Se elige con variables de entorno, no
 * con código: así se activa, se cambia o se apaga en la plataforma de
 * despliegue sin tocar nada.
 *
 *   INTEGRACION_CLIENTES     ninguna | listosoft
 *   INTEGRACION_FACTURACION  ninguna | listosoft
 *
 * Mientras diga «ninguna» (o no esté), lo que haya que enviar se queda en la
 * bandeja de salida esperando, y se podrá enviar cuando se conecte.
 *
 * Para añadir otro proveedor: un archivo como `listosoft.ts` que cumpla el
 * contrato de `tipos.ts`, y una línea en cada lista de abajo.
 */

type Clave = "ninguna" | "listosoft";

const CLIENTES: Record<Exclude<Clave, "ninguna">, ProveedorClientes> = { listosoft: listoSoftClientes };
const FACTURACION: Record<Exclude<Clave, "ninguna">, ProveedorFacturacion> = { listosoft: listoSoftFacturacion };

function elegido(variable: string): Clave {
  const v = (process.env[variable] ?? "ninguna").trim().toLowerCase();
  return v === "listosoft" ? "listosoft" : "ninguna";
}

/** Si al proveedor le falta configuración, qué falta; si no, null. */
function faltaConfiguracion(clave: Clave): string | null {
  if (clave === "listosoft") {
    if (configuracionListoSoft()) return null;
    const url = process.env.LISTOSOFT_URL?.trim();
    return url && process.env.LISTOSOFT_TOKEN?.trim()
      ? "LISTOSOFT_URL con https (por http viajarían en claro el token y los datos)"
      : "LISTOSOFT_URL y LISTOSOFT_TOKEN";
  }
  return null;
}

export function proveedorClientes(): ProveedorClientes | null {
  const c = elegido("INTEGRACION_CLIENTES");
  return c === "ninguna" || faltaConfiguracion(c) ? null : CLIENTES[c];
}

export function proveedorFacturacion(): ProveedorFacturacion | null {
  const c = elegido("INTEGRACION_FACTURACION");
  return c === "ninguna" || faltaConfiguracion(c) ? null : FACTURACION[c];
}

export interface EstadoIntegracion {
  que: "Clientes" | "Facturación";
  variable: string;
  elegido: Clave;
  activa: boolean;
  falta: string | null;
  nombre: string | null;
}

/** Para la página de Integraciones y la política de datos. */
export function estadoIntegraciones(): EstadoIntegracion[] {
  const fila = (que: EstadoIntegracion["que"], variable: string, nombre: (c: Clave) => string | null) => {
    const c = elegido(variable);
    const falta = faltaConfiguracion(c);
    return { que, variable, elegido: c, activa: c !== "ninguna" && !falta, falta, nombre: nombre(c) };
  };
  return [
    fila("Clientes", "INTEGRACION_CLIENTES", (c) => (c === "ninguna" ? null : CLIENTES[c].nombre)),
    fila("Facturación", "INTEGRACION_FACTURACION", (c) => (c === "ninguna" ? null : FACTURACION[c].nombre)),
  ];
}

export * from "./tipos";
