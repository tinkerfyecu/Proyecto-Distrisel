import "server-only";
import bcrypt from "bcryptjs";
import { audit, db, getSetting } from "./db";
import {
  cifrarSecreto,
  descifrarSecreto,
  generarCodigosRespaldo,
  generarSecreto,
  normalizarRespaldo,
  verificarCodigo,
} from "./totp";
import type { Role } from "./types";
import { comprobarPermitido, registrarAcierto, registrarFallo } from "./intentos";

/**
 * El segundo factor visto desde la base de datos: enrolar, confirmar,
 * verificar y apagar. `totp.ts` sabe de criptografía y este módulo de reglas.
 */

const MAXIMO_FALLOS = 5;
const MINUTOS_BLOQUEO = 15;

interface FilaTotp {
  user_id: number;
  secreto: string;
  confirmado_en: string | null;
  ultimo_paso: number;
  fallos: number;
  bloqueado_hasta: string | null;
}

export interface EstadoSegundoFactor {
  /** Tiene al menos un segundo factor: la aplicación, una llave de acceso, o las dos. */
  activo: boolean;
  /** La aplicación de autenticación está activa. */
  totp: boolean;
  /** Cuántas llaves de acceso tiene registradas. */
  llaves: number;
  /** Se generó un secreto pero nadie ha demostrado todavía que la app lo leyó. */
  aMedias: boolean;
  confirmadoEn: string | null;
  bloqueadoHasta: string | null;
  codigosRestantes: number;
}

function fila(userId: number): FilaTotp | undefined {
  return db.prepare("SELECT * FROM user_totp WHERE user_id = ?").get(userId) as
    | FilaTotp
    | undefined;
}

export function estadoSegundoFactor(userId: number): EstadoSegundoFactor {
  const f = fila(userId);
  const restantes = db
    .prepare(
      "SELECT COUNT(*) AS n FROM totp_recuperacion WHERE user_id = ? AND usado_en IS NULL",
    )
    .get(userId) as { n: number };

  const llaves = (
    db.prepare("SELECT COUNT(*) AS n FROM llaves_acceso WHERE user_id = ?").get(userId) as { n: number }
  ).n;

  return {
    activo: Boolean(f?.confirmado_en) || llaves > 0,
    totp: Boolean(f?.confirmado_en),
    llaves,
    aMedias: Boolean(f && !f.confirmado_en),
    confirmadoEn: f?.confirmado_en ?? null,
    bloqueadoHasta: f?.bloqueado_hasta ?? null,
    codigosRestantes: restantes.n,
  };
}

/** Quién está obligado a tener segundo factor. Se ajusta desde administración. */
export function rolesObligados(): Role[] {
  return getSetting("2fa_obligatorio", "employee,admin")
    .split(",")
    .map((r) => r.trim())
    .filter((r): r is Role => r === "customer" || r === "employee" || r === "admin");
}

export function exigeSegundoFactor(role: Role): boolean {
  return rolesObligados().includes(role);
}

/**
 * Días de margen para activarlo. Que el primer ingreso deje a alguien atrapado
 * en la pantalla de enrolamiento es una mala forma de recibir a nadie: se le
 * deja trabajar y se le avisa, y el plazo se cumple solo. Con 0 se exige desde
 * el primer momento.
 */
export function plazoDias(): number {
  const crudo = Number(getSetting("2fa_plazo_dias", "7"));
  return Number.isFinite(crudo) && crudo >= 0 ? Math.floor(crudo) : 7;
}

/* --------------------------------------------------------- enrolamiento -- */

/**
 * Empieza el enrolamiento y devuelve el secreto en claro para pintarlo en el
 * QR. Si ya había uno a medias se reemplaza: quien vuelve a esta pantalla es
 * porque el anterior no le sirvió.
 */
export function iniciarEnrolamiento(userId: number): string | null {
  const actual = fila(userId);
  if (actual?.confirmado_en) return null; // ya está activo; hay que apagarlo antes

  const secreto = generarSecreto();
  db.prepare(
    `INSERT INTO user_totp (user_id, secreto, confirmado_en, ultimo_paso, fallos, bloqueado_hasta)
     VALUES (?, ?, NULL, 0, 0, NULL)
     ON CONFLICT(user_id) DO UPDATE SET
       secreto = excluded.secreto, confirmado_en = NULL, ultimo_paso = 0,
       fallos = 0, bloqueado_hasta = NULL`,
  ).run(userId, cifrarSecreto(secreto));

  return secreto;
}

/** El secreto a medias, para volver a pintar el QR sin generar otro. */
export function secretoEnCurso(userId: number): string | null {
  const f = fila(userId);
  if (!f || f.confirmado_en) return null;
  return descifrarSecreto(f.secreto);
}

/**
 * Confirma el enrolamiento con un código de la aplicación. Exigir esta prueba
 * antes de activar nada es lo que impide que alguien se quede fuera de su
 * propia cuenta por haber escaneado mal el QR.
 */
export function confirmarEnrolamiento(
  userId: number,
  codigo: string,
  actorName: string,
): { codigos: string[] } | { error: string } {
  const f = fila(userId);
  if (!f || f.confirmado_en) return { error: "No hay un enrolamiento en curso." };

  const secreto = descifrarSecreto(f.secreto);
  if (!secreto) return { error: "El enrolamiento caducó. Vuelva a empezar." };

  const paso = verificarCodigo(secreto, codigo);
  if (paso === null) {
    return { error: "El código no coincide. Revise que la hora del teléfono sea la correcta." };
  }

  db.prepare(
    "UPDATE user_totp SET confirmado_en = datetime('now'), ultimo_paso = ? WHERE user_id = ?",
  ).run(paso, userId);

  const codigos = renovarCodigosRespaldo(userId);

  audit({
    actorId: userId,
    actorName,
    action: "2fa.activado",
    entity: "user",
    entityId: userId,
  });

  return { codigos };
}

/* -------------------------------------------------- códigos de respaldo -- */

export function renovarCodigosRespaldo(userId: number): string[] {
  const codigos = generarCodigosRespaldo();
  const borrar = db.prepare("DELETE FROM totp_recuperacion WHERE user_id = ?");
  const meter = db.prepare(
    "INSERT INTO totp_recuperacion (user_id, hash) VALUES (?, ?)",
  );
  db.transaction(() => {
    borrar.run(userId);
    for (const c of codigos) meter.run(userId, bcrypt.hashSync(normalizarRespaldo(c), 10));
  })();
  return codigos;
}

/* ---------------------------------------------------------- verificación -- */

export type ResultadoVerificacion =
  | { ok: true; conRespaldo: boolean; codigosRestantes: number }
  | { ok: false; error: string };

function minutosRestantes(hasta: string): number {
  const ms = new Date(`${hasta.replace(" ", "T")}Z`).getTime() - Date.now();
  return Math.max(1, Math.ceil(ms / 60000));
}

/**
 * Comprueba el código al entrar. Acepta tanto los seis dígitos de la
 * aplicación como uno de los códigos de respaldo, y cuenta los fallos para
 * cerrar la puerta a quien pruebe a ciegas: seis dígitos son un millón de
 * combinaciones, que sin límite se agotan en una tarde.
 */
export function verificarSegundoFactor(
  userId: number,
  codigo: string,
): ResultadoVerificacion {
  const f = fila(userId);
  if (!f || !f.confirmado_en) return verificarSoloRespaldo(userId, codigo);

  if (f.bloqueado_hasta) {
    const bloqueado = db
      .prepare("SELECT datetime('now') < ? AS sigue")
      .get(f.bloqueado_hasta) as { sigue: number };
    if (bloqueado.sigue) {
      return {
        ok: false,
        error: `Demasiados intentos. Vuelva a probar en ${minutosRestantes(f.bloqueado_hasta)} minutos.`,
      };
    }
  }

  const secreto = descifrarSecreto(f.secreto);
  const paso = secreto
    ? verificarCodigo(secreto, codigo, { ultimoPaso: f.ultimo_paso })
    : null;

  if (paso !== null) {
    db.prepare(
      "UPDATE user_totp SET ultimo_paso = ?, fallos = 0, bloqueado_hasta = NULL WHERE user_id = ?",
    ).run(paso, userId);
    return { ok: true, conRespaldo: false, codigosRestantes: estadoSegundoFactor(userId).codigosRestantes };
  }

  // Puede ser un código de respaldo.
  const respaldo = consumirRespaldo(userId, codigo);
  if (respaldo) {
    db.prepare("UPDATE user_totp SET fallos = 0, bloqueado_hasta = NULL WHERE user_id = ?").run(userId);
    return { ok: true, conRespaldo: true, codigosRestantes: estadoSegundoFactor(userId).codigosRestantes };
  }

  const fallos = f.fallos + 1;
  if (fallos >= MAXIMO_FALLOS) {
    db.prepare(
      `UPDATE user_totp SET fallos = 0,
         bloqueado_hasta = datetime('now', '+${MINUTOS_BLOQUEO} minutes')
       WHERE user_id = ?`,
    ).run(userId);
    return {
      ok: false,
      error: `Demasiados intentos. Vuelva a probar en ${MINUTOS_BLOQUEO} minutos.`,
    };
  }

  db.prepare("UPDATE user_totp SET fallos = ? WHERE user_id = ?").run(fallos, userId);
  return { ok: false, error: "El código no es válido." };
}

/**
 * Quien solo tiene llaves de acceso escribe aquí, si acaso, un código de
 * respaldo. Sin la fila de la aplicación no hay dónde contar los fallos, así
 * que se cuentan con el límite general de intentos: cinco y un cuarto de hora.
 */
function verificarSoloRespaldo(userId: number, codigo: string): ResultadoVerificacion {
  const llaves = (
    db.prepare("SELECT COUNT(*) AS n FROM llaves_acceso WHERE user_id = ?").get(userId) as { n: number }
  ).n;
  if (!llaves) return { ok: false, error: "Esta cuenta no tiene segundo factor." };
  const clave = `cuenta-${userId}`;
  const bloqueo = comprobarPermitido("respaldo", clave, null);
  if (bloqueo) return { ok: false, error: bloqueo };
  if (consumirRespaldo(userId, codigo)) {
    registrarAcierto("respaldo", clave);
    return { ok: true, conRespaldo: true, codigosRestantes: estadoSegundoFactor(userId).codigosRestantes };
  }
  registrarFallo("respaldo", clave, null);
  return { ok: false, error: "El código de respaldo no es válido." };
}

function consumirRespaldo(userId: number, codigo: string): boolean {
  const limpio = normalizarRespaldo(codigo);
  if (limpio.length < 8) return false;

  const filas = db
    .prepare("SELECT id, hash FROM totp_recuperacion WHERE user_id = ? AND usado_en IS NULL")
    .all(userId) as { id: number; hash: string }[];

  for (const r of filas) {
    if (bcrypt.compareSync(limpio, r.hash)) {
      // Se marca en vez de borrarse, para que la bitácora cuadre con lo que
      // queda: así se ve que se gastaron, no que nunca existieron.
      db.prepare("UPDATE totp_recuperacion SET usado_en = datetime('now') WHERE id = ?").run(r.id);
      return true;
    }
  }
  return false;
}

/* ------------------------------------------------------------- apagarlo -- */

/**
 * Apaga la aplicación de autenticación de quien la llama. Si le quedan llaves
 * de acceso, conserva los códigos de respaldo: siguen siendo su salida si
 * pierde la llave.
 */
export function quitarAutenticador(userId: number, actor: { id: number; name: string }): void {
  db.transaction(() => {
    db.prepare("DELETE FROM user_totp WHERE user_id = ?").run(userId);
    const llaves = (
      db.prepare("SELECT COUNT(*) AS n FROM llaves_acceso WHERE user_id = ?").get(userId) as { n: number }
    ).n;
    if (!llaves) db.prepare("DELETE FROM totp_recuperacion WHERE user_id = ?").run(userId);
    olvidarEquipos(userId);
  })();
  audit({
    actorId: actor.id,
    actorName: actor.name,
    action: "2fa.desactivado",
    entity: "user",
    entityId: userId,
    detail: "aplicación de autenticación",
  });
}

/**
 * Lo deja todo como si nunca se hubiera activado: aplicación, llaves de acceso
 * y códigos de respaldo. Es lo que hace administración cuando alguien pierde el
 * teléfono, y `npm run 2fa reiniciar`.
 */
export function desactivarSegundoFactor(
  userId: number,
  actor: { id: number; name: string },
  detalle = "",
): void {
  db.transaction(() => {
    db.prepare("DELETE FROM user_totp WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM totp_recuperacion WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM llaves_acceso WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM retos_llave WHERE user_id = ?").run(userId);
    olvidarEquipos(userId);
  })();

  audit({
    actorId: actor.id,
    actorName: actor.name,
    action: userId === actor.id ? "2fa.desactivado" : "2fa.reiniciado",
    entity: "user",
    entityId: userId,
    detail: detalle,
  });
}

/* ------------------------------------------------- equipos recordados -- */

/** Ningún equipo recordado hasta ahora vuelve a saltarse el código. */
export function olvidarEquipos(userId: number): void {
  db.prepare("UPDATE users SET dispositivos_desde = datetime('now') WHERE id = ?").run(userId);
}

/**
 * Desde cuándo (en segundos) vale un equipo recordado de esta cuenta: el último
 * cambio de contraseña o la última vez que se quitó un método. Un equipo
 * recordado antes, con una contraseña robada, no se salta el código nuevo.
 */
export function equiposValidosDesde(userId: number): number {
  const f = db
    .prepare("SELECT password_changed_at AS pwd, dispositivos_desde AS eq FROM users WHERE id = ?")
    .get(userId) as { pwd: string | null; eq: string | null } | undefined;
  const segundos = (t: string | null | undefined) => (t ? Math.floor(Date.parse(t.replace(" ", "T") + "Z") / 1000) : 0);
  return Math.max(segundos(f?.pwd), segundos(f?.eq));
}
