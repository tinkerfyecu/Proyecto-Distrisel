/**
 * Ilustraciones propias, en vector, del mundo de Distrisel: el puerto, el
 * buque, el autotanque y la planta industrial.
 *
 * Se dibujan con los colores de la marca (`--color-brand-*`, `--color-accent-*`)
 * en tonos medios, que se leen bien tanto sobre el fondo claro como sobre el
 * oscuro, así que no hace falta una versión por tema. Al ser vectores pesan
 * unos pocos kilobytes y no se pixelan en ninguna pantalla.
 */

/* ---------------------------------------------------------------- puerto -- */

/** Escena panorámica: tanques de almacenamiento, buque, grúa y muelle. */
export function EscenaPuerto({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 340"
      className={className}
      preserveAspectRatio="xMidYMax slice"
      role="img"
      aria-label="Ilustración de un puerto con tanques de almacenamiento, un buque cisterna y una grúa de muelle"
    >
      <defs>
        <linearGradient id="agua" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-brand-500)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="var(--color-brand-700)" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-brand-500)" stopOpacity="0.10" />
          <stop offset="100%" stopColor="var(--color-brand-500)" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect width="1200" height="250" fill="url(#cielo)" />

      {/* Sol bajo: el único elemento cálido del conjunto */}
      <circle cx="1010" cy="86" r="26" fill="var(--color-accent-500)" opacity="0.55" />

      {/* Perfil lejano de la ciudad */}
      <g fill="var(--color-brand-700)" opacity="0.18">
        <rect x="60" y="150" width="34" height="90" />
        <rect x="100" y="126" width="26" height="114" />
        <rect x="132" y="162" width="40" height="78" />
        <rect x="1090" y="140" width="30" height="100" />
        <rect x="1126" y="164" width="44" height="76" />
      </g>

      {/* Tanques de almacenamiento */}
      <g>
        {[
          { x: 196, r: 44 },
          { x: 292, r: 34 },
        ].map((t) => (
          <g key={t.x}>
            <rect
              x={t.x - t.r}
              y={240 - t.r * 1.15}
              width={t.r * 2}
              height={t.r * 1.15}
              rx="4"
              fill="var(--color-brand-600)"
              opacity="0.5"
            />
            <ellipse
              cx={t.x}
              cy={240 - t.r * 1.15}
              rx={t.r}
              ry={t.r * 0.22}
              fill="var(--color-brand-400)"
              opacity="0.55"
            />
            <rect
              x={t.x - t.r}
              y={240 - t.r * 0.55}
              width={t.r * 2}
              height="3"
              fill="var(--color-brand-300)"
              opacity="0.5"
            />
          </g>
        ))}
        {/* Tubería que baja al muelle */}
        <path
          d="M330 214h64v26"
          fill="none"
          stroke="var(--color-brand-500)"
          strokeWidth="5"
          opacity="0.55"
        />
      </g>

      {/* Grúa de muelle */}
      <g
        fill="none"
        stroke="var(--color-brand-600)"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.65"
      >
        <path d="M902 240v-96M962 240v-96M902 144h96" />
        <path d="M998 144l-30-34" />
        <path d="M932 110h66" />
      </g>
      <path
        d="M964 112v40"
        stroke="var(--color-accent-500)"
        strokeWidth="4"
        strokeLinecap="round"
      />

      {/* Buque cisterna */}
      <g>
        {/* Casco */}
        <path
          d="M406 196h372l-30 46H430c-14 0-24-8-28-20l-8-22c-1-3 1-4 4-4h8Z"
          fill="var(--color-brand-800)"
        />
        {/* Franja de flotación */}
        <path
          d="M400 226h368l-6 10H430c-12 0-22-4-26-10Z"
          fill="var(--color-accent-500)"
          opacity="0.85"
        />
        {/* Cubierta y tanques */}
        <rect x="430" y="184" width="240" height="14" rx="3" fill="var(--color-brand-600)" />
        {[452, 506, 560, 614].map((x) => (
          <ellipse key={x} cx={x} cy="184" rx="18" ry="7" fill="var(--color-brand-400)" opacity="0.75" />
        ))}
        {/* Superestructura */}
        <rect x="684" y="150" width="76" height="46" rx="4" fill="var(--color-brand-600)" />
        <rect x="694" y="160" width="56" height="12" rx="2" fill="var(--color-brand-200)" opacity="0.75" />
        <rect x="706" y="126" width="30" height="26" rx="3" fill="var(--color-brand-700)" />
        {/* Chimenea */}
        <rect x="712" y="106" width="18" height="22" rx="3" fill="var(--color-accent-600)" />
        {/* Mástil de proa */}
        <path d="M432 184v-40" stroke="var(--color-brand-500)" strokeWidth="4" strokeLinecap="round" />
        <circle cx="432" cy="140" r="4" fill="var(--color-accent-500)" />
      </g>

      {/* Agua */}
      <rect y="240" width="1200" height="100" fill="url(#agua)" />
      <g stroke="var(--color-brand-300)" strokeWidth="3" strokeLinecap="round" opacity="0.5">
        <path d="M120 268h70M232 268h44M840 268h74M948 268h50" />
        <path d="M60 292h56M300 292h80M700 292h64M1000 292h84" />
        <path d="M180 314h96M420 314h60M860 314h70" />
      </g>

      {/* Muelle en primer plano */}
      <g fill="var(--color-brand-900)" opacity="0.55">
        <rect x="0" y="238" width="360" height="12" />
        {[40, 120, 200, 280, 340].map((x) => (
          <rect key={x} x={x} y="250" width="10" height="42" />
        ))}
      </g>
    </svg>
  );
}

/* --------------------------------------------------------------- llegada -- */

/**
 * El autotanque llegando, atado al desplazamiento de la página.
 *
 * Cierra el hero de la portada. La escena del puerto cuenta de dónde sale el
 * combustible; esta cuenta lo que el cliente ve: el camión llegando a su
 * planta. El movimiento es el asunto —un autotanque quieto es un dibujo; uno
 * que llega es un despacho—, así que no decora: dice a qué se dedica la empresa.
 *
 * El camión avanza lo que avanza quien lee: asoma por la derecha cuando la
 * franja entra por abajo y termina de llegar cuando está saliendo por arriba.
 * Quien lo mueve es `LlegadaAlEntrar`, escribiendo `--avance`; aquí solo está
 * el dibujo, con las clases a las que ese valor se aplica.
 */
export function EscenaLlegada({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 340"
      className={className}
      preserveAspectRatio="xMidYMax slice"
      role="img"
      aria-label="Ilustración de un autotanque de Distrisel llegando a una planta industrial y deteniéndose"
    >
      <defs>
        <linearGradient id="cielo-llegada" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-brand-500)" stopOpacity="0.10" />
          <stop offset="100%" stopColor="var(--color-brand-500)" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect width="1200" height="250" fill="url(#cielo-llegada)" />

      {/* La planta que espera el despacho, al fondo */}
      <g fill="var(--color-brand-700)" opacity="0.16">
        <rect x="80" y="150" width="96" height="112" rx="6" />
        <rect x="196" y="176" width="70" height="86" rx="6" />
        <rect x="286" y="128" width="26" height="134" />
        <path d="M286 128h26l-13-34Z" />
        <rect x="880" y="164" width="120" height="98" rx="8" />
        <rect x="1020" y="192" width="86" height="70" rx="6" />
        <rect x="944" y="120" width="14" height="44" />
      </g>

      {/* Tanques de almacenamiento */}
      <g opacity="0.22">
        <rect x="430" y="186" width="118" height="76" rx="10" fill="var(--color-brand-600)" />
        <rect x="430" y="186" width="118" height="9" rx="4.5" fill="var(--color-brand-800)" />
        <rect x="572" y="206" width="86" height="56" rx="9" fill="var(--color-brand-600)" />
        <rect x="572" y="206" width="86" height="8" rx="4" fill="var(--color-brand-800)" />
      </g>

      {/* Calzada. La línea discontinua va por debajo del camión: queda en el
          carril de acá y él en el de allá, que es lo que da la profundidad. */}
      <rect y="250" width="1200" height="90" fill="var(--color-brand-900)" opacity="0.14" />
      <rect y="250" width="1200" height="4" fill="var(--color-brand-800)" opacity="0.35" />
      <g fill="var(--color-accent-500)" opacity="0.55">
        {[40, 190, 340, 490, 640, 790, 940, 1090].map((x) => (
          <rect key={x} x={x} y="328" width="72" height="5" rx="2.5" />
        ))}
      </g>

      {/* El autotanque. El grupo de fuera lleva el viaje; el de dentro, la
          colocación, para que una transformación no pise a la otra. */}
      <g className="autotanque-llega">
        <g transform="translate(236 146) scale(1.05)">
          {/* Polvo que levanta la frenada, se disipa al parar */}
          <g className="autotanque-polvo" fill="var(--color-brand-700)" opacity="0.18">
            <ellipse cx="300" cy="136" rx="30" ry="9" />
            <ellipse cx="352" cy="140" rx="20" ry="6" />
          </g>

          <g className="autotanque-cuerpo">
            {/* Cisterna */}
            <rect x="108" y="58" width="164" height="60" rx="30" fill="var(--color-brand-600)" />
            <ellipse cx="272" cy="88" rx="12" ry="30" fill="var(--color-brand-400)" opacity="0.6" />
            <rect x="150" y="50" width="16" height="10" rx="3" fill="var(--color-brand-700)" />
            <rect x="206" y="50" width="16" height="10" rx="3" fill="var(--color-brand-700)" />
            <rect x="120" y="100" width="140" height="5" rx="2.5" fill="var(--color-accent-500)" opacity="0.9" />

            {/* Cabina */}
            <path
              d="M40 118V78c0-4 3-7 7-7h30l24 28v19c0 4-3 7-7 7H47c-4 0-7-3-7-7Z"
              fill="var(--color-brand-700)"
            />
            <path d="M78 78h14l17 20H78V78Z" fill="var(--color-brand-200)" opacity="0.8" />
            <rect x="36" y="104" width="8" height="10" rx="2" fill="var(--color-accent-500)" />

            {/* Chasis */}
            <rect x="96" y="118" width="180" height="8" rx="3" fill="var(--color-brand-800)" />
          </g>

          {/* Ruedas: los radios son los que dejan ver que giran —una rueda lisa
              gira igual y no se nota—. */}
          {[68, 132, 176, 246].map((x) => (
            <g key={x} className="autotanque-rueda">
              <circle cx={x} cy="132" r="15" fill="var(--color-brand-900)" />
              <circle cx={x} cy="132" r="6" fill="var(--color-brand-400)" opacity="0.7" />
              <g stroke="var(--color-brand-400)" strokeWidth="2" strokeLinecap="round" opacity="0.55">
                <path d={`M${x} ${132 - 11}v6M${x} ${132 + 5}v6M${x - 11} 132h6M${x + 5} 132h6`} />
              </g>
            </g>
          ))}
        </g>
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------- productos -- */

/** Autotanque: el despacho por carretera del Diesel 2. */
export function IlustracionAutotanque({
  className = "",
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 320 180"
      className={className}
      style={style}
      role="img"
      aria-label="Ilustración de un autotanque de combustible"
    >
      <rect x="18" y="140" width="284" height="5" rx="2.5" fill="var(--color-brand-500)" opacity="0.3" />

      {/* Cisterna */}
      <rect x="108" y="58" width="164" height="60" rx="30" fill="var(--color-brand-600)" />
      <ellipse cx="272" cy="88" rx="12" ry="30" fill="var(--color-brand-400)" opacity="0.6" />
      <rect x="150" y="50" width="16" height="10" rx="3" fill="var(--color-brand-700)" />
      <rect x="206" y="50" width="16" height="10" rx="3" fill="var(--color-brand-700)" />
      <rect x="120" y="100" width="140" height="5" rx="2.5" fill="var(--color-accent-500)" opacity="0.9" />

      {/* Cabina */}
      <path
        d="M40 118V78c0-4 3-7 7-7h30l24 28v19c0 4-3 7-7 7H47c-4 0-7-3-7-7Z"
        fill="var(--color-brand-700)"
      />
      <path d="M78 78h14l17 20H78V78Z" fill="var(--color-brand-200)" opacity="0.8" />
      <rect x="36" y="104" width="8" height="10" rx="2" fill="var(--color-accent-500)" />

      {/* Chasis */}
      <rect x="96" y="118" width="180" height="8" rx="3" fill="var(--color-brand-800)" />

      {/* Ruedas */}
      {[68, 132, 176, 246].map((x) => (
        <g key={x}>
          <circle cx={x} cy="132" r="15" fill="var(--color-brand-900)" />
          <circle cx={x} cy="132" r="6" fill="var(--color-brand-400)" opacity="0.7" />
        </g>
      ))}
    </svg>
  );
}

/** Planta industrial: el destino del Fuel Oil en calderas y hornos. */
export function IlustracionPlanta({
  className = "",
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 320 180"
      className={className}
      style={style}
      role="img"
      aria-label="Ilustración de una planta industrial con chimeneas y calderas"
    >
      <rect x="18" y="146" width="284" height="5" rx="2.5" fill="var(--color-accent-500)" opacity="0.3" />

      {/* Vapor */}
      <g fill="var(--color-brand-300)" opacity="0.45">
        <circle cx="86" cy="34" r="13" />
        <circle cx="104" cy="24" r="9" />
        <circle cx="68" cy="26" r="8" />
        <circle cx="196" cy="44" r="10" />
        <circle cx="211" cy="36" r="7" />
      </g>

      {/* Chimeneas */}
      <path d="M74 146V52h26v94Z" fill="var(--color-brand-700)" />
      <rect x="70" y="46" width="34" height="8" rx="3" fill="var(--color-accent-600)" />
      <path d="M186 146V60h20v86Z" fill="var(--color-brand-600)" />
      <rect x="182" y="54" width="28" height="7" rx="3" fill="var(--color-accent-600)" />

      {/* Nave principal */}
      <path d="M110 146V96h68v50Z" fill="var(--color-brand-600)" />
      <path d="M110 96l34-22 34 22Z" fill="var(--color-brand-700)" />
      {[120, 140, 160].map((x) => (
        <rect key={x} x={x} y="108" width="12" height="14" rx="2" fill="var(--color-accent-500)" opacity="0.75" />
      ))}

      {/* Caldera cilíndrica */}
      <rect x="216" y="98" width="56" height="48" rx="10" fill="var(--color-brand-500)" opacity="0.85" />
      <rect x="224" y="112" width="40" height="4" rx="2" fill="var(--color-brand-200)" opacity="0.8" />
      <rect x="224" y="124" width="40" height="4" rx="2" fill="var(--color-brand-200)" opacity="0.5" />

      {/* Tubería */}
      <path
        d="M178 134h38"
        stroke="var(--color-brand-800)"
        strokeWidth="7"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Embarcación de bandera nacional: el destino del sector naviero. */
export function IlustracionBuque({
  className = "",
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 320 180"
      className={className}
      style={style}
      role="img"
      aria-label="Ilustración de una embarcación abasteciéndose de combustible"
    >
      {/* Casco */}
      <path
        d="M52 108h216l-26 40H82c-12 0-22-7-26-18l-8-18c-1-3 1-4 4-4Z"
        fill="var(--color-brand-800)"
      />
      <path
        d="M48 132h218l-5 8H82c-13 0-24-3-30-8Z"
        fill="var(--color-accent-500)"
        opacity="0.9"
      />

      {/* Cubierta y caseta */}
      <rect x="80" y="98" width="150" height="12" rx="3" fill="var(--color-brand-600)" />
      <rect x="164" y="66" width="62" height="34" rx="4" fill="var(--color-brand-600)" />
      <rect x="174" y="76" width="42" height="11" rx="2" fill="var(--color-brand-200)" opacity="0.8" />
      <rect x="182" y="48" width="24" height="20" rx="3" fill="var(--color-brand-700)" />

      {/* Mástil y bandera */}
      <path d="M104 98V44" stroke="var(--color-brand-500)" strokeWidth="5" strokeLinecap="round" />
      <path d="M106 46h30l-9 11 9 11h-30Z" fill="var(--color-accent-500)" />

      {/* Manguera de abastecimiento */}
      <path
        d="M258 96c22 0 30 10 30 22"
        fill="none"
        stroke="var(--color-brand-500)"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.8"
      />
      <circle cx="288" cy="122" r="7" fill="var(--color-accent-600)" />

      {/* Agua */}
      <g stroke="var(--color-brand-400)" strokeWidth="4" strokeLinecap="round" opacity="0.55">
        <path d="M28 156h56M104 156h44M186 156h66M266 156h30" />
        <path d="M56 170h48M150 170h70M244 170h34" />
      </g>
    </svg>
  );
}

/**
 * Cada producto tiene su ilustración, elegida por el destino habitual del
 * combustible. Si mañana se añade un producto nuevo, cae en la del autotanque
 * hasta que se le dibuje la suya.
 */
/**
 * Campo de cultivo con un tractor: la escena del sector agrícola.
 *
 * Tiene la suya y no la del producto porque lo alimenta el Diesel 2, cuya
 * escena es un autotanque, y una tarjeta de campo con un camión no dice
 * «campo». Usa los mismos tokens que las demás, así que sigue al tema.
 */
export function IlustracionCampo({
  className = "",
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 320 180"
      className={className}
      style={style}
      role="img"
      aria-label="Ilustración de un tractor trabajando un campo de cultivo"
    >
      {/* Sol bajo, que da la hora del riego */}
      <circle cx="258" cy="44" r="18" fill="var(--color-accent-500)" opacity="0.35" />

      {/* Lomas del fondo */}
      <path d="M0 118c38-20 70-18 104 2 30 17 58 14 86-4 26-17 20-6 130-10v74H0Z"
            fill="var(--color-brand-700)" opacity="0.28" />

      {/* Suelo */}
      <path d="M0 132h320v48H0Z" fill="var(--color-brand-600)" opacity="0.45" />

      {/* Surcos: convergen para dar fondo al encuadre */}
      <g stroke="var(--color-brand-800)" strokeWidth="2.5" opacity="0.35" strokeLinecap="round">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path key={i} d={`M${-20 + i * 70} 180L${86 + i * 24} 134`} />
        ))}
      </g>

      {/* Cultivo en pie, a la izquierda */}
      <g stroke="var(--color-accent-600)" strokeWidth="3" strokeLinecap="round" opacity="0.8">
        {[14, 30, 46, 62].map((x) => (
          <path key={x} d={`M${x} 132v-18m0 4-6-6m6 6 6-6`} />
        ))}
      </g>

      {/* Tractor */}
      <g>
        {/* Cuerpo y capó */}
        <path d="M150 124V98h26l10 18v8Z" fill="var(--color-brand-700)" />
        <rect x="176" y="104" width="34" height="20" rx="4" fill="var(--color-brand-600)" />
        {/* Cabina */}
        <path d="M150 98V78h22v20Z" fill="var(--color-brand-500)" opacity="0.9" />
        <rect x="155" y="83" width="12" height="11" rx="2" fill="var(--color-brand-200)" opacity="0.85" />
        {/* Tubo de escape */}
        <rect x="176" y="86" width="5" height="18" rx="2.5" fill="var(--color-brand-800)" />
        {/* Rueda trasera, la grande */}
        <circle cx="160" cy="128" r="22" fill="var(--color-brand-800)" />
        <circle cx="160" cy="128" r="9" fill="var(--color-accent-500)" opacity="0.8" />
        {/* Rueda delantera */}
        <circle cx="206" cy="132" r="13" fill="var(--color-brand-800)" />
        <circle cx="206" cy="132" r="5" fill="var(--color-accent-500)" opacity="0.8" />
      </g>

      {/* Polvo levantado */}
      <g fill="var(--color-brand-300)" opacity="0.4">
        <circle cx="124" cy="132" r="8" />
        <circle cx="108" cy="137" r="5" />
      </g>
    </svg>
  );
}

export function IlustracionProducto({
  slug,
  sector,
  escena,
  className = "",
  style,
}: {
  slug: string;
  /** Todo el sector naviero se abastece a costado de buque: lleva el barco. */
  sector?: string | null;
  /** Escena propia, cuando la del producto no retrata al sector. */
  escena?: "campo";
  className?: string;
  /** Para encuadrar la misma escena distinto en cada tarjeta. */
  style?: React.CSSProperties;
}) {
  if (escena === "campo") return <IlustracionCampo className={className} style={style} />;
  if (slug === "fuel-oil") return <IlustracionPlanta className={className} style={style} />;
  if (sector === "naviero") return <IlustracionBuque className={className} style={style} />;
  return <IlustracionAutotanque className={className} style={style} />;
}

/* --------------------------------------------------------------- sectores -- */

const SECTOR_PATHS: Record<string, string> = {
  naviero: "M3 17h18l-2 4H5l-2-4Zm2-2V7l7-4 7 4v8M12 3v12",
  // Planta de proceso: dos chimeneas y la nave, que es lo que se reconoce de
  // lejos en un icono de 24 píxeles.
  industrial: "M3 21v-9l5 3V9l5 3V8l5 3v10H3Zm4-14V4m8 3V4",
  // Tractor de perfil: rueda grande atrás, pequeña adelante.
  agricola: "M3 17h3m0 0a3 3 0 1 0 6 0 3 3 0 0 0-6 0Zm12 1a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm-6-4V7h4l2 5h3M6 14V9h3",
  electrica: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z",
  caldera: "M7 21h10M8 21V4h8v17M8 8h8M12 11c1.2 1.7 2 2.8 2 4a2 2 0 1 1-4 0c0-1.2.8-2.3 2-4Z",
  pesquero: "M4 18h16l-2 3H6l-2-3Zm3-3V7l4-3 3 5M14 9l5-3M19 6l1 3M11 4v11",
};

export type SectorKey = keyof typeof SECTOR_PATHS;

/** Icono de línea para cada sector atendido. */
export function IconoSector({
  sector,
  className = "h-6 w-6",
}: {
  sector: SectorKey;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={SECTOR_PATHS[sector]} />
    </svg>
  );
}
