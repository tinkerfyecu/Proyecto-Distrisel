"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { marcarLeidas } from "@/lib/data";

/** Marca como leídos los avisos propios: uno, o todos. Nunca los de otra cuenta. */
export async function marcarLeidasAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = Number(formData.get("id"));
  marcarLeidas(user.id, Number.isInteger(id) && id > 0 ? id : undefined);
  revalidatePath("/cuenta", "layout");
  revalidatePath("/portal", "layout");
}
