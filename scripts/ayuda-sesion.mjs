/**
 * Entrar al portal desde un recorrido de comprobación, ahora que el personal
 * tiene verificación en dos pasos obligatoria.
 *
 * Se hace por la interfaz, como lo haría una persona: escanear el QR se
 * sustituye por leer el secreto que la propia pantalla ofrece para teclear a
 * mano, y el código se calcula con el mismo módulo que usa el servidor.
 */
import fs from "node:fs";
import Database from "better-sqlite3";
import { codigoPara, descifrarSecreto, pasoActual } from "../src/lib/totp.ts";

/** El secreto de sesión cifra los secretos TOTP; hay que leerlo del entorno. */
export function cargarEntorno(ruta = ".env.local") {
  if (!fs.existsSync(ruta)) return;
  for (const linea of fs.readFileSync(ruta, "utf8").split("\n")) {
    const m = linea.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
  }
}

/** Secretos ya enrolados en esta corrida, por correo. */
const enrolados = new Map();

/**
 * El secreto que ya tenga esa cuenta en la base. Hace falta porque cada
 * recorrido es un proceso nuevo y la base sobrevive entre ellos: sin esto, el
 * segundo recorrido no sabría con qué calcular el código.
 */
function secretoGuardado(correo) {
  const db = new Database(process.env.DATABASE_PATH || process.env.DB || "data/distrisel.db", { readonly: true });
  try {
    const fila = db
      .prepare(
        `SELECT t.secreto, t.ultimo_paso FROM user_totp t
           JOIN users u ON u.id = t.user_id
          WHERE u.email = ? AND t.confirmado_en IS NOT NULL`,
      )
      .get(correo);
    if (!fila) return null;
    const secreto = descifrarSecreto(fila.secreto);
    return secreto ? { secreto, gastado: fila.ultimo_paso } : null;
  } finally {
    db.close();
  }
}

async function escribirCodigo(p, selector, secreto, gastado) {
  // Hay que esperar a un paso nuevo: el servidor no acepta dos veces el mismo
  // código, ni siquiera dentro de sus treinta segundos.
  let paso = pasoActual();
  while (paso <= gastado) {
    await p.waitForTimeout(1000);
    paso = pasoActual();
  }
  await p.fill(selector, codigoPara(secreto, paso));
  return paso;
}

/**
 * Entra con un correo y una contraseña, resolviendo por el camino lo que haga
 * falta: enrolar el segundo factor la primera vez y teclear el código las
 * siguientes. Devuelve la dirección donde acaba.
 */
export async function entrarAlPortal(p, base, correo, clave) {
  await p.goto(base + "/ingresar");
  await p.fill('input[name="email"]', correo);
  await p.fill('input[name="password"]', clave);
  await p.click('button[type="submit"]');
  await p.waitForTimeout(1000);

  if (p.url().includes("/ingresar/codigo")) {
    const guardado = enrolados.get(correo) ?? secretoGuardado(correo);
    if (!guardado) {
      throw new Error(
        `No se conoce el secreto de ${correo}. ¿Está SESSION_SECRET en el entorno?`,
      );
    }
    enrolados.set(correo, guardado);
    guardado.gastado = await escribirCodigo(p, "#codigo", guardado.secreto, guardado.gastado);
    await p.click('button:has-text("Verificar")');
    await p.waitForTimeout(1400);
  }

  if (p.url().includes("/seguridad") && (await p.locator('button:has-text("Activar la aplicación de autenticación")').count())) {
    await p.click('button:has-text("Activar la aplicación de autenticación")');
    await p.waitForSelector("#codigo-enrolamiento", { timeout: 15000 });
    const secreto = (await p.locator("#contenido p.font-mono").first().innerText()).replace(/\s/g, "");
    const gastado = await escribirCodigo(p, "#codigo-enrolamiento", secreto, 0);
    await p.click('button:has-text("Activar verificación")');
    await p.waitForTimeout(1500);
    enrolados.set(correo, { secreto, gastado });
  }

  return p.url();
}
