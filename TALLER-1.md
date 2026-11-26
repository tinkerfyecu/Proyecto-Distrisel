# Taller 1 — Integración de modelo de IA

## Ejecución local

1. `npm ci`
2. `npm run setup:demo`
3. Añadir en `.env.local` (archivo privado): `GEMINI_API_KEY` y `GEMINI_MODEL=gemini-3.5-flash-lite`.
4. `npm run dev` y abrir http://localhost:3000 como visitante.
5. Abrir Selva, aceptar el uso de Gemini y enviar una consulta ficticia sobre los combustibles del catálogo.

## Flujo

El componente `src/components/chat/chat-widget.tsx` envía POST a `/api/chat`.
La ruta `src/app/api/chat/route.ts` valida la solicitud y el consentimiento,
clasifica la consulta y llama a la API de Gemini desde `src/lib/asistente/gemini.ts`.
La clave se mantiene en el servidor. Se revisa la respuesta con `GuardiaSalida`
y se devuelve al frontend mediante el protocolo SSE existente. Si la API falla,
se responde mediante preguntas frecuentes locales. No se envían historiales ni
perfiles a Gemini, y se conserva el botón manual para contactar a un ejecutivo.
Gemini solo funciona en desarrollo para visitantes y datos ficticios; la ruta
original de Anthropic y sus herramientas se mantienen para el uso normal.

## Comprobación

El registro `servicios_estado` de SQLite permite distinguir una llamada de IA
exitosa de una respuesta local. La prueba en vivo debe realizarse con una clave
propia; nunca se incluye la clave en GitHub.
