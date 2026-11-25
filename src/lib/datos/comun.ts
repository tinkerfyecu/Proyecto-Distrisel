import "server-only";
import { db } from "../db";

/**
 * Lo que comparten los módulos de datos. Las columnas de una cuenta van aquí y
 * no en cada consulta: así ninguna devuelve el hash de la contraseña por
 * descuido al añadir un «SELECT *».
 */
export const USER_FIELDS = `id, email, name, role, company, ruc, phone, job_title,
                     status, created_at, last_login_at, empresa_id,
                     cuenta_arranque, usuario`;

export function scalar(sql: string, ...params: unknown[]): number {
  const row = db.prepare(sql).get(...params) as { n: number } | undefined;
  return row?.n ?? 0;
}
