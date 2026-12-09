import React from 'react';

/**
 * Edge-to-edge Liquid Glass Studio White backdrop for lipe.
 * Clean high-key infinity studio white (#ffffff) with soft overhead softbox luminance,
 * subtle alabaster depth curves, and crystalline white glass refraction contours —
 * strictly zero color washes, harsh darks, or black.
 */
interface LiquidGlassBackdropProps {
  variant?: 'studio-white' | 'dot-grid';
}

export const LiquidGlassBackdrop: React.FC<LiquidGlassBackdropProps> = ({
  variant = 'studio-white',
}) => {
  if (variant === 'dot-grid') {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden home-dot-grid"
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden lg-canvas"
    >
      {/* High-Key Studio White Softbox Illumination Pools */}
      <div
        className="absolute -top-36 left-1/2 -translate-x-1/2 w-[920px] h-[520px] rounded-full opacity-100 blur-[96px]"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(255,255,255,1) 0%, rgba(255,255,255,0.85) 52%, transparent 78%)',
        }}
      />
      <div
        className="absolute top-[16%] -left-28 w-[540px] h-[540px] rounded-full opacity-90 blur-[100px]"
        style={{
          background:
            'radial-gradient(circle, rgba(242,244,248,0.82) 0%, rgba(247,248,250,0.42) 55%, transparent 78%)',
        }}
      />
      <div
        className="absolute bottom-[-120px] -right-24 w-[620px] h-[560px] rounded-full opacity-90 blur-[104px]"
        style={{
          background:
            'radial-gradient(circle, rgba(240,243,247,0.85) 0%, rgba(248,249,251,0.45) 56%, transparent 78%)',
        }}
      />

      {/* Delicate Crystalline Studio-White Glass Specular Arcs & Sculptural Frosted Rings */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-[0.72]"
      >
        <defs>
          <linearGradient id="lg-studio-arc-stroke" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e2e6ee" stopOpacity="0.45" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0.98" />
            <stop offset="100%" stopColor="#e6eaf1" stopOpacity="0.42" />
          </linearGradient>
          <linearGradient id="lg-studio-orb-fill" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#f1f3f7" stopOpacity="0.34" />
          </linearGradient>
        </defs>

        <path
          d="M-80 180 C 260 60, 520 340, 920 190 C 1180 95, 1340 140, 1540 80"
          fill="none"
          stroke="url(#lg-studio-arc-stroke)"
          strokeWidth="1.4"
        />
        <path
          d="M-120 440 C 220 330, 560 570, 960 415 C 1220 315, 1360 375, 1560 325"
          fill="none"
          stroke="url(#lg-studio-arc-stroke)"
          strokeWidth="1.2"
        />
        <path
          d="M-60 725 C 300 615, 620 825, 1020 680 C 1260 595, 1380 655, 1540 615"
          fill="none"
          stroke="url(#lg-studio-arc-stroke)"
          strokeWidth="1.2"
        />
        <circle
          cx="1190"
          cy="215"
          r="210"
          fill="url(#lg-studio-orb-fill)"
          stroke="rgba(255,255,255,0.95)"
          strokeWidth="1.2"
        />
        <circle
          cx="215"
          cy="650"
          r="255"
          fill="url(#lg-studio-orb-fill)"
          stroke="rgba(255,255,255,0.92)"
          strokeWidth="1.2"
        />
      </svg>
    </div>
  );
};
