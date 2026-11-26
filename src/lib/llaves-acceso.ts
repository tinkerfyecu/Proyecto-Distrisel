import "server-only";
import { headers } from "next/headers";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { audit, db } from "./db";
import { SITE_URL } from "./site-url";

/**
 * Llaves de acceso (passkeys) como segundo factor.
 *
 * La criptografía la hace @simplewebauthn/server y no un módulo propio, como
 * sí se hizo con el TOTP y el QR: verificar una llave es leer CBOR, varios
 * formatos de clave pública y de firma, y es justo el tipo de código en el que
 * un descuido deja pasar firmas falsas. Una biblioteca auditada y muy usada es
 * más segura que una escrita para este proyecto.
 *
 * Lo que sí decide este módulo: un reto de un solo uso por persona, que caduca
 * a los cinco minutos; que la llave sea de quien dice; y que el contador del
 * autenticador no retroceda.
 */

const MINUTOS_RETO = 5;
const NOMBRE_SITIO = "Distrisel";

export interface LlaveAcceso {
  id: number;
  nombre: string;
  creada: string;
  usada: string | null;
}

interface FilaLlave extends LlaveAcceso {
  user_id: number;
  credencial: string;
  clave_publica: Buffer;
  contador: number;
  transportes: string;
}

/**
 * El sitio tal como lo ve el navegador. WEBAUTHN_ORIGEN lo fija (p. ej.
 * https://distrisel.com.ec); si no, se toma de la petición.
 *
 * Tomarlo de la petición no abre la puerta a un sitio que se haga pasar por
 * este: el navegador solo firma para el dominio en el que está, y la llave
 * guardada lleva el de aquí. Un proxy de suplantación en otro dominio obtendría
 * una firma que no casa con ninguna llave guardada.
 */
export async function sitioEsperado(): Promise<{ origen: string; rpID: string }> {
  const fijo = process.env.WEBAUTHN_ORIGEN?.trim().replace(/\/+$/, "");
  if (fijo) return { origen: fijo, rpID: new URL(fijo).hostname };
  // En producción, con la dirección del sitio configurada, manda esa: las
  // llaves se crean para el dominio oficial y no para lo que diga una cabecera
  // Host. Sin configurar —las pruebas en local—, de la petición.
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_SITE_URL?.trim()) {
    const sitio = new URL(SITE_URL);
    return { origen: sitio.origin, rpID: sitio.hostname };
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const protocolo = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const origen = `${protocolo.split(",")[0].trim()}://${host}`;
  return { origen, rpID: new URL(origen).hostname };
}

/* ------------------------------------------------------------- los retos -- */

function guardarReto(userId: number, reto: string, tipo: "registro" | "ingreso"): void {
  db.prepare(
    `INSERT INTO retos_llave (user_id, reto, tipo, expira)
     VALUES (?, ?, ?, datetime('now', '+${MINUTOS_RETO} minutes'))
     ON CONFLICT(user_id) DO UPDATE SET reto = excluded.reto, tipo = excluded.tipo, expira = excluded.expira`,
  ).run(userId, reto, tipo);
}

/** El reto vigente de esa persona, y se borra: no sirve dos veces. */
function tomarReto(userId: number, tipo: "registro" | "ingreso"): string | null {
  const f = db
    .prepare(
      "SELECT reto FROM retos_llave WHERE user_id = ? AND tipo = ? AND expira > datetime('now')",
    )
    .get(userId, tipo) as { reto: string } | undefined;
  db.prepare("DELETE FROM retos_llave WHERE user_id = ?").run(userId);
  return f?.reto ?? null;
}

/* ------------------------------------------------------------- consultas -- */

export function llavesDe(userId: number): LlaveAcceso[] {
  return db
    .prepare("SELECT id, nombre, creada, usada FROM llaves_acceso WHERE user_id = ? ORDER BY id")
    .all(userId) as LlaveAcceso[];
}

function filasDe(userId: number): FilaLlave[] {
  return db.prepare("SELECT * FROM llaves_acceso WHERE user_id = ?").all(userId) as FilaLlave[];
}

const transportes = (f: FilaLlave): string[] => {
  try {
    return JSON.parse(f.transportes);
  } catch {
    return [];
  }
};

/* -------------------------------------------------------------- registro -- */

export async function opcionesRegistro(user: {
  id: number;
  email: string;
  name: string;
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  const { rpID } = await sitioEsperado();
  const opciones = await generateRegistrationOptions({
    rpName: NOMBRE_SITIO,
    rpID,
    userName: user.email,
    userDisplayName: user.name,
    // Un identificador opaco y estable: no el correo, que es un dato personal
    // y que la llave guardaría para siempre.
    userID: new TextEncoder().encode(`distrisel-${user.id}`),
    attestationType: "none",
    // Que no registre dos veces la misma llave en la misma cuenta.
    excludeCredentials: filasDe(user.id).map((f) => ({ id: f.credencial, transports: transportes(f) })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "preferred" },
  });
  guardarReto(user.id, opciones.challenge, "registro");
  return opciones;
}

export async function registrarLlave(
  user: { id: number; name: string },
  respuesta: RegistrationResponseJSON,
  nombre: string,
): Promise<{ ok: true } | { error: string }> {
  const reto = tomarReto(user.id, "registro");
  if (!reto) return { error: "La solicitud caducó. Vuelva a pulsar «Añadir llave de acceso»." };
  const { origen, rpID } = await sitioEsperado();
  let verificada;
  try {
    verificada = await verifyRegistrationResponse({
      response: respuesta,
      expectedChallenge: reto,
      expectedOrigin: origen,
      expectedRPID: rpID,
      requireUserVerification: false,
    });
  } catch (e) {
    // El motivo exacto (origen, reto, firma) va al registro del servidor, no a
    // quien la presenta: no le hace falta para nada y describe la comprobación.
    console.error("Llave de acceso rechazada:", (e as Error).message);
    return { error: "No se pudo comprobar la llave. Vuelva a intentarlo." };
  }
  if (!verificada.verified) return { error: "No se pudo comprobar la llave." };

  const { credential } = verificada.registrationInfo;
  try {
    db.prepare(
      `INSERT INTO llaves_acceso (user_id, credencial, clave_publica, contador, transportes, nombre)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      user.id,
      credential.id,
      Buffer.from(credential.publicKey),
      credential.counter,
      JSON.stringify(credential.transports ?? []),
      nombre.trim().slice(0, 60) || "Llave de acceso",
    );
  } catch {
    return { error: "Esa llave ya está registrada." };
  }
  audit({
    actorId: user.id,
    actorName: user.name,
    action: "2fa.llave_registrada",
    entity: "user",
    entityId: user.id,
    detail: nombre.trim().slice(0, 60),
  });
  return { ok: true };
}

/* --------------------------------------------------------------- ingreso -- */

export async function opcionesIngreso(userId: number): Promise<PublicKeyCredentialRequestOptionsJSON | null> {
  const filas = filasDe(userId);
  if (!filas.length) return null;
  const { rpID } = await sitioEsperado();
  const opciones = await generateAuthenticationOptions({
    rpID,
    // Solo sus llaves: el navegador no ofrece las de otras cuentas.
    allowCredentials: filas.map((f) => ({ id: f.credencial, transports: transportes(f) })),
    userVerification: "preferred",
  });
  guardarReto(userId, opciones.challenge, "ingreso");
  return opciones;
}

export async function verificarIngresoConLlave(
  userId: number,
  respuesta: AuthenticationResponseJSON,
): Promise<{ ok: true; nombre: string } | { error: string }> {
  const reto = tomarReto(userId, "ingreso");
  if (!reto) return { error: "La solicitud caducó. Vuelva a intentarlo." };
  // La llave tiene que ser de esta cuenta: si no, una llave propia valdría para
  // terminar de entrar en la cuenta de otro cuya contraseña se conoce.
  const fila = filasDe(userId).find((f) => f.credencial === respuesta.id);
  if (!fila) return { error: "Esa llave no pertenece a esta cuenta." };

  const { origen, rpID } = await sitioEsperado();
  let verificada;
  try {
    verificada = await verifyAuthenticationResponse({
      response: respuesta,
      expectedChallenge: reto,
      expectedOrigin: origen,
      expectedRPID: rpID,
      credential: {
        id: fila.credencial,
        publicKey: new Uint8Array(fila.clave_publica),
        counter: fila.contador,
        transports: transportes(fila),
      },
      requireUserVerification: false,
    });
  } catch (e) {
    // El motivo exacto (origen, reto, firma) va al registro del servidor, no a
    // quien la presenta: no le hace falta para nada y describe la comprobación.
    console.error("Llave de acceso rechazada:", (e as Error).message);
    return { error: "No se pudo comprobar la llave. Vuelva a intentarlo." };
  }
  if (!verificada.verified) return { error: "No se pudo comprobar la llave." };

  db.prepare("UPDATE llaves_acceso SET contador = ?, usada = datetime('now') WHERE id = ?").run(
    verificada.authenticationInfo.newCounter,
    fila.id,
  );
  return { ok: true, nombre: fila.nombre };
}

/* ---------------------------------------------------------------- quitar -- */

export function quitarLlave(userId: number, llaveId: number): boolean {
  const quitada =
    db.prepare("DELETE FROM llaves_acceso WHERE id = ? AND user_id = ?").run(llaveId, userId).changes > 0;
  // Quien quita una llave puede estar quitándola porque la perdió: los equipos
  // recordados hasta ahora vuelven a pedir el segundo factor.
  if (quitada) db.prepare("UPDATE users SET dispositivos_desde = datetime('now') WHERE id = ?").run(userId);
  return quitada;
}
