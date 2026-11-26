/**
 * «Estado del sistema» de punta a punta: lo que enseña a cada uno, los cuatro
 * estados, los destinatarios y sus preferencias, el aviso de prueba, un servicio
 * que empeora, cae y se recupera, la espera que no repite avisos, el correo que
 * cae y avisa solo por WhatsApp, el tope por hora, el vigía que avisa cuando la
 * que cae es la plataforma, y la poda del historial.
 *
 * Con su propio servidor en el 3107 y su base, y un proveedor de mentira en el
 * 3993 con la forma de Resend (correo) y de WhatsApp Cloud de Meta (plantilla).
 * La pasada de vigilancia corre como mucho una vez por minuto: aquí se fuerza
 * poniendo en el pasado el ajuste `estado_ultima_pasada`.
 *
 *   npm run build
 *   node scripts/prueba-estado.mjs
 */
import { createServer } from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import { cargarEntorno, entrarAlPortal } from "./ayuda-sesion.mjs";
import { encolarAvisos } from "../src/lib/estado/cola-alertas.ts";
import { configuracionAlertas } from "../src/lib/estado/envio-alertas.ts";
import { avisoPara, desactualizado, estadoPorLlamadas, minutosHastaReintento } from "../src/lib/estado/reglas.ts";

cargarEntorno();

const BASE = "http://localhost:3107";
const PROVEEDOR = "http://127.0.0.1:3993";
const carpeta = mkdtempSync(join(tmpdir(), "distrisel-estado-"));
const RUTA = join(carpeta, "estado.db");
const COPIAS = join(carpeta, "respaldos");
mkdirSync(COPIAS);

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/* =============================================== proveedor de mentira === */
const recibido = { correos: [], whatsapp: [] };
const fallar = { correo: false };
const CLAVE_CORREO = "clave-correo-estado-de-prueba";
const META = { token: "token-meta-estado-de-prueba", numero: "2098765" };
const leer = (req) => new Promise((r) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => r(d)); });
const proveedor = createServer(async (req, res) => {
  const cuerpo = await leer(req);
  const responder = (estado, datos) => { res.writeHead(estado, { "content-type": "application/json" }); res.end(JSON.stringify(datos)); };
  if (req.url === "/correo") {
    if (req.headers.authorization !== `Bearer ${CLAVE_CORREO}`) return responder(401, {});
    if (fallar.correo) return responder(500, { message: "caído" });
    const c = JSON.parse(cuerpo);
    recibido.correos.push({ para: c.to[0], asunto: c.subject, texto: c.text });
    return responder(200, { id: `c${recibido.correos.length}` });
  }
  if (new RegExp(`^/v\\d+\\.\\d+/${META.numero}/messages$`).test(req.url)) {
    if (req.headers.authorization !== `Bearer ${META.token}`) return responder(401, {});
    recibido.whatsapp.push(JSON.parse(cuerpo));
    return responder(200, { messages: [{ id: `wamid.${recibido.whatsapp.length}` }] });
  }
  responder(404, {});
});
await new Promise((r) => proveedor.listen(3993, "127.0.0.1", r));

/* ============================================ servidor de la plataforma === */
if (await fetch(BASE + "/ingresar").then(() => true, () => false)) {
  console.log("El puerto 3107 ya está ocupado: pare ese servidor (pkill -f \"[n]ext-server\") y vuelva a empezar.");
  proveedor.close();
  process.exit(1);
}
const sembrar = spawnSync(process.execPath, ["--experimental-strip-types", "scripts/seed.ts"], {
  env: { ...process.env, DATABASE_PATH: RUTA, NODE_ENV: "development" }, encoding: "utf8",
});
if (sembrar.status !== 0) console.log(sembrar.stderr);

const AVISOS = {
  CORREO_API_URL: `${PROVEEDOR}/correo`, CORREO_API_CLAVE: CLAVE_CORREO, CORREO_REMITENTE: "Distrisel <avisos@distrisel.example>",
  WHATSAPP_PROVEEDOR: "meta", META_WHATSAPP_TOKEN: META.token, META_WHATSAPP_PHONE_NUMBER_ID: META.numero,
  META_WHATSAPP_PLANTILLA_ALERTA: "alerta_distrisel", META_API_URL: PROVEEDOR,
  // En modo de prueba (el de omisión): el móvil del técnico es el número de prueba.
  WHATSAPP_TEST_RECIPIENTS: "+593991234567",
};
let servidor = null;
const vivo = () => servidor.exitCode === null && servidor.signalCode === null;
async function arrancar() {
  for (let intento = 0; intento < 5; intento++) {
    servidor = spawn("npx", ["next", "start", "-p", "3107"], {
      env: { ...process.env, DATABASE_PATH: RUTA, NODE_ENV: "production", RENDER_EXTERNAL_URL: BASE, RESPALDOS_DIR: COPIAS, ...AVISOS },
      detached: true, stdio: "ignore",
    });
    for (let i = 0; i < 60 && vivo(); i++) {
      try { if ((await fetch(BASE + "/ingresar")).ok) return; } catch { /* aún no */ }
      await pausa(500);
    }
    await pausa(1000);
  }
}
async function pararServidor() {
  try { process.kill(-servidor.pid, "SIGKILL"); } catch { /* ya no está */ }
  for (let i = 0; i < 100 && vivo(); i++) await pausa(200);
  for (let i = 0; i < 40 && await fetch(BASE + "/ingresar").then(() => true, () => false); i++) await pausa(250);
}
let vigia = null;
const parar = () => {
  try { process.kill(-servidor.pid, "SIGTERM"); } catch { /* ya no está */ }
  try { vigia?.kill("SIGTERM"); } catch { /* ya no está */ }
  proveedor.close();
};
process.on("exit", parar);
for (const senal of ["SIGINT", "SIGTERM"]) process.on(senal, () => { parar(); process.exit(1); });
await arrancar();

const db = new Database(RUTA);
const q = (sql, ...p) => db.prepare(sql).all(...p);
const uno = (sql, ...p) => db.prepare(sql).get(...p);
async function esperar(condicion, ms = 10000) {
  for (let t = 0; t < ms; t += 200) { if (condicion()) return true; await pausa(200); }
  return condicion();
}
const servicio = (clave) => uno("SELECT * FROM servicios_estado WHERE servicio = ?", clave);
const correosA = (para) => recibido.correos.filter((c) => c.para === para);
const TECNICO = "tecnico@distrisel.example";
const GERENCIA = "gerencia@distrisel.example";

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const esRecursoExterno = (t) => /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|ERR_CONNECTION_REFUSED|fonts\.(googleapis|gstatic)|tile\.openstreetmap/.test(t);
let reiniciando = false;
async function pestana() {
  const p = await (await navegador.newContext()).newPage();
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  p.on("console", (m) => { if (m.type() === "error" && !reiniciando && !esRecursoExterno(m.text())) errores.push(m.text()); });
  return p;
}

/* ================================================================ A === */
console.log("\nA. Quién ve qué");

const salud = await fetch(BASE + "/api/salud");
const cuerpoSalud = await salud.text();
ok(salud.status === 200 && cuerpoSalud === '{"ok":true}' && !salud.headers.get("set-cookie"),
   "/api/salud contesta a cualquiera, pero solo {ok}: ni versión, ni servicios, ni cookie");
const anonimo = await fetch(BASE + "/api/estado").then((r) => r.json());
ok(anonimo.sesion === false && !("servicios" in anonimo), "/api/estado sin sesión no enseña nada");

const ventas = await pestana();
await entrarAlPortal(ventas, BASE, "ventas@distrisel.com.ec", "Ventas2026!");
const deVentas = await ventas.request.get(BASE + "/api/estado");
ok(deVentas.status() === 403, "un empleado recibe 403 de /api/estado");
await ventas.goto(BASE + "/admin/estado");
ok(new URL(ventas.url()).pathname !== "/admin/estado", "y no llega a la página");
await ventas.context().close();

const admin = await pestana();
await entrarAlPortal(admin, BASE, "admin@distrisel.com.ec", "Admin2026!");
const adminId = uno("SELECT id FROM users WHERE email = 'admin@distrisel.com.ec'").id;

/** Fuerza la pasada de vigilancia y espera a que termine (la ruta la espera). */
async function forzar() {
  db.prepare("INSERT INTO settings (key, value) VALUES ('estado_ultima_pasada', '2000-01-01 00:00:00') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
  const r = await admin.request.get(BASE + "/api/estado");
  return r.json();
}

/* ================================================================ B === */
console.log("\nB. La pantalla y los cuatro estados");

await admin.goto(BASE + "/admin/estado");
ok(await admin.locator("h1").innerText() === "Estado del sistema", "la pestaña «Estado del sistema» está en administración");
ok(await admin.locator('nav a[href="/admin/estado"]').count() > 0, "y en su menú");
const estadoDe = async (clave) => admin.locator(`[data-servicio="${clave}"]`).getAttribute("data-estado");
ok(await estadoDe("base_datos") === "operativo", "la base de datos, operativa");
ok(await estadoDe("listosoft") === "desactivado"
   && /a propósito/.test(await admin.locator('[data-servicio="listosoft"] [data-motivo]').innerText()),
   "Listo Soft sin conectar sale «desactivado», a propósito: no es una avería");
ok(await estadoDe("asistente_ia") === "desactivado", "el asistente con IA sin clave, desactivado");
ok(await estadoDe("sms") === "desactivado", "el SMS sin Twilio, desactivado");
ok(await estadoDe("correo") === "operativo", "el correo configurado y sin fallos, operativo");
ok(await estadoDe("plataforma") === "desactivado", "la plataforma sin vigía en marcha: desactivado, y lo dice");
ok(await admin.locator('[data-servicio="servidor"] dd').count() >= 4, "el servidor enseña memoria, carga y tiempo en marcha");
// Con «Estado del sistema» el menú de administración ya no cabe en un portátil:
// la barra lateral se desplaza, y «Cerrar sesión» sigue a mano.
await admin.setViewportSize({ width: 1280, height: 700 });
const salir = admin.locator('aside form button:has-text("Cerrar sesión")').first();
await salir.scrollIntoViewIfNeeded();
const caja = await salir.boundingBox();
ok(caja !== null && caja.y >= 0 && caja.y + caja.height <= 700,
   `en una pantalla de 700 px de alto, «Cerrar sesión» se alcanza (${caja ? Math.round(caja.y) : "fuera"} px)`);
await admin.setViewportSize({ width: 1280, height: 900 });
const json = JSON.stringify(await forzar());
ok(![CLAVE_CORREO, META.token, process.env.SESSION_SECRET ?? "-sin-"].some((s) => json.includes(s)),
   "lo que llega al navegador no lleva ninguna clave de los proveedores");
ok(uno("SELECT COUNT(*) AS n FROM incidentes").n === 0, "con todo bien no se abre ningún incidente");

/* ================================================================ C === */
console.log("\nC. Destinatarios y preferencias");

async function anadir(nombre, correo, telefono, degradados) {
  await admin.goto(BASE + "/admin/estado");
  const f = admin.locator("[data-nuevo-destinatario]");
  await f.locator('input[name="nombre"]').fill(nombre);
  await f.locator('input[name="correo"]').fill(correo);
  await f.locator('input[name="telefono"]').fill(telefono);
  if (degradados) await f.locator('input[name="degradados"]').check();
  if (telefono) await f.locator('input[name="consiente"]').check();
  await f.locator('button[type="submit"]').click();
  await admin.waitForTimeout(1200);
}
await anadir("Equipo técnico", TECNICO, "0991234567", true);
await anadir("Gerencia", GERENCIA, "", false);
const tecnico = uno("SELECT * FROM alertas_destinatarios WHERE nombre = 'Equipo técnico'");
const gerencia = uno("SELECT * FROM alertas_destinatarios WHERE nombre = 'Gerencia'");
ok(tecnico?.telefono === "+593991234567" && tecnico.por_correo === 1 && tecnico.por_whatsapp === 1 && tecnico.degradados === 1,
   "se añade un destinatario con correo y WhatsApp (el móvil, normalizado) y que quiere también los degradados");
ok(gerencia?.por_correo === 1 && gerencia.por_whatsapp === 0 && gerencia.degradados === 0 && gerencia.caidas === 1,
   "y otro solo por correo y solo caídas y recuperaciones");
await anadir("Nadie", "", "", false);
ok(!uno("SELECT 1 FROM alertas_destinatarios WHERE nombre = 'Nadie'")
   && /correo o un móvil/.test(await admin.locator("[data-nuevo-destinatario]").innerText()),
   "sin correo ni móvil no se guarda: no habría por dónde avisar");
ok(q("SELECT 1 FROM audit_log WHERE action = 'alertas.destinatario'").length === 2, "cada alta queda en la bitácora");

/* ================================================================ D === */
console.log("\nD. El aviso de prueba");

// La prueba se limita a una por minuto; mejor no empezar al final de uno.
while (new Date().getSeconds() > 40) await pausa(1000);
await admin.goto(BASE + "/admin/estado");
await admin.locator("[data-enviar-prueba] button").click();
await esperar(() => correosA(TECNICO).length + correosA(GERENCIA).length >= 2 && recibido.whatsapp.length >= 1);
const prueba = recibido.whatsapp[0];
ok(correosA(TECNICO).length === 1 && correosA(GERENCIA).length === 1 && /prueba/.test(correosA(TECNICO)[0]?.asunto ?? ""),
   "llega un correo de prueba a cada destinatario");
ok(prueba?.type === "template" && prueba.template.name === "alerta_distrisel" && prueba.to === "593991234567"
   && prueba.template.components[0].parameters.length === 3,
   "y un WhatsApp con la plantilla de alertas y sus tres variables, al móvil del técnico");
await admin.locator("[data-enviar-prueba] button").click();
await admin.waitForTimeout(1500);
ok(correosA(TECNICO).length === 1 && correosA(GERENCIA).length === 1 && recibido.whatsapp.length === 1
   && /este minuto/.test(await admin.locator("[data-enviar-prueba]").innerText()),
   "pulsarlo otra vez en el mismo minuto no manda nada más, y lo dice");

/* ================================================================ E === */
console.log("\nE. Empeora, cae y se recupera");

const COPIA = join(COPIAS, "diaria-2026-11-24.db.gz");
writeFileSync(COPIA, "x");
const haceHoras = (h) => { const t = new Date(Date.now() - h * 3600e3); utimesSync(COPIA, t, t); };
// Solo los correos a los destinatarios: la base sembrada tiene sus propios avisos en la bandeja.
const antes = () => ({ w: recibido.whatsapp.length, ct: correosA(TECNICO).length, cg: correosA(GERENCIA).length });
const igual = (a) => correosA(TECNICO).length === a.ct && correosA(GERENCIA).length === a.cg && recibido.whatsapp.length === a.w;

haceHoras(30);
let a = antes();
let vista = await forzar();
await esperar(() => recibido.whatsapp.length > a.w);
ok(vista.servicios.find((s) => s.clave === "copias")?.estado === "degradado", "la última copia de hace 30 h: copias degradadas");
ok(uno("SELECT COUNT(*) AS n FROM incidentes WHERE servicio = 'copias' AND fin IS NULL").n === 1, "se abre un incidente");
ok(correosA(TECNICO).length === a.ct + 1 && correosA(GERENCIA).length === a.cg && recibido.whatsapp.length === a.w + 1,
   "avisa del degradado solo a quien lo pidió (correo y WhatsApp del técnico; a gerencia, nada)");
const wa = recibido.whatsapp.at(-1)?.template.components[0].parameters.map((p) => p.text) ?? [];
ok(wa[0] === "Copias de seguridad" && wa[1] === "degradado" && /30 h/.test(wa[2] ?? ""), "el WhatsApp dice qué servicio, en qué estado y por qué");
ok(uno("SELECT COUNT(*) AS n FROM notificaciones WHERE user_id = ? AND evento = 'estado_degradado'", adminId).n === 1,
   "y sale en la campana del administrador");

a = antes();
await forzar();
await pausa(1500);
ok(igual(a), "otra pasada con lo mismo no vuelve a avisar");

haceHoras(60);
a = antes();
vista = await forzar();
await esperar(() => correosA(GERENCIA).length > a.cg);
ok(vista.servicios.find((s) => s.clave === "copias")?.estado === "no_disponible", "de hace 60 h: no disponible");
ok(correosA(TECNICO).length === a.ct + 1 && correosA(GERENCIA).length === a.cg + 1 && recibido.whatsapp.length === a.w + 1,
   "pasar de degradado a caído sí avisa, aunque no haya pasado la espera, y ahora también a gerencia");
const inc = q("SELECT * FROM incidentes WHERE servicio = 'copias'");
ok(inc.length === 1 && inc[0].estado === "no_disponible", "es el mismo incidente, que sube de grado");

haceHoras(1);
a = antes();
vista = await forzar();
await esperar(() => correosA(GERENCIA).length > a.cg);
ok(vista.servicios.find((s) => s.clave === "copias")?.estado === "operativo"
   && uno("SELECT fin FROM incidentes WHERE servicio = 'copias'").fin !== null,
   "con una copia reciente vuelve a operativo y el incidente se cierra");
ok(correosA(TECNICO).length === a.ct + 1 && correosA(GERENCIA).length === a.cg + 1 && recibido.whatsapp.length === a.w + 1
   && /recuperado/.test(correosA(GERENCIA).at(-1)?.asunto ?? ""),
   "y avisa de la recuperación a quien supo de la caída");
await admin.goto(BASE + "/admin/estado");
ok(await admin.locator('[data-incidente="copias"][data-abierto="0"]').count() === 1, "el historial de incidentes lo enseña cerrado");

/* ================================================================ F === */
console.log("\nF. La espera entre avisos");

haceHoras(60);
a = antes();
await forzar();
await pausa(1500);
const segundo = uno("SELECT * FROM incidentes WHERE servicio = 'copias' ORDER BY id DESC LIMIT 1");
ok(q("SELECT 1 FROM incidentes WHERE servicio = 'copias'").length === 2 && segundo.fin === null && segundo.avisado === 0,
   "si vuelve a caer dentro de la espera, se abre otro incidente…");
ok(igual(a), "…pero no se avisa otra vez");
haceHoras(1);
a = antes();
await forzar();
await pausa(1500);
ok(uno("SELECT fin FROM incidentes WHERE id = ?", segundo.id).fin !== null && igual(a),
   "y su recuperación tampoco: no se avisó de la caída");

/* ================================================================ G === */
console.log("\nG. Cae el correo: se avisa por WhatsApp");

fallar.correo = true;
const meterCorreo = db.prepare("INSERT INTO correos_salientes (clave, destinatario, asunto, cuerpo, evento) VALUES (?, 'x@cliente.example', 'Aviso', 'Hola', 'prueba')");
for (let i = 0; i < 3; i++) meterCorreo.run(`prueba-estado-${i}`);
await forzar();
ok(await esperar(() => (servicio("correo")?.fallos_seguidos ?? 0) >= 3), "tres envíos fallidos quedan anotados contra el correo");
a = antes();
vista = await forzar();
await esperar(() => recibido.whatsapp.length > a.w);
ok(vista.servicios.find((s) => s.clave === "correo")?.estado === "no_disponible", "el correo, no disponible");
const incCorreo = uno("SELECT * FROM incidentes WHERE servicio = 'correo' AND fin IS NULL");
ok(recibido.whatsapp.length === a.w + 1 && recibido.whatsapp.at(-1).template.components[0].parameters[0].text === "Correo de avisos"
   && q("SELECT 1 FROM alertas_envios WHERE incidente_id = ? AND canal = 'correo'", incCorreo?.id).length === 0,
   "el aviso de que cae el correo sale por WhatsApp, y no se intenta por correo");
fallar.correo = false;
db.prepare("UPDATE correos_salientes SET siguiente_intento = datetime('now') WHERE clave LIKE 'prueba-estado-%'").run();
await forzar();
ok(await esperar(() => servicio("correo")?.fallos_seguidos === 0), "al volver el proveedor, la bandeja se reintenta y sale");
a = antes();
vista = await forzar();
await esperar(() => correosA(TECNICO).length > a.ct);
ok(vista.servicios.find((s) => s.clave === "correo")?.estado === "operativo" && correosA(TECNICO).length === a.ct + 1
   && recibido.whatsapp.length === a.w + 1 && correosA(GERENCIA).length === a.cg,
   "y la recuperación llega al técnico, que supo de la caída, y no a gerencia, que no se enteró");

/* ================================================================ H === */
console.log("\nH. Cambiar preferencias, quitar, y el tope por hora");

await admin.goto(BASE + "/admin/estado");
const filaG = admin.locator('[data-destinatario="Gerencia"]');
await filaG.locator('input[name="recuperaciones"]').uncheck();
await filaG.locator('button:has-text("Guardar")').click();
await admin.waitForTimeout(1200);
ok(uno("SELECT recuperaciones FROM alertas_destinatarios WHERE id = ?", gerencia.id).recuperaciones === 0
   && uno("SELECT caidas FROM alertas_destinatarios WHERE id = ?", gerencia.id).caidas === 1,
   "se cambian las preferencias de uno sin tocar las demás");

const config = configuracionAlertas(AVISOS);
const relleno = db.prepare("INSERT INTO alertas_envios (clave, destinatario_id, canal, aviso, servicio, estado) VALUES (?, ?, 'correo', 'caida', 'relleno', 'enviado')");
for (let i = 0; i < 12; i++) relleno.run(`relleno:${i}`, tecnico.id);
const entraron = encolarAvisos(db, { aviso: "caida", incidenteId: 99999, nombre: "Otro", detalle: "", excluir: null }, config);
ok(q("SELECT 1 FROM alertas_envios WHERE incidente_id = 99999 AND destinatario_id = ?", tecnico.id).length === 0 && entraron === 1,
   "con doce avisos en la última hora, el técnico no recibe más (gerencia sí)");
const otraVez = encolarAvisos(db, { aviso: "caida", incidenteId: 99999, nombre: "Otro", detalle: "", excluir: null }, config);
ok(otraVez === 0, "y encolar dos veces el mismo aviso no lo duplica");
db.prepare("DELETE FROM alertas_envios WHERE clave LIKE 'relleno:%' OR incidente_id = 99999").run();

await filaG.locator('button:has-text("Quitar")').click();
await admin.waitForTimeout(1200);
ok(!uno("SELECT 1 FROM alertas_destinatarios WHERE id = ?", gerencia.id)
   && q("SELECT 1 FROM alertas_envios WHERE destinatario_id = ?", gerencia.id).length === 0,
   "quitar a alguien borra también sus avisos guardados");

/* ================================================================ I === */
console.log("\nI. Reglas y reintentos");

ok([1, 2, 3, 4, 10].map(minutosHastaReintento).join() === "1,2,4,8,360", "los reintentos esperan cada vez el doble, hasta seis horas");
ok(!desactualizado(null, 0, Date.now()) && desactualizado(Date.now() - 7 * 3600e3, 2, Date.now()) && !desactualizado(Date.now() - 600e3, 2, Date.now()),
   "lo guardado de un sistema externo es «desactualizado» solo si espera algo y la última sincronización es vieja");
ok(estadoPorLlamadas({ configurado: false, ultimoExito: null, ultimoFallo: Date.now(), fallosSeguidos: 9 }) === "desactivado"
   && estadoPorLlamadas({ configurado: true, ultimoExito: 1, ultimoFallo: 2, fallosSeguidos: 1 }) === "degradado"
   && estadoPorLlamadas({ configurado: true, ultimoExito: 1, ultimoFallo: 2, fallosSeguidos: 3 }) === "no_disponible",
   "sin configurar es desactivado aunque haya fallos; un fallo, degradado; tres seguidos, no disponible");
ok(avisoPara({ estado: "operativo", incidenteAvisado: false, ultimoAviso: null }, "desactivado", 0, { esperaMinutos: 30 }) === null,
   "apagar un servicio a propósito no avisa de nada");

/* ================================================================ J === */
console.log("\nJ. El vigía");

// El técnico ya lleva once avisos en esta hora y el tope es doce: se dan por
// enviados hace dos horas, o el tope (que ya se comprobó) frenaría los del vigía.
db.prepare("UPDATE alertas_envios SET creado = datetime(creado, '-2 hours')").run();

db.prepare("INSERT INTO settings (key, value) VALUES ('estado_ultima_pasada', '2000-01-01 00:00:00') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
await fetch(BASE + "/api/salud");
ok(await esperar(() => uno("SELECT value FROM settings WHERE key = 'estado_ultima_pasada'").value > "2001"),
   "la comprobación de salud (la de Docker, cada medio minuto) lanza la pasada aunque nadie abra la pantalla");

const entornoVigia = { ...process.env, ...AVISOS, DATABASE_PATH: RUTA, VIGIA_URL: BASE + "/api/salud", NEXT_PUBLIC_SITE_URL: BASE };
const una = spawnSync(process.execPath, ["scripts/vigia.mjs", "una"], { env: entornoVigia, encoding: "utf8" });
ok(una.status === 0 && servicio("plataforma")?.ultimo_exito, "«vigia.mjs una» comprueba la plataforma y lo anota");

vigia = spawn(process.execPath, ["scripts/vigia.mjs"], { env: { ...entornoVigia, VIGIA_SEGUNDOS: "1", VIGIA_FALLOS: "3" }, stdio: "ignore" });
await pausa(2500);
await admin.goto(BASE + "/admin/estado");
ok(await estadoDe("plataforma") === "operativo", "con el vigía en marcha, la plataforma sale operativa");

a = antes();
reiniciando = true;
await pararServidor();
ok(await esperar(() => correosA(TECNICO).length > a.ct, 20000)
   && /Plataforma web/.test(correosA(TECNICO).at(-1)?.asunto ?? "") && recibido.whatsapp.length > a.w,
   "si la plataforma cae, el vigía avisa él mismo por correo y WhatsApp");
ok(uno("SELECT COUNT(*) AS n FROM incidentes WHERE servicio = 'plataforma' AND fin IS NULL").n === 1, "y abre su incidente");
const abajo = spawnSync(process.execPath, ["scripts/vigia.mjs", "una"], { env: { ...entornoVigia, DATABASE_PATH: join(carpeta, "no-existe.db") }, encoding: "utf8" });
ok(abajo.status === 1, "«vigia.mjs una» sale con error mientras no contesta");
a = antes();
await arrancar();
reiniciando = false;
ok(await esperar(() => correosA(TECNICO).length > a.ct, 20000) && /recuperado/.test(correosA(TECNICO).at(-1)?.asunto ?? ""),
   "al volver, avisa de la recuperación");
ok(uno("SELECT COUNT(*) AS n FROM incidentes WHERE servicio = 'plataforma' AND fin IS NULL").n === 0, "y cierra el incidente");
const enviadosPlataforma = q("SELECT clave FROM alertas_envios WHERE servicio = 'Plataforma web'");
ok(enviadosPlataforma.length === new Set(enviadosPlataforma.map((e) => e.clave)).size && enviadosPlataforma.length === 4,
   "un aviso por incidente, tipo y canal: dos de la caída y dos de la recuperación, ninguno repetido");
vigia.kill("SIGTERM");
await pausa(500);
db.prepare("UPDATE servicios_estado SET comprobado = datetime('now', '-10 minutes') WHERE servicio = 'plataforma'").run();
await admin.goto(BASE + "/admin/estado");
ok(await estadoDe("plataforma") === "degradado"
   && /dejó de comprobarla/.test(await admin.locator('[data-servicio="plataforma"] [data-motivo]').innerText()),
   "si el vigía estaba y se para, la plataforma sale degradada: si cayera, nadie avisaría");

/* ================================================================ K === */
console.log("\nK. El historial no crece sin fin");

db.prepare("INSERT INTO alertas_envios (clave, destinatario_id, canal, aviso, servicio, estado, creado) VALUES ('vieja', ?, 'correo', 'caida', 'x', 'enviado', datetime('now', '-100 days'))").run(tecnico.id);
db.prepare("INSERT INTO incidentes (servicio, nombre, estado, inicio, fin) VALUES ('x', 'X', 'degradado', datetime('now', '-200 days'), datetime('now', '-199 days'))").run();
const recientes = uno("SELECT COUNT(*) AS n FROM alertas_envios").n;
db.prepare("UPDATE settings SET value = '' WHERE key = 'estado_poda'").run();
await admin.goto(BASE + "/admin/estado");
await forzar();
ok(!uno("SELECT 1 FROM alertas_envios WHERE clave = 'vieja'") && !uno("SELECT 1 FROM incidentes WHERE servicio = 'x'")
   && uno("SELECT COUNT(*) AS n FROM alertas_envios").n === recientes - 1,
   "los avisos de hace más de 90 días y los incidentes cerrados de hace más de 180 se borran; lo reciente, no");

/* ================================================================ L === */
console.log("\nL. En producción");

const dockerfile = readFileSync("Dockerfile", "utf8");
const compose = readFileSync("docker-compose.produccion.yml", "utf8");
ok(/scripts\/vigia\.mjs/.test(dockerfile) && /HEALTHCHECK[\s\S]*\/api\/salud/.test(dockerfile),
   "la imagen lleva el vigía y su comprobación de salud pregunta a /api/salud");
ok(/\n  vigia:\n[\s\S]*scripts\/vigia\.mjs/.test(compose) && /respaldos:\/respaldos:ro/.test(compose),
   "docker-compose arranca el vigía y deja a la plataforma ver las copias, sin poder tocarlas");

/* ============================================================ final === */
await navegador.close();
rmSync(carpeta, { recursive: true, force: true });
if (errores.length) {
  console.log("\nErrores de la página:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
process.exit(fallos.length || errores.length ? 1 : 0);
