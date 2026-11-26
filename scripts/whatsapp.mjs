/**
 * WhatsApp desde la consola del servidor, para dejarlo funcionando con el número
 * de prueba de Meta antes de tocar la plataforma.
 *
 *   node scripts/whatsapp.mjs estado              la configuración (sin secretos) y el número según Meta
 *   node scripts/whatsapp.mjs plantillas          las plantillas de la cuenta y su estado
 *   node scripts/whatsapp.mjs hola +5939XXXXXXXX  manda la plantilla «hello_world» de Meta
 *
 * En Docker: docker compose -f docker-compose.produccion.yml exec distrisel node scripts/whatsapp.mjs estado
 *
 * «hello_world» viene aprobada en toda cuenta nueva y es la forma de comprobar el
 * token y el número sin plantillas propias. Respeta el modo de prueba: solo sale
 * hacia un número de WHATSAPP_TEST_RECIPIENTS (que además tiene que estar dado de
 * alta como destinatario en el panel de Meta). Nunca escribe el token.
 */
import "./entorno-consola.mjs";
import { existsSync, readFileSync } from "node:fs";
import { configuracionWhatsapp } from "../src/lib/whatsapp/config.ts";
import { consultarMeta, enviarWhatsapp } from "../src/lib/whatsapp/cliente.ts";

// Fuera de Docker, la configuración está en .env.local, como para la plataforma; lo
// que ya venga en el entorno (el .env del contenedor) manda.
if (existsSync(".env.local")) {
  for (const linea of readFileSync(".env.local", "utf8").split("\n")) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

const cfg = configuracionWhatsapp();
const [orden, arg] = process.argv.slice(2);
const salir = (texto, codigo = 1) => { console.log(texto); process.exit(codigo); };

function resumen() {
  console.log(`WhatsApp: ${cfg.habilitado ? "activado" : "desactivado"} (${cfg.proveedor ?? "sin proveedor"})`);
  console.log(`Modo: ${cfg.modo === "produccion" ? "producción" : `prueba, ${cfg.pruebas.length} número(s): ${cfg.pruebas.map((n) => `…${n.slice(-4)}`).join(", ") || "ninguno"}`}`);
  if (cfg.meta) {
    console.log(`Meta: Graph ${cfg.meta.version}, número …${cfg.meta.numero.slice(-4)}${cfg.meta.cuenta ? `, cuenta …${cfg.meta.cuenta.slice(-4)}` : ", sin WHATSAPP_BUSINESS_ACCOUNT_ID"}`);
  }
  console.log(`Webhook: ${cfg.secretoApp ? "con" : "sin"} META_APP_SECRET, ${cfg.palabraVerificacion ? "con" : "sin"} WHATSAPP_VERIFY_TOKEN`);
  console.log(`Plantillas: códigos ${cfg.plantillas.codigo ?? "—"}, avisos ${cfg.plantillas.alerta ?? "—"} (${cfg.plantillas.idioma})`);
  if (cfg.falta) console.log(`Falta: ${cfg.falta}`);
}

if (orden === "estado") {
  resumen();
  if (!cfg.meta) process.exit(cfg.habilitado ? 1 : 0);
  const r = await consultarMeta(cfg, `${encodeURIComponent(cfg.meta.numero)}?fields=display_phone_number,verified_name,quality_rating`);
  if (!r.ok) salir(`Meta: ${r.detalle}`);
  const d = r.datos;
  salir(`Meta contesta: ${d.display_phone_number ?? "?"} (${d.verified_name ?? "sin nombre verificado"}), calidad ${d.quality_rating ?? "?"}.`, 0);
} else if (orden === "plantillas") {
  if (!cfg.meta?.cuenta) salir("Hace falta WHATSAPP_BUSINESS_ACCOUNT_ID (y WhatsApp activado con Meta).");
  const r = await consultarMeta(cfg, `${encodeURIComponent(cfg.meta.cuenta)}/message_templates?fields=name,status,category,language&limit=100`);
  if (!r.ok) salir(`Meta: ${r.detalle}`);
  for (const t of r.datos.data ?? []) console.log(`${t.name}\t${t.language}\t${t.category}\t${t.status}`);
  process.exit(0);
} else if (orden === "hola") {
  if (!cfg.meta) salir(`No se puede: ${cfg.falta ?? "WhatsApp no usa Meta"}.`);
  const destino = String(arg ?? "").replace(/[\s().-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(destino)) salir("Escriba el número en formato internacional: +5939XXXXXXXX");
  const r = await enviarWhatsapp(cfg, {
    url: `${cfg.meta.url}/${cfg.meta.version}/${encodeURIComponent(cfg.meta.numero)}/messages`,
    method: "POST",
    headers: { authorization: `Bearer ${cfg.meta.token}`, "content-type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to: destino.slice(1), type: "template",
      template: { name: "hello_world", language: { code: "en_US" } },
    }),
  }, { destino });
  if (r.tipo === "aceptado") salir(`Enviado (${r.id ?? "sin identificador"}). Si no llega, mire que el número esté dado de alta como destinatario de prueba en Meta.`, 0);
  salir(`${r.tipo === "bloqueado" ? "No se envió" : r.tipo === "incierto" ? "Sin confirmar" : "Rechazado"}: ${r.detalle}`);
} else {
  salir("Uso: node scripts/whatsapp.mjs estado | plantillas | hola +5939XXXXXXXX");
}
