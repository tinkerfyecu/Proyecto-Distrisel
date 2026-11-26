import "server-only";
import {
  ErrorIntegracion,
  type ClienteExterno,
  type VentaExterna,
} from "./tipos";
import { proveedorClientes, proveedorFacturacion } from "./index";
import {
  anotarIntento,
  enlazarCliente,
  encolarCliente,
  encolarVenta,
  eventosPorEnviar,
  idEnlazado,
  marcarEnviado,
  marcarError,
  rescatarAgotados,
} from "../datos/integraciones";
import { db } from "../db";
import { anotar } from "../estado/anotar";
import { filaServicio } from "../estado/cola-alertas";
import { FALLOS_CAIDA } from "../estado/reglas";

/**
 * Envía lo pendiente de la bandeja de salida a los sistemas conectados.
 *
 * Lo que no tiene sistema conectado se queda pendiente, sin error: es lo
 * esperado mientras no se active la integración. Un fallo se guarda con su
 * mensaje y se reintenta en la siguiente pasada.
 */

let enCurso: Promise<{ enviados: number; fallidos: number }> | null = null;
let otraPasada = false;

export function procesarPendientes(): Promise<{ enviados: number; fallidos: number }> {
  // Una pasada a la vez: dos a la par podrían mandar la misma factura dos veces
  // antes de que la primera la marque como enviada. Lo que se anote mientras
  // tanto no espera al siguiente aviso: la pasada en curso da otra vuelta.
  if (enCurso) {
    otraPasada = true;
    return enCurso;
  }
  enCurso = (async () => {
    const total = { enviados: 0, fallidos: 0 };
    do {
      otraPasada = false;
      const r = await pasada();
      total.enviados += r.enviados;
      total.fallidos += r.fallidos;
    } while (otraPasada);
    return total;
  })().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

async function pasada(): Promise<{ enviados: number; fallidos: number }> {
  let enviados = 0;
  let fallidos = 0;
  const intentar = async (id: number, enviar: () => Promise<string | null>) => {
    anotarIntento(id);
    try {
      marcarEnviado(id, await enviar());
      enviados++;
      // Si estaba caído y ya contesta, lo que se rindió durante la caída se
      // reintenta en esta misma pasada (una vez: `rescatarAgotados`).
      const estabaCaido = (filaServicio(db, "listosoft")?.fallos_seguidos ?? 0) >= FALLOS_CAIDA;
      anotar("listosoft", true);
      if (estabaCaido && rescatarAgotados() > 0) otraPasada = true;
    } catch (e) {
      const mensaje = e instanceof ErrorIntegracion ? e.message : `Error inesperado: ${(e as Error).message}`;
      marcarError(id, mensaje);
      anotar("listosoft", false, mensaje);
      fallidos++;
    }
  };

  const clientes = proveedorClientes();
  if (clientes) {
    for (const ev of eventosPorEnviar("cliente.enviar")) {
      await intentar(ev.id, async () => {
        const cliente = JSON.parse(ev.carga) as ClienteExterno;
        // Se busca en el momento, no al encolar: si un colega de la misma
        // empresa se envió justo antes en esta misma pasada, ya está aquí.
        const r = await clientes.enviarCliente(cliente, idEnlazado(clientes.nombre, cliente.identificacion));
        if (r.idExterno) enlazarCliente(clientes.nombre, cliente.identificacion, r.idExterno);
        return r.idExterno ? `${r.idExterno} · ${r.accion}` : r.accion;
      });
    }
  }
  const facturacion = proveedorFacturacion();
  if (facturacion) {
    for (const ev of eventosPorEnviar("venta.facturar")) {
      await intentar(ev.id, async () => {
        const venta = JSON.parse(ev.carga) as VentaExterna;
        // Si ya hubo un intento, pudo llegar aunque su respuesta no: se pregunta
        // antes de emitir otra. Facturar dos veces es lo único que no se arregla
        // reintentando. «error» cuenta aunque el reintento a mano haya puesto los
        // intentos a cero.
        const huboIntento = ev.intentos > 0 || ev.estado === "error";
        const ya = huboIntento ? await facturacion.buscarFactura(venta.codigo) : null;
        const r = ya ?? (await facturacion.emitirFactura(venta));
        return r.numero ? `${r.idExterno ?? ""} · factura ${r.numero}` : r.idExterno;
      });
    }
  }
  return { enviados, fallidos };
}

/**
 * Lo que llaman las acciones: anotar y, si hay sistema conectado, intentar
 * enviarlo enseguida sin hacer esperar a nadie. Si el envío falla, la acción
 * ya terminó bien: el fallo queda en la bandeja para reintentarlo.
 */
export function avisarCliente(userId: number): void {
  if (encolarCliente(userId)) void procesarPendientes().catch(() => {});
}

export function avisarVenta(orderId: number): void {
  if (encolarVenta(orderId)) void procesarPendientes().catch(() => {});
}
