import React from 'react';

const BG_PALETTES = [
  { bg: '#E8ECFE', shirt: '#5267F2', accent: '#8574F7' },
  { bg: '#EAF8F1', shirt: '#289E68', accent: '#49C98E' },
  { bg: '#FCEFEB', shirt: '#D95344', accent: '#F5A479' },
  { bg: '#EFEAFE', shirt: '#6C5CE7', accent: '#A29BFE' },
  { bg: '#E6F4FE', shirt: '#0284C7', accent: '#38BDF8' },
  { bg: '#FEF3E6', shirt: '#D97706', accent: '#FBBF24' },
];

const SKIN_TONES = ['#F7D2B8', '#E9B996', '#D59C76', '#F4C7AE', '#C4845E'];
const HAIR_COLORS = ['#1F2937', '#3B2820', '#4A2C2A', '#111827', '#5C3A21'];

/**
 * Renders a deterministic custom SVG student portrait avatar matched to the
 * database record's gender & hash seed (zero external image dependencies).
 */
export default function StudentAvatar({
  gender = 'U',
  seed = 0,
  isPositive = true,
  size = 'lg',
  showStatusDot = true,
  className = ''
}) {
  const palette = BG_PALETTES[seed % BG_PALETTES.length];
  const skin = SKIN_TONES[(seed >> 2) % SKIN_TONES.length];
  const hair = HAIR_COLORS[(seed >> 4) % HAIR_COLORS.length];
  const hasGlasses = seed % 3 === 0;
  const hairStyle = seed % 3;
  const isFemale = gender === 'F';

  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 border-2'
      : size === 'md'
      ? 'w-12 h-12 border-2'
      : 'w-20 h-20 border-4';

  const dotClass =
    size === 'sm' ? 'w-2.5 h-2.5 border' : 'w-4 h-4 border-2';

  return (
    <div className={`relative inline-flex flex-shrink-0 ${className}`}>
      <div
        className={`${sizeClass} rounded-full border-white shadow-md overflow-hidden flex items-center justify-center`}
        style={{ backgroundColor: palette.bg }}
      >
        <svg viewBox="0 0 80 80" className="w-full h-full" aria-hidden="true">
          <circle cx="40" cy="40" r="40" fill={palette.bg} />

          {/* Back hair layer for female portraits */}
          {isFemale && hairStyle === 0 && (
            <path d="M20 34 C19 17 61 17 60 34 L62 57 C55 60 25 60 18 57 Z" fill={hair} />
          )}
          {isFemale && hairStyle === 1 && (
            <>
              <circle cx="40" cy="14" r="9" fill={hair} />
              <path d="M22 36 C21 19 59 19 58 36 L58 46 L22 46 Z" fill={hair} />
            </>
          )}
          {isFemale && hairStyle === 2 && (
            <path d="M21 36 C18 18 62 18 59 36 C60 44 58 50 53 53 L27 53 C22 50 20 44 21 36 Z" fill={hair} />
          )}

          {/* Shoulders & Academic Collar */}
          <path d="M13 80 C15 61 27 56 40 56 C53 56 65 61 67 80 Z" fill={palette.shirt} />
          <path d="M33 56 L40 66 L47 56 Z" fill="#FFFFFF" fillOpacity="0.92" />
          <rect x="35" y="48" width="10" height="11" rx="4" fill={skin} />

          {/* Face */}
          <ellipse cx="40" cy="36" rx="14.5" ry="16" fill={skin} />

          {/* Front Hair */}
          {isFemale ? (
            <path d="M24 33 C25 20 55 20 56 33 C51 25 32 25 24 33 Z" fill={hair} />
          ) : hairStyle === 0 ? (
            <path d="M24 34 C24 18 56 18 56 34 C53 27 46 25 39 26 C32 27 27 28 24 34 Z" fill={hair} />
          ) : hairStyle === 1 ? (
            <path d="M25 33 C24 17 57 16 55 33 C50 24 35 21 25 33 Z" fill={hair} />
          ) : (
            <path d="M24 35 C22 20 33 17 41 18 C50 18 58 22 56 35 C52 28 45 26 39 27 C33 27 28 29 24 35 Z" fill={hair} />
          )}

          {/* Eyes */}
          <circle cx="34.5" cy="36.5" r="1.7" fill="#1E293B" />
          <circle cx="45.5" cy="36.5" r="1.7" fill="#1E293B" />

          {/* Optional Glasses */}
          {hasGlasses && (
            <g stroke="#334155" strokeWidth="1.4" fill="none">
              <rect x="29.5" y="33" width="9" height="6.5" rx="2.5" />
              <rect x="41.5" y="33" width="9" height="6.5" rx="2.5" />
              <line x1="38.5" y1="36" x2="41.5" y2="36" />
            </g>
          )}

          {/* Gentle Smile */}
          <path
            d="M35.5 43.5 Q40 46.8 44.5 43.5"
            stroke="#9A5B47"
            strokeWidth="1.7"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      </div>

      {showStatusDot && (
        <span
          className={`absolute bottom-0.5 right-0.5 ${dotClass} rounded-full border-white shadow-sm ${
            isPositive ? 'bg-[#41C787]' : 'bg-[#EE786A]'
          }`}
          title={isPositive ? 'Positive / On-Track Target Class' : 'At-Risk Target Class'}
        />
      )}
    </div>
  );
}
