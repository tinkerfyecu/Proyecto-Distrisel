/**
 * Deja la base lista para publicar: el catálogo, sí; la demostración, no.
 *
 * Siembra como siempre —productos, preguntas frecuentes, ajustes de la empresa
 * y las fotografías de los equipos, que es contenido real y hace falta— y
 * después retira todo lo inventado: las cuentas de demostración con sus
 * contraseñas publicadas, y los pedidos, tickets y mensajes que cuelgan de
 * ellas.
 *
 * Se hace retirando en vez de sembrando a medias porque el catálogo y las
 * preguntas viven dentro del mismo guion de siembra: separarlo en dos
 * significaría mantener dos copias de los mismos datos y que se desincronicen.
 *
 *   npm run db:produccion
 *   node scripts/usuarios.mjs crear ... admin   ← el primer administrador
 *
 * Borra lo que haya. No se ejecuta sobre una base en uso.
 */
import { existsSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";

// La misma variable que lee la plataforma (src/lib/db.ts). En el servidor
// apunta al volumen persistente; si este guion leyera otra, escribiría en un
// archivo que la plataforma no mira y crear una cuenta no haría nada visible.
const RUTA = process.env.DATABASE_PATH || process.env.DB || "data/distrisel.db";

// La clave de sesión primero: sin ella la plataforma se niega a arrancar en
// producción, y es mejor enterarse aquí que al abrir la pantalla de acceso.
execFileSync("node", ["scripts/ensure-env.mjs"], { stdio: "inherit" });

/*
 * Esto borra la base entera. Sobre una instalación de demostración es lo que se
 * quiere; sobre una en uso, se llevaría los clientes, los pedidos y los tickets
 * de verdad. Así que se niega si encuentra cuentas que no son las de la
 * demostración, salvo que se le pida expresamente con --forzar.
 */
const CORREOS_DEMO = new Set([
  "admin@distrisel.com.ec",
  "soporte@distrisel.com.ec",
  "ventas@distrisel.com.ec",
  "cliente@navieraguayas.com",
  "compras@navieraguayas.com",
  "compras@cementoslitoral.com",
  "operaciones@pesqueramanta.com",
  // La de arranque: volver a preparar una base recién publicada no pierde nada.
  "admin",
]);

if (existsSync(RUTA) && !process.argv.includes("--forzar")) {
  let reales = [];
  try {
    const previa = new Database(RUTA, { readonly: true });
    reales = previa
      .prepare("SELECT email FROM users")
      .all()
      .map((f) => f.email)
      .filter((correo) => !CORREOS_DEMO.has(correo));
    previa.close();
  } catch {
    // Un archivo que no es una base o sin la tabla de cuentas: nada que proteger.
  }
  if (reales.length) {
    console.error(`\n${RUTA} tiene ${reales.length} cuenta(s) reales, por ejemplo ${reales[0]}.`);
    console.error("Esta orden borra la base entera: se llevaría clientes, pedidos y tickets.\n");
    console.error("Para gestionar cuentas sin borrar nada:  npm run usuario listar");
    console.error("Si de verdad quiere empezar de cero:     npm run db:produccion -- --forzar\n");
    process.exit(1);
  }
}

if (existsSync(RUTA)) {
  console.log(`Se retira la base anterior (${RUTA}).`);
  for (const sufijo of ["", "-wal", "-shm"]) rmSync(RUTA + sufijo, { force: true });
}

console.log("Sembrando el catálogo…\n");
// PERMITIR_DEMO porque la siembra se niega en producción, con razón: crea
// cuentas con contraseñas públicas. Aquí se retiran en cuanto termina, antes de
// que la plataforma abra el archivo. DATABASE_PATH, para que siembre justo el
// archivo que se va a limpiar y no otro.
execFileSync("node", ["scripts/seed.ts"], {
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, PERMITIR_DEMO: "1", DATABASE_PATH: RUTA },
});

const db = new Database(RUTA);
db.pragma("foreign_keys = ON");

// El orden importa poco porque las claves foráneas van en cascada, pero se
// nombran todas para que se vea qué se lleva por delante.
const vaciar = [
  "ticket_messages",
  "tickets",
  "orders",
  "preferences",
  "chat_messages",
  "chat_conversations",
  "contact_messages",
  "page_views",
  "user_totp",
  "totp_recuperacion",
  "llaves_acceso",
  "retos_llave",
  "users",
  // Las empresas de muestra: con nombre y RUC inventados, en administración
  // parecerían clientes de verdad esperando cuentas. Antes, sus pedidos para
  // unirse, que las nombran.
  "pedidos_empresa",
  "empresas",
  // Las constancias de las cuentas de muestra no son de nadie.
  "consentimientos",
  "solicitudes_derechos",
  // Lo que iba a enviarse a sistemas externos sobre clientes de muestra.
  "integracion_eventos",
  "clientes_externos",
  "clientes_enlazados",
  "avisos_recibidos",
  "audit_log",
];

const retirado = {};
db.transaction(() => {
  for (const tabla of vaciar) {
    retirado[tabla] = db.prepare(`SELECT COUNT(*) AS n FROM ${tabla}`).get().n;
    db.prepare(`DELETE FROM ${tabla}`).run();
  }
  // Los contadores vuelven a empezar: la primera cuenta real será la número 1
  // y no la séptima, que delataría que hubo otras antes.
  db.prepare("DELETE FROM sqlite_sequence").run();
})();

const quedan = (t) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n;

console.log("Base lista para publicar.\n");
console.log("  Se conserva");
console.log(`    productos ............ ${quedan("products")}`);
console.log(`    preguntas frecuentes . ${quedan("faqs")}`);
// Las respuestas predefinidas de la mesa de ayuda son textos de trabajo, no
// datos de nadie: se quedan, como las preguntas frecuentes.
console.log(`    respuestas predefinidas ${quedan("respuestas_predefinidas")}`);
console.log(`    fotos de equipos ..... ${quedan("equipment_photos")}`);
console.log(`    ajustes .............. ${quedan("settings")}`);
console.log("\n  Se retiró");
for (const [tabla, n] of Object.entries(retirado)) {
  if (n) console.log(`    ${tabla.padEnd(20)} ${n}`);
}

/*
 * La cuenta de arranque: usuario «admin», contraseña «admin». La pidió el
 * cliente para la primera vez tras publicar. Es la credencial más probada por
 * cualquier ataque automático, así que vale exactamente para una entrada:
 *   · obliga a cambiar la contraseña antes de enseñar nada,
 *   · y exige el segundo factor en el acto, sin los días de plazo del resto
 *     del personal (el plazo se deja ya vencido).
 * Mientras exista, administración lo ve en una banda, con el botón para
 * borrarla en cuanto haya otro administrador.
 */
db.prepare(
  `INSERT INTO users
     (email, password_hash, name, role, status, debe_cambiar_contrasena,
      segundo_factor_plazo_hasta, cuenta_arranque)
   VALUES ('admin', ?, 'Administrador de arranque', 'admin', 'active', 1,
           datetime('now', '-1 minute'), 1)`,
).run(bcrypt.hashSync("admin", 10));

console.log(`
Queda una sola cuenta, la de arranque:

  usuario: admin      contraseña: admin

Entre con ella en cuanto publique —hasta que lo haga, cualquiera que la pruebe
podría quedársela—. Al entrar le pedirá una contraseña propia y activar la
verificación en dos pasos. Después cree su administrador en Usuarios y borre la
de arranque desde la banda del panel.

O, sin pasar por ella:  node scripts/usuarios.mjs crear correo@distrisel.com.ec "Nombre" admin
`);

db.close();
