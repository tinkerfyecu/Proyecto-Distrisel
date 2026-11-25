import "server-only";
import {
  ErrorIntegracion,
  type ClienteExterno,
  type ProveedorClientes,
  type ProveedorFacturacion,
  type ResultadoFactura,
  type VentaExterna,
} from "./tipos";
import { direccionSegura } from "./direccion-segura";

/**
 * Conector con Listo Soft.
 *
 * ⚠ POR CONFIRMAR CON LA DOCUMENTACIÓN DE LISTO SOFT. Su API no está publicada,
 * así que las rutas, los nombres de campo y la forma de autenticarse de este
 * archivo son una suposición razonable, no la API real. Cuando Listo Soft
 * entregue su documentación, lo que hay que tocar está todo aquí:
 *
 *   RUTAS          las direcciones de cada operación, y cómo se busca
 *   cabeceras()    cómo se autentica (aquí, un token «Bearer»)
 *   aCliente()     cómo llama Listo Soft a cada dato de un cliente
 *   aFactura()     cómo espera una factura
 *   leer*()        qué devuelve y dónde viene el identificador
 *
 * Sin duplicados en Listo Soft. Un mismo cliente se manda más de una vez —al
 * habilitarlo, cada vez que cambia sus datos, y una vez por cada colega de la
 * misma empresa—, así que enviarCliente nunca crea a ciegas: si la plataforma ya
 * sabe qué registro es, lo actualiza (PUT); si no, lo busca por RUC o cédula
 * (GET ?identificacion=) y solo lo crea (POST) si no aparece. Con las facturas,
 * antes de reintentar se pregunta si el intento anterior llegó
 * (GET ?referencia=), y cada emisión lleva el código de la solicitud como clave
 * de idempotencia por si Listo Soft la admite.
 *
 * Confirmado por Distrisel: Listo Soft permite buscar clientes por RUC y
 * facturas por nuestra referencia. Falta la forma exacta —direcciones y nombres
 * de parámetro— y cómo se actualiza un cliente.
 *
 * El resto de la plataforma no sabe nada de Listo Soft: habla con el contrato
 * de `tipos.ts`, así que ajustar este archivo no rompe nada fuera de él.
 *
 * Variables de entorno: LISTOSOFT_URL (la dirección base de su API) y
 * LISTOSOFT_TOKEN (la credencial que le den). Sin las dos, no envía nada.
 */

const RUTAS = {
  clientes: "/clientes", // POR CONFIRMAR
  cliente: (id: string) => `/clientes/${encodeURIComponent(id)}`, // POR CONFIRMAR
  clientePorIdentificacion: (identificacion: string) =>
    `/clientes?identificacion=${encodeURIComponent(identificacion)}`, // POR CONFIRMAR
  facturas: "/facturas", // POR CONFIRMAR
  facturaPorReferencia: (codigo: string) =>
    `/facturas?referencia=${encodeURIComponent(codigo)}`, // POR CONFIRMAR
} as const;

/** Lo que tarda como máximo una llamada antes de darla por fallida. */
const ESPERA_MS = 15_000;

export function configuracionListoSoft(): { url: string; token: string } | null {
  const url = process.env.LISTOSOFT_URL?.trim().replace(/\/+$/, "");
  const token = process.env.LISTOSOFT_TOKEN?.trim();
  // Una dirección sin https cuenta como no configurada: mejor no enviar nada
  // que enviar el token y los datos en claro.
  return url && token && direccionSegura(url) ? { url, token } : null;
}

function cabeceras(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`, // POR CONFIRMAR: quizá otra cabecera o usuario y clave
    "Content-Type": "application/json",
    Accept: "application/json",
  };
}

/** Lo que vuelve cuando la respuesta es «no existe» y se pidió tolerarlo. */
const NO_EXISTE = Symbol("no existe");

async function solicitud(
  metodo: "GET" | "POST" | "PUT",
  ruta: string,
  cuerpo?: unknown,
  opciones: { claveIdempotencia?: string; tolerar404?: boolean } = {},
): Promise<unknown> {
  const conf = configuracionListoSoft();
  if (!conf) throw new ErrorIntegracion("Listo Soft no está configurado (LISTOSOFT_URL y LISTOSOFT_TOKEN).");
  let respuesta: Response;
  try {
    respuesta = await fetch(conf.url + ruta, {
      method: metodo,
      headers: {
        ...cabeceras(conf.token),
        // POR CONFIRMAR: si Listo Soft la admite, una petición repetida con la
        // misma clave no crea nada nuevo. Si no la admite, la ignora.
        ...(opciones.claveIdempotencia ? { "Idempotency-Key": opciones.claveIdempotencia } : {}),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(ESPERA_MS),
    });
  } catch (e) {
    throw new ErrorIntegracion(`No se pudo conectar con Listo Soft: ${(e as Error).message}`);
  }
  const texto = await respuesta.text();
  if (respuesta.status === 404 && opciones.tolerar404) return NO_EXISTE;
  if (!respuesta.ok) {
    // Se guarda un trozo de la respuesta para saber qué dijo, sin llenar la base.
    throw new ErrorIntegracion(`Listo Soft respondió ${respuesta.status}: ${texto.slice(0, 300)}`);
  }
  try {
    return texto ? JSON.parse(texto) : {};
  } catch {
    throw new ErrorIntegracion(`Listo Soft respondió algo que no es JSON: ${texto.slice(0, 200)}`);
  }
}

/* ---------------------------------------------- traducción de los datos -- */

// POR CONFIRMAR: los nombres de campo que use Listo Soft.
function aCliente(c: ClienteExterno): Record<string, unknown> {
  return {
    identificacion: c.identificacion,
    tipo_identificacion: c.tipoIdentificacion,
    razon_social: c.razonSocial,
    correo: c.correo,
    telefono: c.telefono,
    direccion: c.direccion,
    ciudad: c.ciudad,
    contacto: c.contacto,
  };
}

function aFactura(v: VentaExterna): Record<string, unknown> {
  return {
    referencia: v.codigo,
    fecha: v.fecha,
    cliente: aCliente(v.cliente),
    detalles: v.lineas.map((l) => ({
      codigo: l.codigo,
      descripcion: l.descripcion,
      cantidad: l.cantidad,
      unidad: l.unidad,
      precio_unitario: l.precioUnitario,
    })),
    subtotal: v.subtotal,
    moneda: v.moneda,
    observaciones: v.observaciones,
  };
}

/** El identificador puede venir con varios nombres; se acepta el primero que haya. */
function leerId(r: unknown): string | null {
  const o = (r ?? {}) as Record<string, unknown>;
  const v = o.id ?? o.codigo ?? o.identificador ?? (o.data as Record<string, unknown> | undefined)?.id;
  return v == null ? null : String(v);
}

function deCliente(o: Record<string, unknown>): ClienteExterno | null {
  const identificacion = String(o.identificacion ?? o.ruc ?? "").replace(/\D/g, "");
  const razonSocial = String(o.razon_social ?? o.nombre ?? "").trim();
  if (!identificacion || !razonSocial) return null;
  return {
    identificacion,
    tipoIdentificacion: identificacion.length === 13 ? "RUC" : "CEDULA",
    razonSocial,
    correo: (o.correo as string) ?? null,
    telefono: (o.telefono as string) ?? null,
    direccion: (o.direccion as string) ?? null,
    ciudad: (o.ciudad as string) ?? null,
    contacto: (o.contacto as string) ?? null,
  };
}

/** Traduce lo que llegue —de su API o de su aviso— a clientes de la plataforma. */
export function leerClientesListoSoft(r: unknown): ClienteExterno[] {
  const o = r as Record<string, unknown> | unknown[];
  const lista = Array.isArray(o) ? o : ((o?.clientes ?? o?.data ?? [o]) as unknown[]);
  return (Array.isArray(lista) ? lista : [])
    .map((x) => deCliente((x ?? {}) as Record<string, unknown>))
    .filter((c): c is ClienteExterno => c !== null);
}

/** Los elementos de una respuesta de búsqueda, venga como lista o envuelta. */
function elementos(r: unknown, clave: string): Record<string, unknown>[] {
  if (r === NO_EXISTE || r == null) return [];
  const o = r as Record<string, unknown> | unknown[];
  const lista = Array.isArray(o) ? o : (o[clave] ?? o.data ?? (leerId(o) ? [o] : []));
  return (Array.isArray(lista) ? lista : []) as Record<string, unknown>[];
}

/**
 * El registro que Listo Soft ya tiene con esa identificación, o null. Se vuelve
 * a comparar aquí la identificación porque, si su API no filtra, devolvería la
 * lista entera y se actualizaría el cliente equivocado.
 */
async function buscarClienteId(identificacion: string): Promise<string | null> {
  const r = await solicitud("GET", RUTAS.clientePorIdentificacion(identificacion), undefined, { tolerar404: true });
  const hallado = elementos(r, "clientes").find(
    (o) => String(o.identificacion ?? o.ruc ?? "").replace(/\D/g, "") === identificacion,
  );
  return hallado ? leerId(hallado) : null;
}

function leerFactura(r: unknown): ResultadoFactura {
  const o = (r ?? {}) as Record<string, unknown>;
  const numero = o.numero ?? o.numero_factura ?? null;
  return { idExterno: leerId(o), numero: numero == null ? null : String(numero) };
}

/* -------------------------------------------------------------- el conector */

export const listoSoftClientes: ProveedorClientes = {
  nombre: "Listo Soft",
  async enviarCliente(c, idConocido) {
    const id = idConocido ?? (await buscarClienteId(c.identificacion));
    if (id) {
      const r = await solicitud("PUT", RUTAS.cliente(id), aCliente(c), { tolerar404: true });
      if (r !== NO_EXISTE) return { idExterno: leerId(r) ?? id, accion: "actualizado" };
      // Lo borraron allí desde la última vez: se busca de nuevo por si lo
      // volvieron a dar de alta con otro número, y si no, se crea.
      const otro = idConocido ? await buscarClienteId(c.identificacion) : null;
      if (otro && otro !== id) {
        await solicitud("PUT", RUTAS.cliente(otro), aCliente(c));
        return { idExterno: otro, accion: "actualizado" };
      }
    }
    const creado = await solicitud("POST", RUTAS.clientes, aCliente(c), {
      claveIdempotencia: `cliente-${c.identificacion}`,
    });
    return { idExterno: leerId(creado), accion: "creado" };
  },
  async traerClientes() {
    return leerClientesListoSoft(await solicitud("GET", RUTAS.clientes));
  },
};

export const listoSoftFacturacion: ProveedorFacturacion = {
  nombre: "Listo Soft",
  async emitirFactura(v) {
    return leerFactura(
      await solicitud("POST", RUTAS.facturas, aFactura(v), { claveIdempotencia: `factura-${v.codigo}` }),
    );
  },
  async buscarFactura(codigo) {
    const r = await solicitud("GET", RUTAS.facturaPorReferencia(codigo), undefined, { tolerar404: true });
    const hallada = elementos(r, "facturas").find((o) => String(o.referencia ?? "") === codigo);
    return hallada ? leerFactura(hallada) : null;
  },
};
