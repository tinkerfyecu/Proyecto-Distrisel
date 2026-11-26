/**
 * Segundo factor desde la línea de órdenes: la salida de emergencia.
 *
 * Existe porque la verificación obligatoria se puede cerrar sobre sí misma. Un
 * administrador sin segundo factor no llega a ninguna pantalla salvo la de
 * activarlo, y ahí hace falta una aplicación de autenticación; si no la tiene
 * —o perdió el teléfono y los códigos de respaldo, y es el único
 * administrador—, no hay forma de entrar desde el navegador. Todo sistema con
 * segundo factor necesita una llave de repuesto fuera de él, y ésta es la de
 * Distrisel: hace falta acceso al servidor y al archivo de la base, que es
 * exactamente la barrera que se quiere.
 *
 *   node scripts/segundo-factor.mjs estado
 *   node scripts/segundo-factor.mjs reiniciar <correo>
 *   node scripts/segundo-factor.mjs exigir personal|todos|nadie
 *
 * Al probar la plataforma en local, `exigir nadie` deja entrar con contraseña
 * a secas. No lo deje así en el servidor de verdad.
 */
import "./entorno-consola.mjs";
import Database from "better-sqlite3";
import { sellarEntrada } from "../src/lib/sello-bitacora.ts";

// La misma variable que lee la plataforma (src/lib/db.ts). En el servidor
// apunta al volumen persistente; si este guion leyera otra, escribiría en un
// archivo que la plataforma no mira y crear una cuenta no haría nada visible.
const RUTA = process.env.DATABASE_PATH || process.env.DB || "data/distrisel.db";
const db = new Database(RUTA);

const [orden, argumento] = process.argv.slice(2);

/** Deja constancia: una llave de repuesto que no deja rastro no sirve. */
function anotar(accion, detalle, userId = null) {
  const { lastInsertRowid } = db.prepare(
    `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, detail)
     VALUES (NULL, 'consola', ?, 'user', ?, ?)`,
  ).run(accion, userId, detalle);
  // Sellada como las de la aplicación, o rompería la cadena.
  sellarEntrada(db, Number(lastInsertRowid));
}

function estado() {
  const exigidos = db
    .prepare("SELECT value FROM settings WHERE key = '2fa_obligatorio'")
    .get()?.value ?? "employee,admin";

  const filas = db
    .prepare(
      `SELECT u.email, u.name, u.role, t.confirmado_en,
              (SELECT COUNT(*) FROM totp_recuperacion r
                WHERE r.user_id = u.id AND r.usado_en IS NULL) AS respaldo,
              (SELECT COUNT(*) FROM llaves_acceso l WHERE l.user_id = u.id) AS llaves
         FROM users u LEFT JOIN user_totp t ON t.user_id = u.id
        ORDER BY u.role, u.email`,
    )
    .all();

  console.log(`Base: ${RUTA}`);
  console.log(`Obligatorio para: ${exigidos}\n`);
  for (const f of filas) {
    const metodos = [
      f.confirmado_en ? `aplicación desde ${f.confirmado_en.slice(0, 10)}` : null,
      f.llaves ? `${f.llaves} llave${f.llaves === 1 ? "" : "s"} de acceso` : null,
    ].filter(Boolean);
    const marca = metodos.length ? `${metodos.join(" + ")} · ${f.respaldo} códigos` : "sin activar";
    console.log(`  ${f.role.padEnd(9)} ${f.email.padEnd(32)} ${marca}`);
  }
}

function reiniciar(correo) {
  const usuario = db.prepare("SELECT id, name FROM users WHERE email = ?").get(correo);
  if (!usuario) {
    console.error(`No hay ninguna cuenta con el correo ${correo}.`);
    process.exit(1);
  }

  db.transaction(() => {
    db.prepare("DELETE FROM user_totp WHERE user_id = ?").run(usuario.id);
    db.prepare("DELETE FROM totp_recuperacion WHERE user_id = ?").run(usuario.id);
    db.prepare("DELETE FROM llaves_acceso WHERE user_id = ?").run(usuario.id);
    db.prepare("DELETE FROM retos_llave WHERE user_id = ?").run(usuario.id);
    // Los equipos recordados dejan de saltarse el código (src/lib/segundo-factor.ts).
    db.prepare("UPDATE users SET dispositivos_desde = datetime('now') WHERE id = ?").run(usuario.id);
    anotar("2fa.reiniciado", `desde la consola, para ${usuario.name}`, usuario.id);
  })();

  console.log(`Verificación borrada para ${correo}. Al entrar se le pedirá activarla de nuevo.`);
}

const GRUPOS = {
  personal: "employee,admin",
  todos: "customer,employee,admin",
  nadie: "",
};

function exigir(grupo) {
  if (!(grupo in GRUPOS)) {
    console.error(`Grupo desconocido: ${grupo}. Use personal, todos o nadie.`);
    process.exit(1);
  }

  const valor = GRUPOS[grupo];
  db.prepare(
    `INSERT INTO settings (key, value) VALUES ('2fa_obligatorio', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(valor);
  anotar("2fa.obligatorio", `desde la consola: "${valor || "nadie"}"`);

  console.log(`Ahora se exige a: ${valor || "nadie"}.`);
  if (!valor) {
    console.log("Recuerde volver a activarlo antes de publicar: node scripts/segundo-factor.mjs exigir personal");
  }
}

switch (orden) {
  case "estado":
    estado();
    break;
  case "reiniciar":
    if (!argumento) {
      console.error("Falta el correo. Ejemplo: node scripts/segundo-factor.mjs reiniciar admin@distrisel.com.ec");
      process.exit(1);
    }
    reiniciar(argumento);
    break;
  case "exigir":
    exigir(argumento);
    break;
  default:
    console.log(
      "Uso:\n" +
        "  node scripts/segundo-factor.mjs estado\n" +
        "  node scripts/segundo-factor.mjs reiniciar <correo>\n" +
        "  node scripts/segundo-factor.mjs exigir personal|todos|nadie\n",
    );
    process.exit(orden ? 1 : 0);
}

db.close();
