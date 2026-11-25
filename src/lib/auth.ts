import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { compararContrasena } from "./contrasenas";
import { db } from "./db";
import { estadoSegundoFactor, exigeSegundoFactor } from "./segundo-factor";
import { CABECERA_RUTA, SESSION_COOKIE, verifySession, type SessionPayload } from "./session";
import type { PublicUser, Role, User } from "./types";

/**
 * El momento del último cambio de contraseña, en segundos. Sin cambios todavía
 * devuelve 0, que es lo que llevan los vales de las sesiones ya abiertas.
 */
export function marcaContrasena(fecha: string | null | undefined): number {
  if (!fecha) return 0;
  // SQLite devuelve «YYYY-MM-DD HH:MM:SS» en UTC, sin zona.
  return Math.floor(new Date(`${fecha.replace(" ", "T")}Z`).getTime() / 1000);
}

/**
 * Utilidades de autenticación del lado del servidor.
 *
 * `getSession()` solo lee la cookie firmada; `getCurrentUser()` además
 * confirma contra la base de datos que el usuario sigue existiendo y activo,
 * de modo que suspender una cuenta invalida sus sesiones de inmediato.
 */

export async function getSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return verifySession(store.get(SESSION_COOKIE)?.value);
}

export async function getCurrentUser(): Promise<PublicUser | null> {
  const session = await getSession();
  if (!session) return null;

  const row = db
    .prepare(
      `SELECT id, email, name, role, company, ruc, phone, job_title, status,
              created_at, last_login_at, password_changed_at,
              debe_cambiar_contrasena, segundo_factor_plazo_hasta, empresa_id,
              cuenta_arranque
         FROM users WHERE id = ?`,
    )
    .get(session.uid) as PublicUser | undefined;

  if (!row || row.status === "suspended") return null;

  // Un vale firmado antes del último cambio de contraseña ya no vale: es lo que
  // convierte «cambiar la contraseña» en «echar a quien la tuviera».
  if (session.pwd < marcaContrasena(row.password_changed_at)) return null;

  return row;
}

/**
 * Exige sesión iniciada; si no la hay, envía al login conservando el destino.
 *
 * Va con `caducada=credenciales` porque aquí se llega también con una cookie
 * que el middleware considera buena —la firma es válida y no está inactiva—
 * pero que la base rechaza: la cuenta se suspendió o cambió la contraseña. Sin
 * esa marca el middleware devolvería a la persona a su panel, el panel volvería
 * al login y el navegador acabaría en un bucle de redirecciones.
 */
export async function requireUser(nextPath?: string): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) {
    const parametros = new URLSearchParams({ caducada: "credenciales" });
    if (nextPath) parametros.set("next", nextPath);
    redirect(`/ingresar?${parametros.toString()}`);
  }
  return user;
}

/** Exige que el usuario tenga uno de los roles indicados. */
export async function requireRole(
  ...roles: Role[]
): Promise<PublicUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/sin-permiso");
  return user;
}

/** Empleados y administradores comparten el portal interno. */
export async function requireStaff(): Promise<PublicUser> {
  return requireRole("employee", "admin");
}

/* ------------------------------------------------------------ credenciales */

/**
 * La cuenta que corresponde a lo escrito en «Correo o usuario». Con «@» es un
 * correo; sin él, un nombre de usuario —o «admin», que es el correo de la
 * cuenta de arranque y por eso nadie puede elegirlo como usuario—.
 */
export function cuentaPorIdentificador(identificador: string): User | undefined {
  const v = identificador.trim();
  return (
    v.includes("@")
      ? db.prepare("SELECT * FROM users WHERE email = ?").get(v)
      : db.prepare("SELECT * FROM users WHERE usuario = ? COLLATE NOCASE OR email = ?").get(v, v)
  ) as User | undefined;
}

export function verifyCredentials(
  identificador: string,
  password: string,
): { user: PublicUser } | { error: string } {
  const row = cuentaPorIdentificador(identificador);

  // Se compara siempre contra un hash para que el tiempo de respuesta no
  // revele si el correo o el usuario existen.
  const ok = compararContrasena(password, row?.password_hash);

  if (!row || !ok) return { error: "Correo, usuario o contraseña incorrectos." };
  if (row.status === "suspended")
    return {
      error: "Esta cuenta está suspendida. Comuníquese con Distrisel.",
    };

  db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(
    row.id,
  );

  const { password_hash: _omit, ...safe } = row;
  return { user: safe };
}

export function hashPassword(plain: string): string {
  return bcrypt.hashSync(plain, 10);
}

export function emailTaken(email: string): boolean {
  const row = db
    .prepare("SELECT 1 AS x FROM users WHERE email = ?")
    .get(email.trim());
  return Boolean(row);
}

/* -------------------------------------------------------- segundo factor -- */

/** Dónde se activa la verificación, según la figura de usuario. */
export function rutaSeguridad(role: Role): string {
  return role === "customer" ? "/cuenta/seguridad" : "/portal/seguridad";
}

/** Días que faltan para que se acabe el plazo, o null si no hay plazo abierto. */
export function diasDePlazo(hasta: string | null): number | null {
  if (!hasta) return null;
  const falta = new Date(`${hasta.replace(" ", "T")}Z`).getTime() - Date.now();
  if (falta <= 0) return null;
  return Math.max(1, Math.ceil(falta / 86400000));
}

/** Lo que hay que contarle a quien todavía no ha activado el segundo factor. */
export interface AvisoSegundoFactor {
  /** Ruta donde se activa. */
  destino: string;
  /** Días que quedan de plazo. */
  dias: number;
}

/**
 * Qué recordarle a esta persona sobre el segundo factor, si hay algo. Devuelve
 * null cuando ya lo tiene, cuando no se le exige, o cuando se le acabó el plazo
 * —en ese caso ya no es un recordatorio sino un muro, y lo pone
 * `exigirSegundoFactor()`—.
 */
export function avisoSegundoFactor(user: PublicUser): AvisoSegundoFactor | null {
  if (!exigeSegundoFactor(user.role)) return null;
  if (estadoSegundoFactor(user.id).activo) return null;

  const dias = diasDePlazo(user.segundo_factor_plazo_hasta);
  if (dias === null) return null;
  return { destino: rutaSeguridad(user.role), dias };
}

/**
 * Empuja a la pantalla de seguridad a quien está obligado a tener segundo
 * factor, todavía no lo activó y ya se le acabó el plazo. Lo llaman las
 * plantillas de las áreas privadas, de modo que no queda ninguna página del
 * portal accesible mientras la cuenta siga sin proteger.
 *
 * Dentro del plazo no empuja a nadie: solo se le avisa con una banda, que la
 * pone `DashboardShell`. Así el primer ingreso sirve para trabajar y no para
 * tropezar con un trámite.
 *
 * Se salta a sí misma mirando la ruta que el middleware deja en una cabecera:
 * sin eso, la propia pantalla donde se activa la verificación redirigiría a la
 * pantalla donde se activa la verificación.
 */
export async function exigirSegundoFactor(user: PublicUser): Promise<void> {
  if (!exigeSegundoFactor(user.role)) return;
  if (estadoSegundoFactor(user.id).activo) return;
  if (diasDePlazo(user.segundo_factor_plazo_hasta) !== null) return; // todavía tiene margen

  const destino = rutaSeguridad(user.role);
  const ruta = (await headers()).get(CABECERA_RUTA) ?? "";
  if (ruta === destino) return;

  redirect(destino);
}

/**
 * Quien tiene una contraseña puesta por administración no pasa de la pantalla
 * de seguridad hasta elegir una propia. Aquí no hay plazo: mientras no la
 * cambie, la persona que la restableció sabe con qué se entra a su cuenta.
 */
export async function exigirCambioContrasena(user: PublicUser): Promise<void> {
  if (!user.debe_cambiar_contrasena) return;

  const destino = rutaSeguridad(user.role);
  const ruta = (await headers()).get(CABECERA_RUTA) ?? "";
  if (ruta === destino) return;

  redirect(destino);
}
