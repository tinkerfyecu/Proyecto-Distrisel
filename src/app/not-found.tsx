import Link from "next/link";
import { LogoMark } from "@/components/logo";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-5 py-16">
      <div className="w-full max-w-md text-center">
        <LogoMark className="mx-auto h-12 w-12" />
        <p className="mt-6 text-sm font-bold uppercase tracking-[0.16em] text-brand-600 dark:text-brand-400">
          Error 404
        </p>
        <h1 className="mt-2 text-3xl font-bold">Página no encontrada</h1>
        <p className="mt-3 text-pretty leading-relaxed text-fg-muted">
          La página que busca no existe o cambió de dirección. Puede volver al
          inicio o revisar nuestro catálogo de productos.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/" className="btn btn-primary">
            Volver al inicio
          </Link>
          <Link href="/productos" className="btn btn-outline">
            Ver productos
          </Link>
        </div>
      </div>
    </main>
  );
}
