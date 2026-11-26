import "server-only";

/**
 * Consultas a la base. Todo lo que las páginas necesitan mostrar vive en
 * `src/lib/datos/`, un archivo por tema, para que los componentes no armen SQL
 * por su cuenta y para que arreglar algo de un tema no obligue a leer los demás:
 *
 *   catalogo.ts     productos y preguntas frecuentes
 *   usuarios.ts     cuentas y preferencias
 *   solicitudes.ts  solicitudes de combustible; lo que ve cada cliente
 *   empresas.ts     empresas, sus cuentas y los pedidos para unirse
 *   soporte.ts      tickets y mensajes del formulario de contacto
 *   asistente.ts    conversaciones del asistente virtual
 *   paneles.ts      cifras de los paneles y bitácora
 *   fotos.ts        imágenes del sitio (las fotografías que sustituyen a los dibujos)
 *   privacidad.ts   consentimientos, derechos de los titulares y plazos (LOPDP)
 *   integraciones.ts bandeja de salida hacia Listo Soft u otros, y clientes recibidos
 *   cotizaciones.ts cotizaciones, sus versiones, mensajes, aceptaciones y retenciones
 *   avisos.ts       la campana de cada cuenta y la bandeja de correos
 *   comun.ts        lo que comparten (columnas de una cuenta, contar filas)
 *
 * Este archivo solo los reúne: las páginas siguen importando de «@/lib/data».
 */
export * from "./datos/catalogo";
export * from "./datos/usuarios";
export * from "./datos/bitacora";
export * from "./datos/solicitudes";
export * from "./datos/empresas";
export * from "./datos/soporte";
export * from "./datos/asistente";
export * from "./datos/paneles";
export * from "./datos/fotos";
export * from "./datos/privacidad";
export * from "./datos/integraciones";
export * from "./datos/cotizaciones";
export * from "./datos/avisos";
export * from "./datos/mesa";
