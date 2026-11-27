/**
 * Reglas de análisis estático.
 *
 * `next lint` quedó obsoleto y desaparece en Next 16, así que `npm run lint`
 * llama directamente al ejecutable de ESLint. La configuración de Next todavía
 * se publica en el formato antiguo, de ahí el puente `FlatCompat`.
 */
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  {
    ignores: [
      ".next/**",
      "taller7-web/.next/**",
      "taller7-web/out/**",
      "taller7-web/src/**",
      "taller7-web/source/**",
      "taller7-web/public/**",
      "taller7-web/next-env.d.ts",
      "node_modules/**",
      // Lo genera Next en cada compilación y no se versiona.
      "next-env.d.ts",
      // Salida generada de la demostración: no es código que mantengamos.
      "demo/distrisel-demo.html",
      "demo/envuelto.html",
    ],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // El guion bajo delante es la forma de decir «esto se descarta a
      // propósito», como al separar el hash de la contraseña del resto del
      // usuario. Avisar de eso sería avisar de algo deliberado.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
        },
      ],
    },
  },
];

export default config;
