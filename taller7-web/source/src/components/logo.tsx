/**
 * Marca de Distrisel, redibujada a partir del logotipo de la empresa.
 *
 * Va en SVG y no en el archivo de imagen original por tres razones: se ve
 * nítido a cualquier tamaño, pesa unos cientos de bytes, y la tinta sale de los
 * tokens del tema, de modo que el negro del original se vuelve claro sobre
 * fondo oscuro en lugar de desaparecer.
 *
 * Las letras llevan `textLength` con `lengthAdjust="spacingAndGlyphs"`: así el
 * ancho del logotipo es exactamente el mismo aunque el navegador no disponga de
 * la tipografía y caiga en otra serif. Un logotipo que cambia de ancho según la
 * máquina no es un logotipo.
 */

const SERIF = "Tinos, 'Times New Roman', Times, serif";

/** El emblema solo: disco con la mira. Para espacios cuadrados y pequeños. */
export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 240" className={className} role="img" aria-label="Distrisel">
      <defs>
        <mask id="dsl-disco-solo">
          <rect width="240" height="240" fill="black" />
          <circle cx="120" cy="120" r="104" fill="white" />
          {/* Los cortes de la mira se calan de verdad: dejan ver el fondo que
              haya detrás, como en el original impreso sobre blanco. */}
          <rect x="72" y="0" width="22" height="240" fill="black" />
          <rect x="0" y="108" width="240" height="26" fill="black" />
        </mask>
      </defs>
      <circle cx="120" cy="120" r="104" fill="var(--fg)" mask="url(#dsl-disco-solo)" />
    </svg>
  );
}

/** El logotipo completo: emblema y palabra. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      viewBox="35 50 985 262"
      className={compact ? "h-8 w-auto" : "h-10 w-auto"}
      role="img"
      aria-label="Distrisel, comercializadora de combustible"
    >
      <defs>
        <mask id="dsl-disco">
          <rect width="1030" height="330" fill="black" />
          <circle cx="140" cy="165" r="100" fill="white" />
          <rect x="106" y="0" width="21" height="330" fill="black" />
          <rect x="0" y="152" width="260" height="25" fill="black" />
        </mask>
      </defs>

      <circle cx="140" cy="165" r="100" fill="var(--fg)" mask="url(#dsl-disco)" />

      <text
        x="200"
        y="278"
        fontFamily={SERIF}
        fontWeight="700"
        fontSize="330"
        textLength="185"
        lengthAdjust="spacingAndGlyphs"
        fill="var(--fg)"
      >
        D
      </text>

      <rect x="392" y="58" width="578" height="9" fill="var(--logo-rojo)" />
      <text
        x="398"
        y="122"
        fontFamily={SERIF}
        fontWeight="700"
        fontSize="64"
        textLength="566"
        lengthAdjust="spacingAndGlyphs"
        fill="var(--logo-rojo)"
      >
        COMERCIALIZADORA
      </text>
      <rect x="392" y="132" width="578" height="8" fill="var(--logo-rojo)" />

      <text
        x="392"
        y="278"
        fontFamily={SERIF}
        fontWeight="700"
        fontSize="190"
        textLength="578"
        lengthAdjust="spacingAndGlyphs"
        fill="var(--fg)"
      >
        ISTRISEL
      </text>

      <rect x="60" y="292" width="950" height="11" fill="var(--fg)" />
    </svg>
  );
}
