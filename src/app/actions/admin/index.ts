/**
 * Acciones de administración, una carpeta por área:
 *
 *   usuarios.ts   estado y rol de las cuentas, alta del personal, segundo factor
 *                 y restablecer contraseñas
 *   empresas.ts   empresas, vincular cuentas y pedidos para unirse
 *   catalogo.ts   productos y preguntas frecuentes
 *   sitio.ts      ajustes e imágenes del sitio
 *   integraciones.ts  enviar lo pendiente y traer clientes de Listo Soft u otros
 *   sistema.ts    a quién avisar de las caídas del estado del sistema, y cómo
 *
 * Este archivo solo las reúne, para que las páginas sigan importando de
 * «@/app/actions/admin» sin saber en cuál vive cada una. Para arreglar algo de
 * empresas no hace falta abrir nada de productos.
 */
export type { AdminState, ImagenState } from "./estado";
export * from "./usuarios";
export * from "./empresas";
export * from "./catalogo";
export * from "./sitio";
export * from "./integraciones";
export * from "./sistema";
