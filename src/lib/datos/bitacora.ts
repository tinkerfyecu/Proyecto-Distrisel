import "server-only";
import { db } from "../db";
import { verificarBitacora, type EstadoBitacora } from "../sello-bitacora";

/** Si la bitácora sigue como se escribió: ver src/lib/sello-bitacora.ts. */
export function estadoBitacora(): EstadoBitacora {
  return verificarBitacora(db);
}
