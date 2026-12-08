import type { AppTheme } from '../utils/storage';

interface CalmBackdropProps {
  theme: AppTheme;
}

/**
 * Professional, calm, abstract architectural background for Bright and Dark modes.
 * Zero cursor tracking — relies purely on layered matte atmospheric washes,
 * refined abstract geometric light planes and compass arcs, and fine anti-banding grain.
 */
export function CalmBackdrop({ theme }: CalmBackdropProps) {
  const isDark = theme === 'dark';
  const planeInk = isDark ? 'rgba(148, 163, 184, 0.07)' : 'rgba(148, 163, 184, 0.13)';
  const contourInk = isDark ? 'rgba(148, 184, 224, 0.14)' : 'rgba(51, 88, 138, 0.12)';

  return (
    <div
      aria-hidden="true"
      data-testid="calm-backdrop"
      data-backdrop-theme={theme}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none no-print"
    >
      {/* Matte directional studio canvas base */}
      <div className="calm-bg-base absolute inset-0 transition-opacity duration-300" />

      {/* Quiet low-chroma atmospheric light fields (pure smooth radial gradients, zero blur-3xl bottleneck) */}
      <div className="calm-wash-primary absolute -top-[18%] -left-[10%] h-[72vh] w-[66vw] rounded-full" />
      <div className="calm-wash-secondary absolute -top-[12%] -right-[12%] h-[66vh] w-[60vw] rounded-full" />
      <div className="calm-wash-horizon absolute -bottom-[24%] left-[16%] h-[56vh] w-[68vw] rounded-full" />

      {/* Professional abstract architectural geometry — sweeping arcs, translucent glass planes & fine contours */}
      <svg
        key={`backdrop-art-${theme}`}
        className="calm-abstract-art absolute inset-0 h-full w-full"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Soft architectural glass plane gradients */}
          <linearGradient id="abstract-plane-ne" x1="100%" y1="0%" x2="35%" y2="75%">
            <stop offset="0%" stopColor={planeInk} stopOpacity="0.9" />
            <stop offset="55%" stopColor={planeInk} stopOpacity="0.28" />
            <stop offset="100%" stopColor={planeInk} stopOpacity="0" />
          </linearGradient>

          <linearGradient id="abstract-plane-sw" x1="0%" y1="100%" x2="62%" y2="30%">
            <stop offset="0%" stopColor={planeInk} stopOpacity="0.82" />
            <stop offset="52%" stopColor={planeInk} stopOpacity="0.22" />
            <stop offset="100%" stopColor={planeInk} stopOpacity="0" />
          </linearGradient>

          <linearGradient id="abstract-ribbon-fill" x1="15%" y1="0%" x2="88%" y2="100%">
            <stop offset="0%" stopColor={planeInk} stopOpacity="0" />
            <stop offset="48%" stopColor={planeInk} stopOpacity="0.48" />
            <stop offset="100%" stopColor={planeInk} stopOpacity="0" />
          </linearGradient>

          {/* Hairline abstract stroke fade gradients */}
          <linearGradient id="abstract-arc-fade-a" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={contourInk} stopOpacity="0" />
            <stop offset="30%" stopColor={contourInk} stopOpacity="0.92" />
            <stop offset="76%" stopColor={contourInk} stopOpacity="0.52" />
            <stop offset="100%" stopColor={contourInk} stopOpacity="0" />
          </linearGradient>

          <linearGradient id="abstract-arc-fade-b" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={contourInk} stopOpacity="0" />
            <stop offset="28%" stopColor={contourInk} stopOpacity="0.72" />
            <stop offset="72%" stopColor={contourInk} stopOpacity="0.85" />
            <stop offset="100%" stopColor={contourInk} stopOpacity="0" />
          </linearGradient>

          <linearGradient id="abstract-diagonal-fade" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={contourInk} stopOpacity="0" />
            <stop offset="42%" stopColor={contourInk} stopOpacity="0.65" />
            <stop offset="100%" stopColor={contourInk} stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Upper-right translucent architectural fold plane */}
        <path
          d="M 880 -60 L 1520 -60 L 1520 560 C 1275 430, 1085 245, 880 -60 Z"
          fill="url(#abstract-plane-ne)"
        />

        {/* Lower-left calm sculptural plane */}
        <path
          d="M -80 410 C 195 510, 420 675, 650 960 L -80 960 Z"
          fill="url(#abstract-plane-sw)"
        />

        {/* Quiet abstract sweeping veil bridging top-left to lower-right */}
        <path
          d="M -120 190 C 310 95, 760 455, 1560 280 L 1560 420 C 770 570, 320 225, -120 315 Z"
          fill="url(#abstract-ribbon-fill)"
        />

        {/* Large serene compass arcs anchored off-canvas (top-right family) */}
        <circle
          cx="1340"
          cy="110"
          r="460"
          stroke="url(#abstract-arc-fade-b)"
          strokeWidth="1.05"
        />
        <circle
          cx="1340"
          cy="110"
          r="640"
          stroke="url(#abstract-arc-fade-a)"
          strokeWidth="0.85"
          opacity="0.72"
        />

        {/* Counter-balancing wide arc anchored off-canvas (bottom-left family) */}
        <circle
          cx="110"
          cy="860"
          r="520"
          stroke="url(#abstract-arc-fade-a)"
          strokeWidth="1"
          opacity="0.82"
        />
        <circle
          cx="110"
          cy="860"
          r="700"
          stroke="url(#abstract-arc-fade-b)"
          strokeWidth="0.8"
          opacity="0.52"
        />

        {/* Crisp architectural diagonal sightlines */}
        <line
          x1="240"
          y1="940"
          x2="1180"
          y2="-40"
          stroke="url(#abstract-diagonal-fade)"
          strokeWidth="0.85"
          opacity="0.58"
        />
        <line
          x1="560"
          y1="940"
          x2="1460"
          y2="40"
          stroke="url(#abstract-diagonal-fade)"
          strokeWidth="0.75"
          opacity="0.4"
        />

        {/* Whisper-soft sweeping abstract spline */}
        <path
          d="M -80 650 C 360 560, 810 735, 1520 580"
          stroke="url(#abstract-arc-fade-a)"
          strokeWidth="0.95"
          opacity="0.7"
        />
      </svg>
    </div>
  );
}
