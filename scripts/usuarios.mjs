/**
 * Cuentas desde la línea de órdenes.
 *
 * Existe para el problema del huevo y la gallina: las cuentas se crean desde
 * `/admin/usuarios`, pero a esa pantalla solo entra un administrador, y en una
 * instalación nueva no hay ninguno. Este guion trabaja directamente contra el
 * archivo de la base, así que crea el primero sin necesitar a nadie.
 *
 * También es la salida cuando no se puede entrar por el navegador: el único
 * administrador perdió su contraseña, o se suspendió a sí mismo por error.
 * Requiere acceso al servidor y al archivo de la base, que es exactamente la
 * barrera que se quiere.
 *
 *   node scripts/usuarios.mjs listar
 *   node scripts/usuarios.mjs crear <correo> <nombre> [cliente|empleado|admin]
 *   node scripts/usuarios.mjs rol <correo> <cliente|empleado|admin>
 *   node scripts/usuarios.mjs estado <correo> <activa|revision|suspendida>
 *   node scripts/usuarios.mjs clave <correo>
 *   node scripts/usuarios.mjs borrar <correo>
 *   node scripts/usuarios.mjs asegurar-admin <correo> <nombre>
 *
 * La contraseña no se escribe nunca en la orden: se genera y se enseña una
 * sola vez. Escribirla como argumento la dejaría en el historial del intérprete
 * y en la lista de procesos de la máquina, donde la ve cualquiera.
 */
import { randomBytes } from "node:crypto";
import Database from "better-sqlite3";
import { sellarEntrada } from "../src/lib/sello-bitacora.ts";
import bcrypt from "bcryptjs";

// La misma variable que lee la plataforma (src/lib/db.ts). En el servidor
// apunta al volumen persistente; si este guion leyera otra, escribiría en un
// archivo que la plataforma no mira y crear una cuenta no haría nada visible.
const RUTA = process.env.DATABASE_PATH || process.env.DB || "data/distrisel.db";
const db = new Database(RUTA);

const ROLES = { cliente: "customer", empleado: "employee", admin: "admin" };
const ESTADOS = { activa: "active", revision: "pending", suspendida: "suspended" };
const ETIQUETA_ROL = { customer: "cliente", employee: "empleado", admin: "admin" };
const ETIQUETA_ESTADO = { active: "activa", pending: "en revisión", suspended: "suspendida" };

/**
 * Contraseña legible: alguien se la va a dictar o a copiar a mano, así que
 * fuera las letras y los dígitos que se confunden (ni O ni 0, ni I ni l ni 1).
 */
function contrasenaNueva() {
  const letras = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(15);
  const t = Array.from(bytes, (b) => letras[b % letras.length]).join("");
  return `${t.slice(0, 5)}-${t.slice(5, 10)}-${t.slice(10)}`;
}

/** Deja constancia: una llave de repuesto que no deja rastro no sirve. */
function anotar(accion, detalle, userId = null) {
  const { lastInsertRowid } = db.prepare(
    `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, detail)
     VALUES (NULL, 'consola', ?, 'user', ?, ?)`,
  ).run(accion, userId, detalle);
  // Sellada como las de la aplicación, o rompería la cadena.
  sellarEntrada(db, Number(lastInsertRowid));
}

function buscar(correo) {
  const fila = db.prepare("SELECT * FROM users WHERE email = ?").get(correo);
  if (!fila) {
    console.error(`No hay ninguna cuenta con el correo ${correo}.`);
    process.exit(1);
  }
  return fila;
}

function listar() {
  const filas = db
    .prepare(
      `SELECT u.email, u.name, u.role, u.status, u.last_login_at,
              (SELECT COUNT(*) FROM user_totp t
                WHERE t.user_id = u.id AND t.confirmado_en IS NOT NULL)
              + (SELECT COUNT(*) FROM llaves_acceso l WHERE l.user_id = u.id) AS dosPasos
         FROM users u ORDER BY
           CASE u.role WHEN 'admin' THEN 0 WHEN 'employee' THEN 1 ELSE 2 END, u.email`,
    )
    .all();

  console.log(`Base: ${RUTA}`);
  if (!filas.length) {
    console.log("\nNo hay ninguna cuenta todavía.");
    console.log('Cree la primera:  node scripts/usuarios.mjs crear correo@empresa.com "Nombre Apellido" admin');
    return;
  }

  console.log(`\n${filas.length} ${filas.length === 1 ? "cuenta" : "cuentas"}:\n`);
  for (const f of filas) {
    const marcas = [
      ETIQUETA_ESTADO[f.status],
      f.dosPasos ? "con segundo factor" : "sin segundo factor",
      f.last_login_at ? `último ingreso ${f.last_login_at.slice(0, 10)}` : "nunca ha entrado",
    ].join(" · ");
    console.log(`  ${ETIQUETA_ROL[f.role].padEnd(9)} ${f.email.padEnd(34)} ${f.name}`);
    console.log(`  ${" ".repeat(9)} ${marcas}`);
  }

  const admins = filas.filter((f) => f.role === "admin" && f.status === "active");
  if (!admins.length) {
    console.log("\n⚠  No queda ningún administrador activo: nadie puede entrar a /admin.");
  }
}

function crear(correo, nombre, rolPedido = "cliente") {
  if (!correo || !correo.includes("@")) {
    console.error("Haga falta un correo válido. Ejemplo: node scripts/usuarios.mjs crear ana@distrisel.com.ec \"Ana Vera\" admin");
    process.exit(1);
  }
  if (!nombre) {
    console.error("Falta el nombre. Va entre comillas si lleva espacios.");
    process.exit(1);
  }
  const rol = ROLES[rolPedido];
  if (!rol) {
    console.error(`Rol desconocido: ${rolPedido}. Use cliente, empleado o admin.`);
    process.exit(1);
  }
  if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(correo)) {
    console.error(`Ya existe una cuenta con el correo ${correo}.`);
    console.error("Para darle una contraseña nueva:  node scripts/usuarios.mjs clave " + correo);
    process.exit(1);
  }

  const clave = contrasenaNueva();
  const info = db
    .prepare(
      `INSERT INTO users (email, password_hash, name, role, company, status, debe_cambiar_contrasena)
       VALUES (?, ?, ?, ?, ?, 'active', 1)`,
    )
    .run(correo, bcrypt.hashSync(clave, 10), nombre, rol, "Distrisel S.A.");

  anotar("user.creado", `${nombre} (${ETIQUETA_ROL[rol]}) desde la consola`, Number(info.lastInsertRowid));

  console.log(`Cuenta creada: ${correo} (${ETIQUETA_ROL[rol]})`);
  console.log(`\n  Contraseña provisional:  ${clave}\n`);
  console.log("No se vuelve a mostrar. Al entrar se le pedirá elegir una propia.");
  if (rol !== "customer") {
    console.log("Y tendrá que activar la verificación en dos pasos dentro del plazo.");
  }
}

function clave(correo) {
  const u = buscar(correo);
  const nueva = contrasenaNueva();
  db.prepare(
    `UPDATE users
        SET password_hash = ?, password_changed_at = datetime('now'),
            debe_cambiar_contrasena = 1
      WHERE id = ?`,
  ).run(bcrypt.hashSync(nueva, 10), u.id);
  anotar("password.restablecida", `para ${u.name}, desde la consola`, u.id);

  console.log(`Contraseña restablecida para ${correo}.`);
  console.log(`\n  Contraseña provisional:  ${nueva}\n`);
  console.log("Sus sesiones abiertas quedaron cerradas y al entrar elegirá una propia.");
}

function rol(correo, rolPedido) {
  const destino = ROLES[rolPedido];
  if (!destino) {
    console.error(`Rol desconocido: ${rolPedido}. Use cliente, empleado o admin.`);
    process.exit(1);
  }
  const u = buscar(correo);
  db.prepare("UPDATE users SET role = ? WHERE id = ?").run(destino, u.id);
  anotar("user.rol", `${u.name}: ${ETIQUETA_ROL[u.role]} → ${ETIQUETA_ROL[destino]}, desde la consola`, u.id);
  console.log(`${correo}: ahora es ${ETIQUETA_ROL[destino]}.`);
}

function estado(correo, estadoPedido) {
  const destino = ESTADOS[estadoPedido];
  if (!destino) {
    console.error(`Estado desconocido: ${estadoPedido}. Use activa, revision o suspendida.`);
    process.exit(1);
  }
  const u = buscar(correo);
  db.prepare("UPDATE users SET status = ? WHERE id = ?").run(destino, u.id);
  anotar("user.estado", `${u.name}: ${ETIQUETA_ESTADO[destino]}, desde la consola`, u.id);
  console.log(`${correo}: cuenta ${ETIQUETA_ESTADO[destino]}.`);
  if (destino !== "active") console.log("Sus sesiones abiertas dejan de valer en la próxima página que pida.");
}

function borrar(correo) {
  const u = buscar(correo);
  const pedidos = db.prepare("SELECT COUNT(*) AS n FROM orders WHERE user_id = ?").get(u.id).n;
  const tickets = db.prepare("SELECT COUNT(*) AS n FROM tickets WHERE user_id = ?").get(u.id).n;
  if (pedidos || tickets) {
    console.error(`${correo} tiene ${pedidos} solicitud(es) y ${tickets} ticket(s) a su nombre.`);
    console.error("Borrarla se los llevaría por delante. Suspéndala en su lugar:");
    console.error(`  node scripts/usuarios.mjs estado ${correo} suspendida`);
    process.exit(1);
  }
  db.prepare("DELETE FROM users WHERE id = ?").run(u.id);
  anotar("user.borrado", `${u.name} (${correo}), desde la consola`);
  console.log(`Cuenta ${correo} borrada.`);
}

/**
 * Crea un administrador solo si no queda ninguno activo. Es lo que llama el
 * contenedor al arrancar cuando se definen ADMIN_EMAIL y ADMIN_NAME: en
 * alojamientos sin consola —el plan gratuito de Render no la tiene— es la única
 * forma de que exista el primero. Si ya hay uno, no toca nada: arrancar otra
 * vez no puede crear cuentas nuevas ni cambiar contraseñas.
 */
function asegurarAdmin(correo, nombre) {
  const activo = db
    .prepare(
      "SELECT email FROM users WHERE role = 'admin' AND status = 'active' AND cuenta_arranque = 0 LIMIT 1",
    )
    .get();
  if (activo) {
    console.log(`Ya hay un administrador activo (${activo.email}); no se crea otro.`);
    return;
  }
  if (db.prepare("SELECT 1 FROM users WHERE email = ?").get(correo)) {
    // La cuenta existe pero no es administradora activa: no se la asciende sola,
    // porque eso sería dar permisos por un descuido en una variable de entorno.
    console.log(`${correo} existe pero no es un administrador activo; revíselo con «listar».`);
    return;
  }
  crear(correo, nombre, "admin");
}

const [orden, ...resto] = process.argv.slice(2);
switch (orden) {
  case "listar": listar(); break;
  case "crear": crear(resto[0], resto[1], resto[2]); break;
  case "clave": clave(resto[0]); break;
  case "rol": rol(resto[0], resto[1]); break;
  case "estado": estado(resto[0], resto[1]); break;
  case "borrar": borrar(resto[0]); break;
  case "asegurar-admin": asegurarAdmin(resto[0], resto[1]); break;
  default:
    console.log(
      "Uso:\n" +
        "  node scripts/usuarios.mjs listar\n" +
        "  node scripts/usuarios.mjs crear <correo> <nombre> [cliente|empleado|admin]\n" +
        "  node scripts/usuarios.mjs rol <correo> <cliente|empleado|admin>\n" +
        "  node scripts/usuarios.mjs estado <correo> <activa|revision|suspendida>\n" +
        "  node scripts/usuarios.mjs clave <correo>\n" +
        "  node scripts/usuarios.mjs borrar <correo>\n",
    );
    process.exit(orden ? 1 : 0);
}

db.close();
