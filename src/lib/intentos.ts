import "server-only";
import { headers } from "next/headers";
import { db } from "./db";

/**
 * Límite de intentos al escribir una contraseña.
 *
 * Antes solo lo tenía el código del segundo factor, así que la contraseña de
 * un cliente —que no está obligado a usarlo— se podía adivinar sin freno: un
 * guion probando miles por hora. Con esto, cinco fallos seguidos sobre el mismo
 * correo cierran la puerta un cuarto de hora, y cincuenta desde la misma
 * dirección de red también, para quien prueba una contraseña común contra
 * muchos correos a la vez.
 *
 * El precio es conocido: alguien podría bloquear a propósito la entrada de otra
 * persona durante quince minutos escribiendo mal su correo. Se acepta porque
 * dura poco, porque no da acceso a nada, y porque la alternativa —no poner
 * límite— deja abierta la puerta que de verdad importa.
 */

const FALLOS_POR_CORREO = 5;
const FALLOS_POR_RED = 50;
const MINUTOS = 15;

interface Fila {
  fallos: number;
  ultimo_fallo: string | null;
  bloqueado_hasta: string | null;
}

/**
 * Dirección de quien llama, o null si no se puede saber con garantías.
 *
 * Se toma de X-Forwarded-For **contando desde el final**, no desde el
 * principio. Cada proxy añade al final la dirección desde la que le llegó la
 * petición; lo que haya al principio lo escribió quien la envió, y puede poner
 * lo que quiera. Tomar la primera dejaría a un atacante estrenar una dirección
 * inventada en cada intento y esquivar el límite por red.
 *
 * PROXIES_DE_CONFIANZA dice cuántos proxies propios hay delante (uno en Render).
 *
 * Sin proxy delante, Next rellena la cabecera con la dirección del socket si no
 * viene, así que en local todo llega como «::1» y comparte cajón. Lo que no
 * puede impedir es que un cliente la mande escrita: expuesto a Internet sin
 * proxy, el límite por red se esquiva. El de cada correo no depende de esto y
 * sigue en pie. Si la cabecera faltara del todo se devuelve null y no se aplica
 * el límite por red: con todo el mundo en el mismo cajón, cincuenta fallos de
 * cualquiera bloquearían la entrada a todos.
 */
export async function direccionCliente(): Promise<string | null> {
  const h = await headers();
  const cadena = h
    .get("x-forwarded-for")
    ?.split(",")
    .map((d) => d.trim())
    .filter(Boolean);
  if (!cadena?.length) return null;
  const saltos = Math.max(1, Number(process.env.PROXIES_DE_CONFIANZA) || 1);
  return cadena[Math.max(0, cadena.length - saltos)] ?? null;
}

function claveCorreo(contexto: string, correo: string): string {
  return `${contexto}:${correo.trim().toLowerCase()}`;
}

function minutosHasta(fecha: string): number {
  const ms = new Date(`${fecha.replace(" ", "T")}Z`).getTime() - Date.now();
  return Math.max(1, Math.ceil(ms / 60000));
}

function sigueBloqueado(clave: string): number | null {
  const f = db
    .prepare("SELECT bloqueado_hasta FROM intentos_ingreso WHERE clave = ?")
    .get(clave) as Pick<Fila, "bloqueado_hasta"> | undefined;
  if (!f?.bloqueado_hasta) return null;
  const vigente = db
    .prepare("SELECT datetime('now') < ? AS sigue")
    .get(f.bloqueado_hasta) as { sigue: number };
  return vigente.sigue ? minutosHasta(f.bloqueado_hasta) : null;
}

/**
 * ¿Se puede intentar? Si no, devuelve el mensaje que se enseña. Se mira antes
 * de comparar la contraseña: así un correo bloqueado ni siquiera gasta el
 * cálculo de bcrypt, que es justo lo que un ataque querría hacer gastar.
 *
 * Entre esta consulta y registrar el resultado no puede colarse otra petición
 * —disparar cien a la vez para que todas pasen antes del bloqueo—: la
 * comparación con bcrypt es síncrona y todo el tramo corre sin soltar el hilo.
 * Quien llame no debe poner un `await` en medio.
 */
export function comprobarPermitido(
  contexto: string,
  correo: string,
  ip: string | null,
): string | null {
  const minutos =
    sigueBloqueado(claveCorreo(contexto, correo)) ?? (ip ? sigueBloqueado(`ip:${ip}`) : null);
  if (minutos === null) return null;
  return `Demasiados intentos. Vuelva a probar en ${minutos} ${minutos === 1 ? "minuto" : "minutos"}.`;
}

function sumarFallo(clave: string, tope: number): void {
  // Un fallo de hace más de un cuarto de hora no cuenta: la racha empieza otra
  // vez. Así quien se equivoca de vez en cuando nunca llega al tope.
  db.prepare(
    `INSERT INTO intentos_ingreso (clave, fallos, ultimo_fallo)
     VALUES (?, 1, datetime('now'))
     ON CONFLICT(clave) DO UPDATE SET
       fallos = CASE
         WHEN ultimo_fallo < datetime('now', '-${MINUTOS} minutes') THEN 1
         ELSE fallos + 1
       END,
       ultimo_fallo = datetime('now')`,
  ).run(clave);

  db.prepare(
    `UPDATE intentos_ingreso
        SET bloqueado_hasta = datetime('now', '+${MINUTOS} minutes'), fallos = 0
      WHERE clave = ? AND fallos >= ?`,
  ).run(clave, tope);
}

export function registrarFallo(contexto: string, correo: string, ip: string | null): void {
  // Cada correo inventado deja una fila; sin barrer, un guion podría llenar la
  // base de basura. Lo que lleva un día quieto y sin bloqueo ya no sirve.
  db.prepare(
    `DELETE FROM intentos_ingreso
      WHERE ultimo_fallo < datetime('now', '-1 day')
        AND (bloqueado_hasta IS NULL OR bloqueado_hasta < datetime('now'))`,
  ).run();
  sumarFallo(claveCorreo(contexto, correo), FALLOS_POR_CORREO);
  if (ip) sumarFallo(`ip:${ip}`, FALLOS_POR_RED);
}

/** Un acierto borra la racha del correo; la de la red se deja correr. */
export function registrarAcierto(contexto: string, correo: string): void {
  db.prepare("DELETE FROM intentos_ingreso WHERE clave = ?").run(claveCorreo(contexto, correo));
}

/**
 * Cuántos envíos acepta un formulario público desde una misma red en una hora.
 * No mira si salen bien o mal: un guion que crea cuentas o manda mensajes sin
 * parar acierta siempre. A diferencia de un CAPTCHA no molesta a nadie que use
 * el sitio como una persona, y no depende de ningún servicio de fuera.
 *
 * Con la dirección desconocida no se aplica, por la misma razón que el límite
 * por red de la entrada: todos acabarían en el mismo cajón.
 */
export function cuotaPorRed(
  contexto: string,
  ip: string | null,
  maximo: number,
  minutos = 60,
): string | null {
  if (!ip) return null;
  const clave = `cuota:${contexto}:${ip}`;
  const fila = db
    .prepare(
      `SELECT fallos FROM intentos_ingreso
        WHERE clave = ? AND ultimo_fallo > datetime('now', '-' || ? || ' minutes')`,
    )
    .get(clave, minutos) as { fallos: number } | undefined;
  if (fila && fila.fallos >= maximo) {
    return "Demasiados envíos desde su red en poco tiempo. Vuelva a intentarlo en una hora, o llámenos.";
  }
  // La ventana empieza con el primer envío y no se alarga con los siguientes:
  // así una hora después de empezar se vuelve a poder, pase lo que pase.
  db.prepare(
    `INSERT INTO intentos_ingreso (clave, fallos, ultimo_fallo) VALUES (?, 1, datetime('now'))
     ON CONFLICT(clave) DO UPDATE SET
       fallos = CASE WHEN ultimo_fallo > datetime('now', '-' || ? || ' minutes') THEN fallos + 1 ELSE 1 END,
       ultimo_fallo = CASE WHEN ultimo_fallo > datetime('now', '-' || ? || ' minutes') THEN ultimo_fallo ELSE datetime('now') END`,
  ).run(clave, minutos, minutos);
  return null;
}
