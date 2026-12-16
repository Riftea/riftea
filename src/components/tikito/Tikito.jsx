// Tiketito, la mascota de Riftea: un ticket con gorra.
// Naranja en modo claro, violeta en modo oscuro (colores por variables CSS, ver globals.css).
// expr: "feliz" | "guino" | "sorpresa" | "festejo"

const INK = "var(--tk-ink)";
const MAIN = "var(--tk-main)";
const DEEP = "var(--tk-deep)";
const BODY = "var(--tk-body)";
const LIMB = "var(--tk-limb)";

function Eyes({ expr }) {
  if (expr === "festejo") {
    return (
      <g stroke={INK} strokeWidth="3.6" strokeLinecap="round" fill="none">
        <path d="M41 71 Q48 61 55 71" />
        <path d="M65 71 Q72 61 79 71" />
      </g>
    );
  }
  const big = expr === "sorpresa";
  // ojo grande con dos brillos: se ve más vivo aun en tamaño chico
  const eye = (cx) => (
    <g key={cx}>
      <ellipse cx={cx} cy="69" rx={big ? 6.2 : 5.6} ry={big ? 8.4 : 7.6} fill={INK} />
      <circle cx={cx + 2} cy="65.5" r="2.3" fill="#fff" />
      <circle cx={cx - 1.8} cy="72.5" r="1" fill="#fff" opacity="0.8" />
    </g>
  );
  const brow = (d, k) => <path key={k} d={d} stroke={INK} strokeWidth="2.6" strokeLinecap="round" fill="none" />;
  return (
    <g>
      {expr === "guino" ? (
        <path d="M41 70 Q48 62 55 70" stroke={INK} strokeWidth="3.8" strokeLinecap="round" fill="none" />
      ) : (
        eye(48)
      )}
      {eye(72)}
      {/* cejas: le dan la expresión */}
      {expr === "sorpresa"
        ? [brow("M42 55 Q48 50 54 54", "a"), brow("M66 54 Q72 50 78 55", "b")]
        : expr === "guino"
        ? [brow("M42 60 Q48 58 54 60", "a"), brow("M66 56 Q72 51 78 55", "b")]
        : [brow("M42 58 Q48 54 54 57", "a"), brow("M66 57 Q72 54 78 58", "b")]}
    </g>
  );
}

function Mouth({ expr }) {
  if (expr === "sorpresa") return <ellipse cx="60" cy="92" rx="5.5" ry="7" fill={INK} />;
  const wide = expr === "festejo";
  return (
    <g>
      {/* sonrisa abierta con lengua */}
      <path d={wide ? "M44 82 Q60 106 76 82 Q60 87 44 82 Z" : "M47 83 Q60 102 73 83 Q60 87 47 83 Z"} fill={INK} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <path d={wide ? "M51 93 Q60 102 69 93 Q60 88 51 93 Z" : "M53 92 Q60 99 67 92 Q60 88 53 92 Z"} fill="#fb7185" />
    </g>
  );
}

function Arms({ expr }) {
  const glove = (x, y) => <circle cx={x} cy={y} r="6.5" fill="#fff" stroke={INK} strokeWidth="2" />;
  const arm = (d) => <path d={d} stroke={LIMB} strokeWidth="5" strokeLinecap="round" fill="none" />;
  if (expr === "festejo") {
    return (
      <g>
        {arm("M22 82 Q10 70 8 56")}
        {glove(8, 52)}
        {arm("M98 82 Q110 70 112 56")}
        {glove(112, 52)}
      </g>
    );
  }
  return (
    <g>
      {arm("M22 88 Q12 96 10 104")}
      {glove(10, 107)}
      {/* saludando con la mano abierta */}
      {arm("M98 86 Q108 80 110 68")}
      <g fill="#fff" stroke={INK} strokeWidth="2" strokeLinejoin="round">
        <path d="M103 66 Q101 56 105 50 Q108 48 109 52 L110 58 L111 49 Q113 46 116 49 L115 58 L118 52 Q121 50 122 54 L118 66 Q114 72 108 71 Q104 70 103 66 Z" />
      </g>
    </g>
  );
}

export default function Tikito({ expr = "feliz", size = 72, className = "", title = "Tiketito" }) {
  return (
    <svg
      viewBox="0 0 120 160"
      width={size}
      height={(size * 160) / 120}
      className={className}
      role="img"
      aria-label={title}
    >
      {/* sombra */}
      <ellipse cx="60" cy="154" rx="30" ry="4" fill="#000" opacity="0.12" />

      {/* piernas y zapatillas */}
      <g stroke={LIMB} strokeWidth="5" strokeLinecap="round">
        <path d="M46 118 V140" />
        <path d="M74 118 V140" />
      </g>
      <g>
        <path d="M33 146 Q33 136 46 137 Q55 138 55 146 Z" fill={MAIN} stroke={INK} strokeWidth="2" />
        <path d="M65 146 Q65 138 74 137 Q87 136 87 146 Z" fill={MAIN} stroke={INK} strokeWidth="2" />
        <path d="M33 146 H55 M65 146 H87" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      </g>

      <Arms expr={expr} />

      {/* cuerpo: ticket con muescas */}
      <path
        d="M30 32 H90 Q100 32 100 42 V68 A9 9 0 0 0 100 86 V112 Q100 122 90 122 H30 Q20 122 20 112 V86 A9 9 0 0 0 20 68 V42 Q20 32 30 32 Z"
        fill={BODY}
        stroke={MAIN}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <g stroke={MAIN} strokeWidth="2" strokeDasharray="5 5" strokeLinecap="round" opacity="0.8">
        <path d="M32 44 V110" />
        <path d="M88 44 V110" />
      </g>

      {/* cachetes */}
      <circle cx="40" cy="82" r="4.5" fill="#fb7185" opacity="0.35" />
      <circle cx="80" cy="82" r="4.5" fill="#fb7185" opacity="0.35" />

      <Eyes expr={expr} />
      <Mouth expr={expr} />

      {/* gorra */}
      <path d="M24 38 Q24 8 60 8 Q96 8 96 38 Z" fill={MAIN} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M40 14 Q60 6 80 14" stroke="#fff" strokeWidth="2.5" opacity="0.35" fill="none" strokeLinecap="round" />
      {/* frente blanca de la gorra con el ícono de Riftea (el del favicon) */}
      <path d="M40 34 Q40 15 60 14 Q80 15 80 34 Z" fill="#fff" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" />
      <image href="/brand/riftea-icon.svg" x="50" y="15.5" width="20" height="18" preserveAspectRatio="xMidYMid meet" />
      <path d="M50 36 Q86 30 110 40 Q88 46 50 40 Z" fill={DEEP} stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <circle cx="60" cy="9" r="3.5" fill={DEEP} stroke={INK} strokeWidth="1.5" />

      {/* chispas de festejo / sorpresa */}
      {(expr === "festejo" || expr === "sorpresa") && (
        <g stroke="#fbbf24" strokeWidth="3" strokeLinecap="round">
          <path d="M14 30 L6 24" />
          <path d="M106 28 L114 21" />
          <path d="M18 18 L15 9" />
        </g>
      )}
    </svg>
  );
}
