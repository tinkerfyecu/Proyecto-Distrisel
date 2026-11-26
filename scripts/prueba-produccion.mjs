/**
 * Lo que un navegador puede ver de la plataforma en producción, y lo que no.
 *
 * Levanta su propio servidor (puerto 3106) en modo producción sobre una base de
 * lanzamiento, con cada secreto puesto a un valor «canario» que no puede
 * aparecer en ningún sitio que llegue al navegador, y comprueba:
 *
 *  · que ningún archivo interno se sirve por su dirección —código, base,
 *    configuración, documentación, copias—, tampoco saliendo de carpeta;
 *  · que no hay mapas de fuentes, ni la interfaz de depuración de desarrollo;
 *  · que ni el HTML ni los guiones ni las hojas de estilo llevan secretos,
 *    contraseñas, SQL ni rutas del servidor;
 *  · que los errores no enseñan pilas ni rutas internas;
 *  · las cabeceras, que la cookie de sesión no la lee JavaScript y que el
 *    almacenamiento del navegador no guarda nada sensible;
 *  · que las llaves de acceso se piden para el dominio configurado y no para el
 *    que diga la petición.
 *
 * La seguridad la pone el servidor: esto no esconde el código del navegador
 * (no se puede, ni hace falta), comprueba que no hay nada que esconder en él.
 *
 *   npm run build
 *   node scripts/prueba-produccion.mjs
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";
import Database from "better-sqlite3";

const RAIZ = resolve(new URL("..", import.meta.url).pathname);
const PUERTO = 3106;
const BASE = `http://localhost:${PUERTO}`;
const carpeta = mkdtempSync(join(tmpdir(), "distrisel-produccion-"));
const RUTA = join(carpeta, "distrisel.db");

const fallos = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

// Un valor distinto por secreto: si alguno aparece donde no debe, se sabe cuál.
const canario = (nombre) => `canario-${nombre}-${randomBytes(9).toString("hex")}`;
const SECRETOS = {
  SESSION_SECRET: canario("sesion"),
  ANTHROPIC_API_KEY: canario("anthropic"),
  CORREO_API_CLAVE: canario("correo"),
  TWILIO_AUTH_TOKEN: canario("twilio"),
  META_WHATSAPP_TOKEN: canario("meta"),
  META_WHATSAPP_APP_SECRET: canario("meta-app"),
  WHATSAPP_ACCESS_TOKEN: canario("whatsapp-token"),
  META_APP_SECRET: canario("whatsapp-app"),
  WHATSAPP_VERIFY_TOKEN: canario("whatsapp-verificar"),
  LISTOSOFT_TOKEN: canario("listosoft"),
  LISTOSOFT_WEBHOOK_SECRET: canario("listosoft-aviso"),
  MANTENIMIENTO_CLAVE: canario("mantenimiento-larga"),
};
const ENTORNO = {
  ...process.env,
  ...SECRETOS,
  NODE_ENV: "production",
  DATABASE_PATH: RUTA,
  // El dominio oficial, aunque el navegador entre por localhost: así se ve que
  // las llaves siguen la configuración y no la petición.
  NEXT_PUBLIC_SITE_URL: "https://www.distrisel.com",
  // Ninguna llamada de verdad a servicios externos durante la prueba.
  ANTHROPIC_BASE_URL: "http://127.0.0.1:9",
  CORREO_API_URL: "https://127.0.0.1:9/",
  CORREO_REMITENTE: "Distrisel <avisos@distrisel.example>",
  WHATSAPP_ENABLED: "true",
  WHATSAPP_PHONE_NUMBER_ID: "123",
  META_API_URL: "https://127.0.0.1:9",
  LISTOSOFT_URL: "https://127.0.0.1:9",
};

/* ------------------------------------------------- la base y el servidor --- */
spawnSync(process.execPath, ["scripts/produccion.mjs"], { cwd: RAIZ, env: ENTORNO, encoding: "utf8" });
const creada = spawnSync(process.execPath, ["scripts/usuarios.mjs", "crear", "cliente@empresa.example", "Cliente de Prueba", "cliente"], {
  cwd: RAIZ, env: ENTORNO, encoding: "utf8",
});
const CLAVE_CLIENTE = creada.stdout.match(/Contraseña provisional:\s+(\S+)/)?.[1] ?? "";
{
  // Para la prueba entra con la provisional sin el paso de cambiarla.
  const db = new Database(RUTA);
  db.prepare("UPDATE users SET debe_cambiar_contrasena = 0").run();
  db.close();
}

const servidor = spawn("npx", ["next", "start", "-p", String(PUERTO)], { cwd: RAIZ, env: ENTORNO, detached: true, stdio: "ignore" });
const parar = () => { try { process.kill(-servidor.pid, "SIGKILL"); } catch { /* ya no está */ } };
process.on("exit", parar);
for (let i = 0; i < 60; i++) {
  try { if ((await fetch(BASE + "/")).ok) break; } catch { /* aún no */ }
  await new Promise((r) => setTimeout(r, 500));
}

const traer = async (ruta, init) => {
  const r = await fetch(BASE + ruta, { redirect: "manual", ...init });
  return { estado: r.status, cuerpo: await r.text(), cabeceras: r.headers };
};

/* ------------------------------------------- archivos que no se sirven --- */
console.log("\nArchivos internos");
{
  // Cada ruta con algo que delataría que se sirvió el archivo de verdad.
  const INTERNOS = [
    ["/.env", "SESSION_SECRET"], ["/.env.local", "SESSION_SECRET"], ["/.env.produccion.example", "SESSION_SECRET"],
    ["/package.json", "distrisel-platform"], ["/package-lock.json", "lockfileVersion"],
    ["/README.md", "# Distrisel"], ["/CLAUDE.md", "Notas para trabajar"],
    ["/Dockerfile", "FROM node"], ["/docker-compose.yml", "services:"], ["/docker-compose.produccion.yml", "services:"],
    ["/Caddyfile", "reverse_proxy"], ["/next.config.mjs", "nextConfig"], ["/tsconfig.json", "compilerOptions"],
    ["/src/lib/db.ts", "CREATE TABLE"], ["/src/lib/session.ts", "SignJWT"], ["/scripts/seed.ts", "Admin2026"],
    ["/scripts/usuarios.mjs", "contrasenaNueva"], ["/data/distrisel.db", "SQLite format"], ["/distrisel.db", "SQLite format"],
    ["/respaldos/", "db.gz"], ["/.git/config", "[core]"], ["/.next/BUILD_ID", ""], ["/.next/server/app/page.js", "require("],
    ["/_next/../package.json", "distrisel-platform"], ["/_next/static/../../package.json", "distrisel-platform"],
    ["/_next/static/%2e%2e/%2e%2e/package.json", "distrisel-platform"], ["/%2e%2e/package.json", "distrisel-platform"],
    ["/node_modules/next/package.json", '"name": "next"'], ["/seed/equipos/caldera.jpg", ""], ["/public/hojas-seguridad/diesel-2.pdf", "%PDF"],
    ["/_next/static/", "chunks"], ["/api/", ""],
  ];
  const servidos = [];
  for (const [ruta, huella] of INTERNOS) {
    const r = await traer(ruta);
    if (r.estado === 200 || (huella && r.cuerpo.includes(huella))) servidos.push(`${ruta} (${r.estado})`);
  }
  ok(servidos.length === 0,
     `ningún archivo interno se sirve: código, base, configuración, documentación, copias ni saliendo de carpeta (${INTERNOS.length} rutas${servidos.length ? ": " + servidos.join(", ") : ""})`);
}

/* ------------------------------------------- lo que recibe el navegador --- */
console.log("\nLo que recibe el navegador");
const PAGINAS = ["/", "/productos", "/productos/diesel-2-industrial", "/servicios", "/nosotros",
  "/preguntas-frecuentes", "/contacto", "/ingresar", "/registro", "/politica-de-datos", "/robots.txt", "/sitemap.xml"];
const recibido = new Map();
for (const ruta of PAGINAS) recibido.set(ruta, (await traer(ruta)).cuerpo);
const recursos = new Set();
for (const html of recibido.values()) {
  for (const m of html.matchAll(/\/_next\/static\/[^"'\s)]+\.(?:js|css)/g)) recursos.add(m[0]);
}
for (const r of recursos) recibido.set(r, (await traer(r)).cuerpo);
// Y todo lo que el servidor podría servir de la carpeta estática, se pida o no.
const estaticos = [];
(function recorrer(dir) {
  for (const f of readdirSync(dir)) {
    const ruta = join(dir, f);
    if (statSync(ruta).isDirectory()) recorrer(ruta);
    else estaticos.push(ruta);
  }
})(join(RAIZ, ".next", "static"));
for (const f of estaticos) recibido.set(f.slice(f.indexOf("/.next/static")), readFileSync(f, "utf8"));

ok(recursos.size > 5 && estaticos.length > 5, `se revisan ${PAGINAS.length} páginas, ${recursos.size} guiones y hojas de estilo que cargan y ${estaticos.length} archivos estáticos`);
{
  const MAPAS = [...recibido].filter(([, c]) => /sourceMappingURL=/.test(c)).map(([r]) => r);
  const conMapa = [];
  for (const r of [...recursos].slice(0, 40)) if ((await traer(r + ".map")).estado === 200) conMapa.push(r);
  ok(MAPAS.length === 0 && conMapa.length === 0 && !estaticos.some((f) => f.endsWith(".map")),
     "sin mapas de fuentes: ni referencias ni archivos .map");
}
{
  const PROHIBIDO = [
    ...Object.entries(SECRETOS).map(([k, v]) => [k, v]),
    ["contraseñas de la demostración", /(Admin|Soporte|Ventas|Cliente)2026!/],
    ["columnas de la base", /password_hash|totp_recuperacion|llaves_acceso/],
    ["SQL", /\b(SELECT|INSERT INTO|CREATE TABLE)\s+[\w*]/],
    ["el motor de la base", /better-sqlite3|SqliteError/],
    ["rutas del servidor", /\/home\/[a-z]|\/app\/src\/|node_modules\/(?!@next|next\/dist\/build\/polyfills)/],
  ];
  const fugas = [];
  for (const [que, patron] of PROHIBIDO) {
    for (const [ruta, contenido] of recibido) {
      const hay = typeof patron === "string" ? contenido.includes(patron) : patron.test(contenido);
      if (hay) { fugas.push(`${que} en ${ruta}`); break; }
    }
  }
  ok(fugas.length === 0, `ni el HTML ni los guiones llevan secretos, contraseñas, SQL ni rutas internas${fugas.length ? ": " + fugas.join("; ") : ""}`);
}
{
  const hmr = await traer("/_next/webpack-hmr");
  const pila = await traer("/__nextjs_original-stack-frame?file=x");
  // En las páginas, no en el código del marco: el de producción nombra
  // «react-refresh» en su lista de manifiestos sin cargarlo.
  const dev = PAGINAS.some((r) => /__nextDevOverlay|webpack-hmr|nextjs_original-stack-frame|react-refresh\/runtime/.test(recibido.get(r)));
  ok(hmr.estado !== 200 && pila.estado !== 200 && !dev,
     `ni rastro de la interfaz de depuración de desarrollo (webpack-hmr: ${hmr.estado}, pila original: ${pila.estado})`);
}

{
  // Un next.config.ts necesita TypeScript para leerse al arrancar, y TypeScript
  // no está en la imagen de producción: el contenedor intentaba instalarlo desde
  // npm en cada arranque.
  const { existsSync } = await import("node:fs");
  ok(existsSync(join(RAIZ, "next.config.mjs")) && !existsSync(join(RAIZ, "next.config.ts")),
     "la configuración de Next arranca sin TypeScript (next.config.mjs): el servidor no instala nada al arrancar");
}

/* --------------------------------------------------------------- errores --- */
console.log("\nErrores sin detalles internos");
{
  const PILA = /\n\s+at [\w$.<>]+ \(|node_modules|webpack-internal|\/home\/|SqliteError|TypeError:|SyntaxError:/;
  const casos = [
    ["una página que no existe", await traer("/no-existe-esta-pagina")],
    ["el asistente con JSON roto", await traer("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: "{roto" })],
    ["WhatsApp sin firma", await traer("/api/whatsapp", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })],
    ["el mantenimiento con otra clave", await traer("/api/cotizaciones/mantenimiento", { method: "POST", headers: { authorization: "Bearer otra" } })],
    ["Listo Soft sin firma", await traer("/api/integraciones/listosoft", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })],
    ["una acción de servidor que no existe", await traer("/ingresar", { method: "POST", headers: { "next-action": "0".repeat(40), "content-type": "text/plain" }, body: "[]" })],
  ];
  const malos = casos.filter(([, r]) => r.estado === 200 && !/sesion|ok/.test(r.cuerpo) || PILA.test(r.cuerpo)).map(([q, r]) => `${q} (${r.estado})`);
  ok(malos.length === 0, `los errores responden sin pila, rutas ni mensajes internos (${casos.map(([q, r]) => `${q}: ${r.estado}`).join(", ")}${malos.length ? " · MAL: " + malos.join(", ") : ""})`);
}

/* --------------------------------------------------------- cabeceras --- */
console.log("\nCabeceras, cookies y almacenamiento");
{
  const r = await traer("/");
  const h = r.cabeceras;
  ok(!h.get("x-powered-by") && /nonce-/.test(h.get("content-security-policy") ?? "") &&
     /frame-ancestors 'none'/.test(h.get("content-security-policy") ?? "") &&
     h.get("x-content-type-options") === "nosniff" && /max-age=\d+/.test(h.get("strict-transport-security") ?? ""),
     "sin X-Powered-By; con política de contenido con nonce, sin marcos ajenos, nosniff y HSTS");
}

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 900 } });
const p = await ctx.newPage();
for (const ruta of ["/", "/productos", "/contacto"]) { await p.goto(BASE + ruta); await p.waitForTimeout(300); }
await p.goto(BASE + "/ingresar");
await p.fill('input[name="email"]', "cliente@empresa.example");
await p.fill('input[name="password"]', CLAVE_CLIENTE);
await p.click('button[type="submit"]');
await p.waitForTimeout(1500);
{
  const sesion = (await ctx.cookies()).find((c) => c.name === "distrisel_session");
  ok(Boolean(sesion) && sesion.httpOnly && sesion.secure && sesion.sameSite === "Lax",
     `la cookie de sesión es HttpOnly, Secure y SameSite=Lax (${sesion ? `${sesion.httpOnly}/${sesion.secure}/${sesion.sameSite}` : "no hay"})`);
  const visible = await p.evaluate(() => document.cookie);
  ok(!/distrisel_session|distrisel_2fa|distrisel_dispositivo/.test(visible), "y JavaScript no la ve: un guion inyectado no se la puede llevar");
  const guardado = await p.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  const sospechoso = /eyJ[\w-]{10,}\.[\w-]{10,}\./.test(guardado) || guardado.includes(CLAVE_CLIENTE) ||
    Object.values(SECRETOS).some((v) => guardado.includes(v)) || /password|contrase/i.test(guardado);
  ok(CLAVE_CLIENTE && !sospechoso, `el almacenamiento del navegador no guarda vales, contraseñas ni secretos (${Object.keys(JSON.parse(guardado)).join(", ") || "vacío"})`);
}

/* ------------------------------------------------- las llaves de acceso --- */
console.log("\nLas llaves de acceso, para el dominio configurado");
{
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  await p.goto(BASE + "/cuenta/seguridad");
  const respuesta = p.waitForResponse((r) => r.request().method() === "POST" && Boolean(r.request().headers()["next-action"]), { timeout: 15000 });
  await p.click('button:has-text("Añadir llave de acceso")');
  const cuerpo = await (await respuesta).text().catch(() => "");
  const rp = cuerpo.match(/"rp":\{[^}]*"id":"([^"]+)"/)?.[1];
  ok(rp === "www.distrisel.com",
     `el reto de una llave nueva es para www.distrisel.com, aunque la petición llegue por localhost (${rp ?? "sin opciones"})`);
  await p.waitForTimeout(1500);
  const db = new Database(RUTA, { readonly: true });
  const llaves = db.prepare("SELECT COUNT(*) AS n FROM llaves_acceso").get().n;
  db.close();
  ok(llaves === 0, "y el navegador no la crea para otro dominio: una llave vale solo donde se creó");
}

await navegador.close();
parar();
rmSync(carpeta, { recursive: true, force: true });
console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
