# Distrisel — Taller 7 (Amazon S3)

Esta aplicación Next.js separada reutiliza el catálogo público de partida, los estilos, las ilustraciones y la animación del proyecto. No importa el backend, SQLite, datos de clientes, ni credenciales. Las operaciones que necesitan servidor enlazan al sitio oficial mediante HTTPS. Las fotos y el contenido son los versionados en el repositorio, no los ajustes de la base de producción.

## Prueba local (desde la raíz del repositorio, rama `taller-7`)

1. `node --version` (usar Node.js 22.18 o superior).
2. `npm ci` si las dependencias no están instaladas o no están actualizadas.
3. `node scripts/build-taller7.mjs`.
4. `python -m http.server 8080 --bind 127.0.0.1 --directory taller7-web/out` (o `py -m http.server 8080 --bind 127.0.0.1 --directory taller7-web/out` en Windows).
5. Abrir http://127.0.0.1:8080 y probar los enlaces internos, FAQ y tema. Detener con Ctrl+C.

El script regenera exclusivamente `taller7-web/src`, `public`, `.next`, `out`, `app/globals.css` y `app/icon.svg` a partir de una lista explícita de archivos. No se deben editar esos archivos generados. El contenido del taller se edita en `taller7-web/app/page.tsx` o `layout.tsx`.

## GitHub

En Settings → Secrets and variables → Actions, crear tres Repository secrets con las credenciales temporales de AWS Academy: `TALLER7_AWS_ACCESS_KEY_ID`, `TALLER7_AWS_SECRET_ACCESS_KEY`, `TALLER7_AWS_SESSION_TOKEN`.

Crear dos Repository variables: `TALLER7_S3_BUCKET` = `distrisel-taller7-tinkerfyecu`, `TALLER7_AWS_REGION` = `us-east-1`.

El workflow conserva la compilación y ESLint del proyecto original, compila también esta exportación estática, sube el artefacto de un día de retención y despliega únicamente en pushes a `taller-7`. No crea roles ni proveedores IAM. El job de despliegue descarga el artefacto y sincroniza solo el frontend público. La prueba HTTP verifica el acceso público. Si las credenciales temporales vencen, actualizar los tres secrets antes de volver a ejecutar. No guardarlas en archivos ni commits.

URL: http://distrisel-taller7-tinkerfyecu.s3-website-us-east-1.amazonaws.com/

## Validación para la entrega

Después de un primer pipeline exitoso, cambiar un texto visible en `taller7-web/app/layout.tsx` o `page.tsx`, hacer commit y push en `taller-7`. Verificar el cambio en la URL (Ctrl+F5) y guardar las capturas del pipeline y la página. El sitio de S3 es HTTP y se utiliza solo para el taller; no recopila datos de clientes. No fusionar esta rama con producción sin revisión.
