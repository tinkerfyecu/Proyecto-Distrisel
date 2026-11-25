/**
 * Verificación en dos pasos y caducidad de la sesión, contra el servidor real.
 *
 * El servidor tiene que estar arrancado con la ventana de inactividad corta,
 * porque esperar media hora no es una comprobación sino una tarde perdida:
 *
 *   npm run db:reset
 *   SESSION_IDLE_MINUTES=1 PORT=3100 npm start
 *   node --experimental-strip-types scripts/prueba-seguridad.mjs
 *
 * Los códigos se calculan aquí con el mismo módulo que usa el servidor, así
 * que el recorrido teclea códigos de verdad, no una simulación.
 */
import fs from "node:fs";
import { chromium } from "playwright";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { codigoPara, pasoActual, descifrarSecreto } from "../src/lib/totp.ts";
// Para el personal hace falta resolver el segundo factor antes de llegar a su
// pantalla de seguridad; de eso se encarga la ayuda que comparten los recorridos.
import { entrarAlPortal } from "./ayuda-sesion.mjs";

// El secreto de sesión cifra los secretos TOTP; sin él no se pueden leer.
for (const linea of fs.readFileSync(".env.local", "utf8").split("\n")) {
  const m = linea.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}

const BASE = process.env.BASE || "http://localhost:3100";
const VENTANA = Number(process.env.SESSION_IDLE_MINUTES || 1) * 60;
const db = new Database(process.env.DB || "data/distrisel.db", { readonly: true });

const fallos = [];
const errores = [];
let n = 0;
const ok = (c, t) => { n++; console.log(`${c ? "  ✓" : "  ✗"} ${t}`); if (!c) fallos.push(t); };

const navegador = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const ctx = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
const p = await ctx.newPage();
p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
const esRecursoExterno = (t) =>
  /ERR_CERT_AUTHORITY_INVALID|ERR_CONNECTION_RESET|fonts\.(googleapis|gstatic)/.test(t);
p.on("console", (m) => { if (m.type() === "error" && !esRecursoExterno(m.text())) errores.push(m.text()); });

const idDe = (correo) => db.prepare("SELECT id FROM users WHERE email = ?").get(correo).id;
const filaUsuario = (correo) =>
  db.prepare("SELECT * FROM users WHERE email = ?").get(correo);

/**
 * Mueve el plazo al pasado. Es lo único que este recorrido escribe en la base,
 * y lo hace con una conexión aparte: esperar una semana de verdad para ver
 * cerrarse el plazo no es una comprobación.
 */
function vencerPlazo(correo) {
  const escritura = new Database(process.env.DB || "data/distrisel.db");
  escritura
    .prepare("UPDATE users SET segundo_factor_plazo_hasta = datetime('now', '-1 day') WHERE email = ?")
    .run(correo);
  escritura.close();
}
const filaTotp = (correo) =>
  db.prepare("SELECT * FROM user_totp WHERE user_id = ?").get(idDe(correo));
const secretoDe = (correo) => descifrarSecreto(filaTotp(correo).secreto);
const codigoDe = (correo, desfase = 0) => codigoPara(secretoDe(correo), pasoActual() + desfase);

/**
 * Un código que el servidor pueda aceptar. Hay que esperar a que el reloj entre
 * en un paso nuevo: el anterior ya se gastó al confirmar el enrolamiento y el
 * servidor —con razón— no lo acepta dos veces.
 */
async function codigoFresco(correo) {
  const gastado = filaTotp(correo).ultimo_paso;
  while (pasoActual() <= gastado) await new Promise((r) => setTimeout(r, 1000));
  return codigoPara(secretoDe(correo), pasoActual());
}

async function entrar(correo, clave, { recordar = false } = {}) {
  await p.goto(BASE + "/ingresar");
  await p.fill('input[name="email"]', correo);
  await p.fill('input[name="password"]', clave);
  if (recordar) await p.check('input[name="recordar"]');
  await p.click('button[type="submit"]');
  await p.waitForTimeout(1000);
}

/** Borra todas las cookies: como abrir el sitio en otro equipo. */
async function salir() {
  await ctx.clearCookies();
}

/** Cerrar sesión de verdad, por el botón, que no toca el equipo recordado. */
async function cerrarSesion() {
  await p.goto(BASE + "/admin");
  await p.locator('form button:has-text("Cerrar sesión")').first().click();
  await p.waitForTimeout(1200);
}

/* ============================================================ enrolamiento */
console.log("\nEnrolamiento del personal");

await entrar("admin@distrisel.com.ec", "Admin2026!");
// El primer ingreso lleva al panel, no a un trámite: hay plazo para activarlo.
ok(p.url().endsWith("/admin"),
   `el primer ingreso lleva al panel, no a la pantalla de enrolamiento (${p.url()})`);
ok(await p.locator("[data-aviso-2fa]").count() === 1,
   "con una banda que recuerda que hay que activarlo");
ok(/\d+ días/.test(await p.locator("[data-aviso-2fa]").innerText()),
   `y dice cuántos días quedan (${(await p.locator("[data-aviso-2fa]").innerText()).replace(/\n/g, " ")})`);

await p.goto(BASE + "/admin/usuarios");
await p.waitForTimeout(500);
ok(p.url().endsWith("/admin/usuarios"),
   "y se puede trabajar mientras dure el plazo");

ok(filaUsuario("admin@distrisel.com.ec").segundo_factor_plazo_hasta !== null,
   "el plazo queda anotado en el primer ingreso");
const plazoPrimero = filaUsuario("admin@distrisel.com.ec").segundo_factor_plazo_hasta;
await salir();
await entrar("admin@distrisel.com.ec", "Admin2026!");
ok(filaUsuario("admin@distrisel.com.ec").segundo_factor_plazo_hasta === plazoPrimero,
   "y volver a entrar no lo alarga");

// Con el plazo vencido vuelve el muro. Se adelanta el reloj en la base, que es
// la única forma de no esperar una semana.
vencerPlazo("admin@distrisel.com.ec");
await p.goto(BASE + "/admin/usuarios");
await p.waitForTimeout(600);
ok(p.url().endsWith("/portal/seguridad"),
   `pasado el plazo no se pasa de la pantalla de seguridad (${p.url()})`);
// Y llega pintada: encadenar dos redirecciones en una misma navegación del
// cliente dejaba la pantalla en blanco, y la dirección no lo delataba.
ok(await p.locator('button:has-text("Activar la aplicación de autenticación")').count() > 0,
   "y la pantalla llega dibujada, no en blanco");

await p.goto(BASE + "/portal/seguridad");
await p.waitForTimeout(400);
ok(await p.locator('button:has-text("Activar la aplicación de autenticación")').count() > 0,
   "la pantalla ofrece activar la verificación");
ok(/Google Authenticator/.test(await p.innerText("#contenido")),
   "explica con qué aplicaciones funciona");

await p.click('button:has-text("Activar la aplicación de autenticación")');
await p.waitForSelector("#codigo-enrolamiento", { timeout: 15000 });

ok(await p.locator('svg[role="img"][aria-label*="QR"]').count() > 0,
   "pinta el código QR");
const modulos = await p.locator('svg[role="img"][aria-label*="QR"] path').getAttribute("d");
ok(modulos.length > 500, `el QR tiene módulos de verdad (${modulos.length} caracteres de trazo)`);

const secretoPantalla = (await p.locator("#contenido p.font-mono").first().innerText()).replace(/\s/g, "");
ok(/^[A-Z2-7]{32}$/.test(secretoPantalla),
   `ofrece el secreto en base32 para teclearlo a mano (${secretoPantalla.length} caracteres)`);

const guardado = filaTotp("admin@distrisel.com.ec");
ok(!guardado.secreto.includes(secretoPantalla),
   "la base no guarda el secreto en claro");
ok(descifrarSecreto(guardado.secreto) === secretoPantalla,
   "pero descifrado coincide con el que se enseñó");
ok(guardado.confirmado_en === null,
   "queda a medias hasta que alguien demuestre que la aplicación lo leyó");

// Un enrolamiento a medias no debe exigir código al entrar: dejaría a la
// persona fuera de su propia cuenta.
await salir();
await entrar("admin@distrisel.com.ec", "Admin2026!");
ok(!p.url().includes("/ingresar/codigo"),
   "un enrolamiento a medias no pide código todavía");

await p.goto(BASE + "/portal/seguridad");
await p.waitForTimeout(500);
const secretoSegundaVez = (await p.locator("#contenido p.font-mono").first().innerText()).replace(/\s/g, "");
ok(secretoSegundaVez === secretoPantalla,
   "recargar no genera otro secreto y deja basura en el teléfono");

await p.fill("#codigo-enrolamiento", "000000");
await p.click('button:has-text("Activar verificación")');
await p.waitForTimeout(1200);
ok(await p.locator("#codigo-enrolamiento").count() > 0 && !filaTotp("admin@distrisel.com.ec").confirmado_en,
   "un código equivocado no activa nada");

await p.fill("#codigo-enrolamiento", codigoDe("admin@distrisel.com.ec"));
await p.click('button:has-text("Activar verificación")');
await p.waitForTimeout(1500);

ok(Boolean(filaTotp("admin@distrisel.com.ec").confirmado_en),
   "el código correcto activa la verificación");
const codigos = await p.locator("#contenido ul.font-mono li").allInnerTexts();
ok(codigos.length === 8, `entrega ocho códigos de respaldo (${codigos.length})`);
ok(codigos.every((c) => /^[A-Z0-9]{5}-[A-Z0-9]{5}$/.test(c)),
   "con un formato que se puede copiar a mano");
const guardadosRespaldo = db
  .prepare("SELECT hash FROM totp_recuperacion WHERE user_id = ?")
  .all(idDe("admin@distrisel.com.ec"));
ok(guardadosRespaldo.length === 8 && guardadosRespaldo.every((r) => r.hash.startsWith("$2")),
   "y los guarda con el mismo cifrado que las contraseñas, nunca en claro");

await p.goto(BASE + "/admin/usuarios");
await p.waitForTimeout(600);
ok(p.url().endsWith("/admin/usuarios"),
   "con la verificación activa ya se llega a administración");

/* ============================================================== el ingreso */
console.log("\nIngreso con segundo factor");

await salir();
await entrar("admin@distrisel.com.ec", "Admin2026!");
ok(p.url().includes("/ingresar/codigo"),
   `la contraseña sola ya no abre el portal (${p.url()})`);

// El vale a medio camino no puede valer como sesión.
await p.goto(BASE + "/admin");
await p.waitForTimeout(500);
ok(p.url().includes("/ingresar") && !p.url().includes("/admin"),
   `el vale a medias no abre ninguna página protegida (${p.url()})`);
const galletas = await ctx.cookies();
ok(galletas.some((c) => c.name === "distrisel_2fa") && !galletas.some((c) => c.name === "distrisel_session"),
   "hay cookie de espera pero todavía no de sesión");
ok(galletas.find((c) => c.name === "distrisel_2fa").httpOnly,
   "y la cookie de espera no es legible desde JavaScript");

await p.goto(BASE + "/ingresar/codigo");
await p.waitForTimeout(400);
await p.fill("#codigo", "123456");
await p.click('button:has-text("Verificar")');
await p.waitForTimeout(1200);
ok(p.url().includes("/ingresar/codigo"), "un código equivocado no deja pasar");
ok(/no es válida|no es válido/i.test(await p.innerText("body")), "y lo dice");

const codigoBueno = await codigoFresco("admin@distrisel.com.ec");
await p.fill("#codigo", codigoBueno);
await p.click('button:has-text("Verificar")');
await p.waitForTimeout(1500);
ok(p.url().endsWith("/admin"), `el código correcto abre el portal (${p.url()})`);

// Reenviar el mismo código dentro de sus 30 segundos no debe servir.
await salir();
await entrar("admin@distrisel.com.ec", "Admin2026!");
await p.fill("#codigo", codigoBueno);
await p.click('button:has-text("Verificar")');
await p.waitForTimeout(1200);
ok(p.url().includes("/ingresar/codigo"),
   "el mismo código no vale dos veces, aunque siga en pantalla");

/* ==================================================== códigos de respaldo */
console.log("\nCódigos de respaldo");

const respaldo = codigos[0];
await p.fill("#codigo", respaldo);
await p.click('button:has-text("Verificar")');
await p.waitForTimeout(1500);
ok(p.url().endsWith("/admin"), "un código de respaldo sirve para entrar");
ok(db.prepare("SELECT usado_en FROM totp_recuperacion WHERE user_id = ? AND usado_en IS NOT NULL").all(idDe("admin@distrisel.com.ec")).length === 1,
   "y queda marcado como gastado");

await salir();
await entrar("admin@distrisel.com.ec", "Admin2026!");
await p.fill("#codigo", respaldo);
await p.click('button:has-text("Verificar")');
await p.waitForTimeout(1200);
ok(p.url().includes("/ingresar/codigo"), "el mismo código de respaldo no sirve dos veces");

/* ===================================================== equipo de confianza */
console.log("\nEquipo recordado");

await salir();
await entrar("admin@distrisel.com.ec", "Admin2026!", { recordar: true });
await p.fill("#codigo", await codigoFresco("admin@distrisel.com.ec"));
await p.click('button:has-text("Verificar")');
await p.waitForTimeout(1500);
ok(p.url().endsWith("/admin"), "se puede marcar que este equipo no vuelva a preguntar");
ok((await ctx.cookies()).some((c) => c.name === "distrisel_dispositivo"),
   "y queda constancia en una cookie aparte");

// Cerrar sesión no debe borrar el equipo recordado: es lo que hace que no
// vuelva a pedir el teléfono en cada regreso.
await cerrarSesion();
ok(!(await ctx.cookies()).some((c) => c.name === "distrisel_session"),
   "cerrar sesión suelta la cookie de sesión");
ok((await ctx.cookies()).some((c) => c.name === "distrisel_dispositivo"),
   "pero no el equipo recordado, que es lo que evita pedir el teléfono cada vez");
await entrar("admin@distrisel.com.ec", "Admin2026!");
ok(!p.url().includes("/ingresar/codigo"),
   `en un equipo recordado la contraseña basta (${p.url()})`);

await p.goto(BASE + "/portal/seguridad");
await p.waitForTimeout(500);
await p.click('button:has-text("Olvidar este equipo")');
await p.waitForTimeout(1200);
ok(!(await ctx.cookies()).some((c) => c.name === "distrisel_dispositivo"),
   "y se puede revocar desde la pantalla de seguridad");

await salir();
await entrar("admin@distrisel.com.ec", "Admin2026!");
ok(p.url().includes("/ingresar/codigo"),
   "tras olvidarlo vuelve a pedir el código");
await p.fill("#codigo", await codigoFresco("admin@distrisel.com.ec"));
await p.click('button:has-text("Verificar")');
await p.waitForTimeout(1500);

/* ======================== al personal se le exige, no se le recomienda */
// Al personal no se le recomienda: se le exige, aunque esté dentro de su plazo.
const ctxPersonal = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
const e = await ctxPersonal.newPage();
await e.setExtraHTTPHeaders({ "x-forwarded-for": "198.51.100.31" });
await e.goto(BASE + "/ingresar");
await e.fill('input[name="email"]', "ventas@distrisel.com.ec");
await e.fill('input[name="password"]', "Ventas2026!");
await e.click('button[type="submit"]');
await e.waitForTimeout(1200);
ok(await e.locator("[data-aviso-2fa]").count() === 1 && await e.locator("[data-recomendar-2fa]").count() === 0,
   `un empleado sin segundo factor ve el plazo, no una recomendación (${e.url()})`);
await e.goto(BASE + "/portal/seguridad");
await e.waitForTimeout(500);
const textoPersonal = await e.innerText("#contenido").catch(() => "");
ok(/verificación es obligatoria/.test(textoPersonal) && await e.locator("[data-recomendar-2fa]").count() === 0,
   "y en su pantalla de seguridad se le dice que es obligatoria");
await ctxPersonal.close();

/* ============================================ administración: reiniciarlo */
console.log("\nReinicio desde administración");

// Primero se enrola a un empleado, que es quien perderá el teléfono.
await salir();
await entrar("soporte@distrisel.com.ec", "Soporte2026!");
ok(p.url().endsWith("/portal"), `al empleado también se le da plazo (${p.url()})`);
ok(await p.locator("[data-aviso-2fa]").count() === 1, "y también se le avisa");

// Lo activa por su cuenta, sin que nadie le cierre el paso.
await p.goto(BASE + "/portal/seguridad");
await p.waitForTimeout(600);
ok(await p.locator('button:has-text("Activar la aplicación de autenticación")').count() > 0,
   "y puede activarlo cuando quiera");
await p.click('button:has-text("Activar la aplicación de autenticación")');
await p.waitForSelector("#codigo-enrolamiento", { timeout: 15000 });
await p.fill("#codigo-enrolamiento", codigoDe("soporte@distrisel.com.ec"));
await p.click('button:has-text("Activar verificación")');
await p.waitForTimeout(1500);
ok(Boolean(filaTotp("soporte@distrisel.com.ec")?.confirmado_en), "y la activa igual");
ok(await p.locator("[data-aviso-2fa]").count() === 0,
   "con eso desaparece la banda del recordatorio");

await salir();
await entrar("admin@distrisel.com.ec", "Admin2026!");
await p.fill("#codigo", await codigoFresco("admin@distrisel.com.ec"));
await p.click('button:has-text("Verificar")');
await p.waitForTimeout(1500);

await p.goto(BASE + "/admin/usuarios?q=soporte");
await p.waitForTimeout(700);
ok(/Activa/.test(await p.innerText("table")), "la tabla de usuarios muestra quién la tiene activa");

await p.click('button:has-text("Reiniciar verificación")');
await p.waitForTimeout(400);
await p.click('button:has-text("Sí, reiniciar")');
await p.waitForTimeout(1500);
ok(!filaTotp("soporte@distrisel.com.ec"),
   "administración puede reiniciarla cuando alguien pierde el teléfono");
ok(db.prepare("SELECT COUNT(*) AS n FROM totp_recuperacion WHERE user_id = ?").get(idDe("soporte@distrisel.com.ec")).n === 0,
   "y se llevan por delante también sus códigos de respaldo");
const anotado = db
  .prepare("SELECT * FROM audit_log WHERE action = '2fa.reiniciado' ORDER BY id DESC LIMIT 1")
  .get();
ok(anotado && anotado.actor_id === idDe("admin@distrisel.com.ec"),
   "queda en la bitácora con el nombre de quien lo hizo");
ok(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('2fa.activado','session.2fa_ok','session.2fa_fallo')").get().n > 0,
   "y la bitácora recoge activaciones, aciertos y fallos");

/* ================================================= clientes: no obligados */
console.log("\nClientes");

await salir();
await entrar("cliente@navieraguayas.com", "Cliente2026!");
ok(p.url().endsWith("/cuenta"),
   `a los clientes no se les obliga; entran directo (${p.url()})`);
await p.goto(BASE + "/cuenta/seguridad");
await p.waitForTimeout(500);
ok(await p.locator('button:has-text("Activar la aplicación de autenticación")').count() > 0,
   "pero pueden activarla si quieren");
ok(!/verificación es obligatoria/.test(await p.innerText("#contenido")),
   "y no se les dice que sea obligatoria");
ok(/No es obligatoria para clientes, pero se la recomendamos/.test(await p.innerText("[data-recomendar-2fa]")),
   "sino que se les recomienda");

/* ============================================= caducidad por inactividad */
console.log(`\nCaducidad por inactividad (ventana de ${VENTANA} s)`);

// El aviso lo pinta un reloj de un segundo, así que hay que darle ese tiempo.
const avisa = await p
  .waitForSelector("[data-aviso-inactividad]", { timeout: 5000 })
  .then(() => true)
  .catch(() => false);
ok(avisa, "avisa antes de cerrar la sesión");
const primeraCuenta = await p.locator("[data-cuenta-atras]").innerText().catch(() => null);
await p.waitForTimeout(3000);
const segundaCuenta = await p.locator("[data-cuenta-atras]").innerText().catch(() => null);
ok(primeraCuenta && segundaCuenta && primeraCuenta !== segundaCuenta,
   `la cuenta atrás avanza (${primeraCuenta} → ${segundaCuenta})`);

// Trabajar mantiene viva la sesión aunque no se cambie de página.
for (let i = 0; i < 4; i++) {
  await p.waitForTimeout((VENTANA * 1000) / 3);
  await p.mouse.click(400, 300);
  await p.keyboard.press("Shift");
}
await p.goto(BASE + "/cuenta/pedidos");
await p.waitForTimeout(800);
ok(p.url().endsWith("/cuenta/pedidos"),
   "la actividad sostiene la sesión más allá de la ventana");

// Y quedarse quieto la cierra.
await p.waitForTimeout(VENTANA * 1000 + 8000);
ok(p.url().includes("/ingresar") && p.url().includes("caducada=inactividad"),
   `sin actividad la sesión se cierra sola (${p.url()})`);
ok(/sin actividad/i.test(await p.innerText("body")),
   "y la pantalla de acceso explica por qué");
ok(!(await ctx.cookies()).some((c) => c.name === "distrisel_session"),
   "la cookie de sesión desaparece");

// El destino se conserva para no perder a la persona por el camino.
await p.goto(BASE + "/cuenta/pedidos");
await p.waitForTimeout(600);
ok(p.url().includes("next=%2Fcuenta%2Fpedidos"),
   "y al volver recuerda a dónde iba");

/* ============================================================== contraseña */
console.log("\nCambio de contraseña");

const hashDe = (correo) =>
  db.prepare("SELECT password_hash FROM users WHERE email = ?").get(correo).password_hash;
const marcaDe = (correo) =>
  db.prepare("SELECT password_changed_at FROM users WHERE email = ?").get(correo).password_changed_at;

// El cliente no está obligado a segundo factor, así que entra directo.
await salir();
await entrar("cliente@navieraguayas.com", "Cliente2026!");

await p.goto(BASE + "/cuenta/perfil");
await p.waitForTimeout(500);
ok(await p.locator('#contenido input[name="current"]').count() === 0,
   "el perfil ya no repite el formulario de contraseña");
ok(await p.locator('a[href="/cuenta/seguridad"]').count() > 0,
   "pero lleva a la pantalla donde está");
ok(/no puede modificarse/.test(await p.innerText("#contenido")),
   "y dice que el correo de acceso no se cambia");
ok(await p.locator('#contenido input[name="email"]').count() === 0,
   "el correo no es un campo editable en ninguna parte del perfil");

await p.goto(BASE + "/cuenta/seguridad");
await p.waitForTimeout(500);
ok(await p.locator('input[name="current"]').count() === 1,
   "la pantalla de seguridad tiene el cambio de contraseña");
ok(await p.locator('#contenido input[name="email"]').count() === 0,
   "y tampoco deja cambiar el correo");

const formContrasena = 'form:has(input[name="current"])';
async function cambiar(actual, nueva, repetir = nueva) {
  await p.fill('input[name="current"]', actual);
  await p.fill('input[name="next"]', nueva);
  await p.fill('input[name="confirm"]', repetir);
  await p.click(`${formContrasena} button[type="submit"]`);
  await p.waitForTimeout(1100);
}

const hashInicial = hashDe("cliente@navieraguayas.com");

await cambiar("laQueNoEs2026", "ClaveNueva2026!");
ok(/no es correcta/.test(await p.innerText("#contenido")),
   "sin la contraseña actual no se cambia nada");
ok(hashDe("cliente@navieraguayas.com") === hashInicial,
   "y la guardada sigue intacta");

await cambiar("Cliente2026!", "ClaveNueva2026!", "OtraDistinta2026!");
ok(/no coinciden/.test(await p.innerText("#contenido")),
   "si las dos copias no coinciden tampoco");
ok(hashDe("cliente@navieraguayas.com") === hashInicial, "y sigue intacta");

await cambiar("Cliente2026!", "Cliente2026!");
ok(/distinta de la actual/.test(await p.innerText("#contenido")),
   "ni poniendo la misma de siempre");
ok(hashDe("cliente@navieraguayas.com") === hashInicial, "y sigue intacta");

// La longitud mínima la pide el navegador, pero el servidor no puede fiarse de
// eso: se le quita el atributo y se envía igual.
await p.evaluate(() => document.querySelector('input[name="next"]').removeAttribute("minlength"));
await cambiar("Cliente2026!", "corta", "corta");
ok(/al menos 8/.test(await p.innerText("#contenido")),
   "el servidor exige los ocho caracteres aunque el navegador no lo haga");
ok(hashDe("cliente@navieraguayas.com") === hashInicial, "y sigue intacta");

ok(marcaDe("cliente@navieraguayas.com") === null,
   "hasta aquí no se ha sellado ningún cambio");

// Otra sesión de la misma persona, como si hubiera dejado abierto otro equipo.
const otroEquipo = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
const q = await otroEquipo.newPage();
await q.goto(BASE + "/ingresar");
await q.fill('input[name="email"]', "cliente@navieraguayas.com");
await q.fill('input[name="password"]', "Cliente2026!");
await q.click('button[type="submit"]');
await q.waitForTimeout(1100);
ok(q.url().endsWith("/cuenta"), "hay una segunda sesión abierta en otro equipo");

await cambiar("Cliente2026!", "ClaveNueva2026!");
ok(/se actualizó/.test(await p.innerText("#contenido")), "con todo en orden, se cambia");
ok(hashDe("cliente@navieraguayas.com") !== hashInicial, "la guardada cambia");
ok(hashDe("cliente@navieraguayas.com").startsWith("$2"),
   "y se guarda cifrada, nunca en claro");
ok(marcaDe("cliente@navieraguayas.com") !== null, "queda sellado el momento del cambio");
ok(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'password.changed'").get().n > 0,
   "y anotado en la bitácora");

await p.goto(BASE + "/cuenta/pedidos");
await p.waitForTimeout(700);
ok(p.url().endsWith("/cuenta/pedidos"),
   "la pestaña que lo cambió sigue dentro");

// Y la otra queda fuera, sin bucle de redirecciones: el fallo que esto vigila
// dejaba al navegador dando vueltas entre el panel y el formulario.
await q.goto(BASE + "/cuenta/pedidos");
await q.waitForTimeout(800);
ok(q.url().includes("/ingresar") && q.url().includes("caducada=credenciales"),
   `la otra sesión queda cerrada (${q.url()})`);
ok(/credenciales de la cuenta cambiaron/.test(await q.innerText("body")),
   "y la pantalla de acceso explica por qué");
ok(!(await otroEquipo.cookies()).some((c) => c.name === "distrisel_session"),
   "sin dejarle la cookie puesta, que es lo que provocaba el bucle");

await salir();
await entrar("cliente@navieraguayas.com", "Cliente2026!");
ok(p.url().includes("/ingresar"), "la contraseña vieja ya no sirve");
await entrar("cliente@navieraguayas.com", "ClaveNueva2026!");
ok(p.url().endsWith("/cuenta"), `la nueva sí (${p.url()})`);

/* --------------------------------------------- también para el personal --- */

// Antes no existía: empleados y administradores no tenían ninguna pantalla con
// su perfil, así que no podían cambiar su contraseña por sí mismos.
await salir();
await entrarAlPortal(p, BASE, "ventas@distrisel.com.ec", "Ventas2026!");
await p.goto(BASE + "/portal/seguridad");
await p.waitForTimeout(600);
ok(await p.locator('input[name="current"]').count() === 1,
   "el personal también tiene el cambio de contraseña");

const hashVentas = hashDe("ventas@distrisel.com.ec");
await cambiar("Ventas2026!", "VentasNueva2026!");
ok(/se actualizó/.test(await p.innerText("#contenido")), "y le funciona");
ok(hashDe("ventas@distrisel.com.ec") !== hashVentas, "la guardada cambia");
await p.goto(BASE + "/portal/tickets");
await p.waitForTimeout(700);
ok(p.url().endsWith("/portal/tickets"), "sin perder la sesión con la que lo hizo");

await otroEquipo.close();

/* ============================== administración restablece una contraseña === */
console.log("\nRestablecer la contraseña desde administración");

// El cliente tiene ahora «ClaveNueva2026!», de la sección anterior.
const otroCliente = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
const r = await otroCliente.newPage();
await r.goto(BASE + "/ingresar");
await r.fill('input[name="email"]', "cliente@navieraguayas.com");
await r.fill('input[name="password"]', "ClaveNueva2026!");
await r.click('button[type="submit"]');
await r.waitForTimeout(1100);
ok(r.url().endsWith("/cuenta"), "el cliente tiene su sesión abierta");

await salir();
await entrarAlPortal(p, BASE, "admin@distrisel.com.ec", "Admin2026!");
await p.goto(BASE + "/admin/usuarios?q=naviera");
await p.waitForTimeout(700);
ok(await p.locator('button:has-text("Restablecer contraseña")').count() > 0,
   "la tabla de usuarios ofrece restablecer la contraseña");

await p.goto(BASE + "/admin/usuarios?q=admin@distrisel");
await p.waitForTimeout(700);
ok(await p.locator('button:has-text("Restablecer contraseña")').count() === 0,
   "pero no contra la propia cuenta, para que siempre haya un tercero de por medio");

await p.goto(BASE + "/admin/usuarios?q=naviera");
await p.waitForTimeout(700);
const hashAntes = hashDe("cliente@navieraguayas.com");
await p.click('button:has-text("Restablecer contraseña")');
await p.waitForTimeout(300);
await p.click('button:has-text("Sí, restablecer")');
await p.waitForTimeout(1300);

const provisional = await p.locator("#contenido code").first().innerText();
ok(/^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}-[A-Za-z2-9]{4}$/.test(provisional),
   `enseña una contraseña provisional (${provisional})`);
ok(!/[O0Il1]/.test(provisional),
   "sin caracteres que se confundan al dictarla por teléfono");
ok(hashDe("cliente@navieraguayas.com") !== hashAntes, "la guardada cambia");
ok(!hashDe("cliente@navieraguayas.com").includes(provisional),
   "y se guarda cifrada, no en claro");
ok(filaUsuario("cliente@navieraguayas.com").debe_cambiar_contrasena === 1,
   "queda marcada para que su dueño elija una propia");

const anotadoReset = db
  .prepare("SELECT * FROM audit_log WHERE action = 'password.restablecida' ORDER BY id DESC LIMIT 1")
  .get();
ok(anotadoReset && anotadoReset.actor_id === idDe("admin@distrisel.com.ec"),
   "y en la bitácora, con el nombre de quien lo hizo");

// La sesión que el cliente tenía abierta cae: el sello de la contraseña cambió.
await r.goto(BASE + "/cuenta/pedidos");
await r.waitForTimeout(800);
ok(r.url().includes("caducada=credenciales"),
   `la sesión que tenía abierta se cierra (${r.url()})`);

await r.goto(BASE + "/ingresar");
await r.fill('input[name="email"]', "cliente@navieraguayas.com");
await r.fill('input[name="password"]', "ClaveNueva2026!");
await r.click('button[type="submit"]');
await r.waitForTimeout(1100);
ok(r.url().includes("/ingresar"), "su contraseña anterior ya no sirve");

await r.fill('input[name="email"]', "cliente@navieraguayas.com");
await r.fill('input[name="password"]', provisional);
await r.click('button[type="submit"]');
await r.waitForTimeout(1300);
ok(r.url().endsWith("/cuenta/seguridad"),
   `con la provisional entra, pero directo a elegir otra (${r.url()})`);
ok(/contraseña propia/i.test(await r.innerText("#contenido")),
   "y se le explica por qué");

await r.goto(BASE + "/cuenta/pedidos");
await r.waitForTimeout(700);
ok(r.url().endsWith("/cuenta/seguridad"),
   "mientras no la cambie no pasa de ahí");

await r.fill('input[name="current"]', provisional);
await r.fill('input[name="next"]', "LaMiaDeVerdad2026!");
await r.fill('input[name="confirm"]', "LaMiaDeVerdad2026!");
await r.click('form:has(input[name="current"]) button[type="submit"]');
await r.waitForTimeout(1300);
ok(filaUsuario("cliente@navieraguayas.com").debe_cambiar_contrasena === 0,
   "al elegir una propia se levanta la marca");

await r.goto(BASE + "/cuenta/pedidos");
await r.waitForTimeout(700);
ok(r.url().endsWith("/cuenta/pedidos"), "y ya navega con normalidad");

await otroCliente.close();

/* ======================================================= cuentas internas */
console.log("\nCuentas internas nuevas");

// Antes, quien creaba la cuenta escribía la contraseña y nadie la cambiaba
// nunca: la sabían dos personas para siempre. Ahora la inventa el servidor y el
// empleado tiene que elegir una propia al entrar.
await p.goto(BASE + "/admin/usuarios");
await p.click('button:has-text("Crear cuenta interna")');
await p.waitForTimeout(300);
ok(await p.locator('form:has(input[name="jobTitle"]) input[type="password"]').count() === 0,
   "el formulario de cuenta interna ya no pide la contraseña");
await p.fill('input[name="name"]', "Andrea Pruebas");
await p.fill('input[name="email"]', "andrea.pruebas@distrisel.com.ec");
await p.fill('input[name="jobTitle"]', "Despacho");
await p.click('button:has-text("Crear cuenta")');
await p.waitForTimeout(1300);
const provisionalNueva = await p.locator("#contenido code").first().innerText().catch(() => "");
ok(/^[A-Za-z2-9]{5}-[A-Za-z2-9]{5}-[A-Za-z2-9]{4}$/.test(provisionalNueva),
   `enseña una provisional, una sola vez (${provisionalNueva})`);
const nueva = filaUsuario("andrea.pruebas@distrisel.com.ec");
ok(nueva?.debe_cambiar_contrasena === 1, "y la cuenta queda obligada a cambiarla");
ok(Boolean(nueva) && bcrypt.compareSync(provisionalNueva, nueva.password_hash),
   "lo guardado es el hash de esa provisional");
await p.reload();
await p.waitForTimeout(600);
ok(!(await p.content()).includes(provisionalNueva), "y al recargar ya no se ve en ninguna parte");

const enClaro = db.prepare("SELECT email, password_hash FROM users").all()
  .filter((u) => !/^\$2[aby]\$1[0-9]\$[./A-Za-z0-9]{53}$/.test(u.password_hash));
ok(enClaro.length === 0,
   `toda contraseña guardada es un hash de bcrypt (${enClaro.map((u) => u.email).join(", ") || "todas"})`);

/* ================================================================ bloqueo */
console.log("\nLímite de intentos");

await salir();
await entrar("admin@distrisel.com.ec", "Admin2026!");
ok(p.url().includes("/ingresar/codigo"), "se vuelve a la pantalla del código");

for (let i = 0; i < 5; i++) {
  await p.fill("#codigo", String(100000 + i));
  await p.click('button:has-text("Verificar")');
  await p.waitForTimeout(700);
}
const textoBloqueo = await p.innerText("body");
ok(/Demasiados intentos/.test(textoBloqueo), "tras cinco fallos se cierra la puerta un rato");
ok(Boolean(filaTotp("admin@distrisel.com.ec").bloqueado_hasta), "y queda anotado hasta cuándo");

// Ni siquiera el código bueno entra mientras dura el bloqueo.
await p.fill("#codigo", codigoPara(secretoDe("admin@distrisel.com.ec"), pasoActual() + 1));
await p.click('button:has-text("Verificar")');
await p.waitForTimeout(1000);
ok(p.url().includes("/ingresar/codigo") && /Demasiados intentos/.test(await p.innerText("body")),
   "durante el bloqueo no entra ni un código correcto y sin usar");

/* ============================== sin contraseñas de demostración a la vista */
console.log("\nSin contraseñas a la vista");

// Antes la pantalla de acceso traía un panel con las contraseñas de las cuentas
// de demostración y un botón que las escribía en el formulario. Estaban en el
// JavaScript que se descarga cualquiera, ocultas o no. Se busca en la página y
// en cada guion que carga.
const CLAVE_TEMA = "distrisel-theme";
const DEMO = ["Admin2026!", "Soporte2026!", "Ventas2026!", "Cliente2026!"];
await salir();
await p.goto(BASE + "/ingresar");
await p.waitForTimeout(500);
const htmlIngreso = await p.content();
ok(DEMO.every((c) => !htmlIngreso.includes(c)), "la pantalla de acceso no lleva ninguna contraseña");
ok(!/cuentas de demostración|rellenar/i.test(await p.innerText("body")),
   "ni el panel que las ofrecía");
ok(await p.locator('input[name="password"]').inputValue() === "", "la casilla llega vacía");

const guiones = await p.$$eval("script[src]", (ss) => ss.map((s) => s.src));
let conClave = [];
for (const g of guiones) {
  const cuerpo = await (await ctx.request.get(g)).text();
  if (DEMO.some((c) => cuerpo.includes(c))) conClave.push(g.split("/").pop());
}
ok(guiones.length > 0 && conClave.length === 0,
   `ninguno de los ${guiones.length} guiones que descarga las contiene (${conClave.join(", ") || "ninguno"})`);

/* ===================================================== límite al entrar === */
console.log("\nLímite de intentos con la contraseña");

// Cada prueba sale de una dirección propia: en local todo llega como «::1» y
// compartiría el cajón por red con el resto de recorridos.
const filaIntento = (clave) =>
  db.prepare("SELECT * FROM intentos_ingreso WHERE clave = ?").get(clave);

async function intentar(pg, correo, clave, ip) {
  // Sin sesión de un intento anterior: si uno entrara cuando no debía,
  // /ingresar redirigiría al panel y los siguientes no tendrían formulario.
  await pg.context().clearCookies();
  await pg.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  await pg.goto(BASE + "/ingresar");
  await pg.fill('input[name="email"]', correo);
  await pg.fill('input[name="password"]', clave);
  const t0 = Date.now();
  await Promise.all([
    pg.waitForResponse((r) => r.request().method() === "POST"),
    pg.click('button[type="submit"]'),
  ]);
  const ms = Date.now() - t0;
  await pg.waitForTimeout(250);
  return { ms, texto: await pg.innerText("body"), url: pg.url() };
}

const intruso = await navegador.newContext();
const ip1 = await intruso.newPage();

for (let i = 0; i < 4; i++) await intentar(ip1, "compras@cementoslitoral.com", `mala-${i}`, "198.51.100.10");
let resp = await intentar(ip1, "compras@cementoslitoral.com", "mala-4", "198.51.100.10");
ok(/Correo, usuario o contraseña incorrectos/.test(resp.texto), "los primeros cinco fallos solo dicen que no");
ok(Boolean(filaIntento("ingreso:compras@cementoslitoral.com")?.bloqueado_hasta),
   "al quinto queda anotado el bloqueo de ese correo");
resp = await intentar(ip1, "compras@cementoslitoral.com", "Cliente2026!", "198.51.100.10");
ok(/Demasiados intentos/.test(resp.texto) && resp.url.includes("/ingresar"),
   "y desde ahí no entra ni con la contraseña buena");
resp = await intentar(ip1, "Compras@CementosLitoral.com", "Cliente2026!", "198.51.100.11");
ok(/Demasiados intentos/.test(resp.texto),
   "ni cambiando mayúsculas ni de dirección de red: el bloqueo es del correo");

for (let i = 0; i < 5; i++) await intentar(ip1, "nadie@no-existe.ec", `mala-${i}`, "198.51.100.12");
resp = await intentar(ip1, "nadie@no-existe.ec", "lo-que-sea", "198.51.100.12");
ok(/Demasiados intentos/.test(resp.texto),
   "un correo que no existe se bloquea igual: la respuesta no delata quién tiene cuenta");

// El reloj —que un correo inexistente tarde lo mismo— se mide en
// prueba-cripto.mjs: desde el navegador el ruido tapa la diferencia.

for (let i = 0; i < 3; i++) await intentar(ip1, "operaciones@pesqueramanta.com", `mala-${i}`, "198.51.100.15");
ok(filaIntento("ingreso:operaciones@pesqueramanta.com")?.fallos === 3, "los fallos se van contando");
await intentar(ip1, "operaciones@pesqueramanta.com", "Cliente2026!", "198.51.100.15");
ok(!filaIntento("ingreso:operaciones@pesqueramanta.com"), "y entrar bien borra la racha");

// Por red: cincuenta fallos desde la misma dirección, cada uno contra un correo
// distinto. Lo que hay al principio de X-Forwarded-For lo escribe el cliente,
// así que cambiarlo en cada intento no tiene que servir de nada.
for (let i = 0; i < 50; i++) {
  await intentar(ip1, `barrido${i}@no-existe.ec`, "123456", `10.0.${i}.1, 203.0.113.7`);
}
ok(Boolean(filaIntento("ip:203.0.113.7")?.bloqueado_hasta),
   "cincuenta fallos desde una red la bloquean, aunque el cliente invente su dirección");
resp = await intentar(ip1, "soporte@distrisel.com.ec", "Soporte2026!", "10.9.9.9, 203.0.113.7");
ok(/Demasiados intentos/.test(resp.texto), "y desde ahí no entra nadie un rato");
ok(!filaIntento("ip:10.0.0.1"), "sin anotar las direcciones inventadas");
resp = await intentar(ip1, "nadie2@no-existe.ec", "x", "198.51.100.99");
ok(/Correo, usuario o contraseña incorrectos/.test(resp.texto), "otra red sigue pudiendo intentar");
await intruso.close();

/* ================================================ límite al cambiarla === */
console.log("\nLímite de intentos al cambiar la contraseña");

// Con una sesión robada, el formulario de cambio serviría para adivinar la
// contraseña actual sin pasar por el límite de la entrada.
const robada = await navegador.newContext();
const q2 = await robada.newPage();
await q2.setExtraHTTPHeaders({ "x-forwarded-for": "198.51.100.20" });
await q2.goto(BASE + "/ingresar");
await q2.fill('input[name="email"]', "cliente@navieraguayas.com");
await q2.fill('input[name="password"]', "LaMiaDeVerdad2026!");
await q2.click('button[type="submit"]');
await q2.waitForTimeout(1200);
await q2.goto(BASE + "/cuenta/seguridad");
async function cambiarEn(pg, actual, nueva) {
  await pg.fill('input[name="current"]', actual);
  await pg.fill('input[name="next"]', nueva);
  await pg.fill('input[name="confirm"]', nueva);
  await Promise.all([
    pg.waitForResponse((r) => r.request().method() === "POST"),
    pg.click('form:has(input[name="current"]) button[type="submit"]'),
  ]);
  await pg.waitForTimeout(300);
  return pg.innerText("body");
}
for (let i = 0; i < 5; i++) await cambiarEn(q2, `adivina-${i}`, "Secuestrada2026!");
const hashCliente = hashDe("cliente@navieraguayas.com");
const tras = await cambiarEn(q2, "LaMiaDeVerdad2026!", "Secuestrada2026!");
ok(/Demasiados intentos/.test(tras), "cinco fallos cierran también el formulario de cambio");
ok(hashDe("cliente@navieraguayas.com") === hashCliente, "y la contraseña sigue siendo la de su dueño");
await robada.close();

/* ================================ a los clientes se les recomienda === */
console.log("\nRecomendación a los clientes");

// Con otra cuenta y otro navegador: el cliente de arriba sigue sin segundo
// factor, y los bloques que vienen detrás cuentan con eso.
const otroCtx = await navegador.newContext({ viewport: { width: 1280, height: 1000 } });
const c = await otroCtx.newPage();
await c.setExtraHTTPHeaders({ "x-forwarded-for": "198.51.100.30" });
await c.goto(BASE + "/ingresar");
await c.fill('input[name="email"]', "compras@navieraguayas.com");
await c.fill('input[name="password"]', "Cliente2026!");
await c.click('button[type="submit"]');
await c.waitForURL(/\/cuenta$/, { timeout: 10000 });
ok(await c.locator("[data-recomendar-2fa]").count() === 1,
   "el panel de un cliente sin segundo factor se lo recomienda");
ok(await c.locator('[data-recomendar-2fa] a[href="/cuenta/seguridad"]').count() === 1,
   "con un enlace a donde se activa");
await c.goto(BASE + "/cuenta/seguridad");
await c.click('button:has-text("Activar la aplicación de autenticación")');
await c.waitForSelector("#codigo-enrolamiento", { timeout: 15000 });
await c.fill("#codigo-enrolamiento", codigoDe("compras@navieraguayas.com"));
await c.click('button:has-text("Activar verificación")');
await c.waitForTimeout(1500);
ok(Boolean(filaTotp("compras@navieraguayas.com")?.confirmado_en), "si la activa");
await c.goto(BASE + "/cuenta");
ok(await c.locator("[data-recomendar-2fa]").count() === 0, "deja de recomendársela en el panel");
await c.goto(BASE + "/cuenta/seguridad");
ok(await c.locator("[data-recomendar-2fa]").count() === 0, "y en la pantalla de seguridad");
await otroCtx.close();

/* ================================================== cabeceras y política === */
console.log("\nCabeceras y política de contenido");

const r1 = await ctx.request.get(BASE + "/");
const r2 = await ctx.request.get(BASE + "/");
const csp = r1.headers()["content-security-policy"] || "";
const nonceDe = (c) => c.match(/'nonce-([^']+)'/)?.[1];
ok(Boolean(nonceDe(csp)), "la respuesta lleva una política de contenido con nonce");
ok(nonceDe(csp) !== nonceDe(r2.headers()["content-security-policy"] || ""),
   "y el nonce cambia en cada petición");
ok(/script-src[^;]*'strict-dynamic'/.test(csp) && !/script-src[^;]*'unsafe-inline'/.test(csp),
   "los guiones solo corren con nonce, nunca sueltos");
ok(/frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp),
   "ni dentro de un marco ajeno, ni con objetos, ni cambiando la base");
const rCifrada = await ctx.request.get(BASE + "/", { headers: { "x-forwarded-proto": "https" } });
ok(/upgrade-insecure-requests/.test(rCifrada.headers()["content-security-policy"] || ""),
   "servida por https, pide que todo lo demás vaya cifrado");
ok(!/upgrade-insecure-requests/.test(csp),
   "y servida por http no, que mandaba las redirecciones a un https que no existe");
const html1 = await r1.text();
const sinNonce = [...html1.matchAll(/<script(?![^>]*\bnonce=)[^>]*>/g)]
  .filter((m) => !/type="application\/(ld\+)?json"/.test(m[0]));
ok(sinNonce.length === 0, `todo guion de la página lleva el nonce (${sinNonce.length} sin él)`);

const h = r1.headers();
ok(/max-age=\d{7,}/.test(h["strict-transport-security"] || ""), "obliga a HTTPS (HSTS)");
ok(h["x-frame-options"] === "DENY" && h["x-content-type-options"] === "nosniff",
   "no se deja enmarcar ni adivinar tipos");
ok(/camera=\(\)/.test(h["permissions-policy"] || "") && h["cross-origin-opener-policy"] === "same-origin",
   "ni pide cámara o micrófono, ni comparte ventana con otros sitios");

// Un guion inyectado —lo que dejaría un fallo de escapado— no llega a correr.
const atacado = await navegador.newContext();
const pa = await atacado.newPage();
const violaciones = [];
pa.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) violaciones.push(m.text()); });
await pa.route(BASE + "/contacto", async (ruta) => {
  const original = await ruta.fetch();
  const cuerpo = (await original.text()).replace("</body>", "<script>window.__inyectado = 1</script></body>");
  await ruta.fulfill({ response: original, body: cuerpo });
});
await pa.goto(BASE + "/contacto");
await pa.waitForTimeout(600);
ok(await pa.evaluate(() => window.__inyectado) === undefined, "un guion inyectado en la página no corre");
ok(violaciones.length > 0, "y el navegador lo rechaza por la política");
await pa.unroute(BASE + "/contacto");

violaciones.length = 0;
for (const ruta of ["/", "/productos/diesel-2-industrial", "/contacto", "/ingresar", "/preguntas-frecuentes"]) {
  await pa.goto(BASE + ruta);
  await pa.waitForTimeout(400);
}
ok(violaciones.length === 0, `y las páginas de verdad no tropiezan con ella (${violaciones.length})`);
// El guion del tema va escrito en la propia página: es el que más fácil
// quedaría bloqueado si se le olvidara el nonce.
await pa.evaluate((k) => localStorage.setItem(k, "dark"), CLAVE_TEMA);
await pa.goto(BASE + "/");
await pa.waitForTimeout(300);
ok(await pa.evaluate(() => document.documentElement.getAttribute("data-theme")) === "dark",
   "el guion propio que fija el tema sí corre");
await atacado.close();

/* ============================================== datos estructurados === */
console.log("\nDatos estructurados con texto hostil");

// Lo que escribe administración en una pregunta frecuente acaba dentro de una
// etiqueta <script>. Sin escapar «<», un «</script>» la cerraría y lo que siga
// sería HTML de la página.
const hostil = 'Sí </script><img src=x onerror="window.__xss=1"> & más \u2028';
const escritura = new Database(process.env.DB || "data/distrisel.db");
const idFaq = escritura
  .prepare("INSERT INTO faqs (question, answer, category, sort_order) VALUES (?, ?, 'General', 999)")
  .run("¿Prueba de escapado?", hostil).lastInsertRowid;
const faqHtml = await (await ctx.request.get(BASE + "/preguntas-frecuentes")).text();
let respuesta = null;
for (const [, bloque] of faqHtml.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
  try {
    const datos = JSON.parse(bloque);
    if (datos["@type"] === "FAQPage") {
      respuesta = datos.mainEntity.find((q) => q.name === "¿Prueba de escapado?")?.acceptedAnswer.text;
    }
  } catch { /* el bloque se cortó */ }
}
ok(respuesta === hostil, "el texto llega entero dentro de los datos estructurados");
// Basta con que no quede ni un «<» del texto: sin él no hay etiqueta que cerrar.
ok(!faqHtml.includes("Sí </"), "sin que su «</script>» cierre la etiqueta");
escritura.prepare("DELETE FROM faqs WHERE id = ?").run(idFaq);
escritura.close();

console.log(`\n${n - fallos.length}/${n} comprobaciones correctas`);
if (errores.length) {
  console.log("\nErrores de consola:");
  for (const e of [...new Set(errores)]) console.log("  ·", e);
}
await navegador.close();
db.close();
if (fallos.length) { console.log("\nFallan:", fallos.join(" | ")); process.exit(1); }
// Un error de consola es un fallo aunque ninguna comprobación lo mire: así se
// descubrió que la política de contenido rompía las redirecciones por http.
if (errores.length) process.exit(2);
