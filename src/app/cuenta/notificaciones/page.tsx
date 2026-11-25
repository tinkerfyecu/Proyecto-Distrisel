import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { notificacionesDe } from "@/lib/data";
import { CentroAvisos } from "@/components/avisos/centro";

export const metadata: Metadata = { title: "Avisos" };

export default async function AvisosPage() {
  const user = await requireRole("customer");
  return <CentroAvisos avisos={notificacionesDe(user.id, 100)} />;
}
