import React from 'react';
import { AppAccountKind, UserApp } from '../types/ledger';

export type AppLogoGlyph =
  | 'ring'
  | 'wave'
  | 'frame'
  | 'arc'
  | 'smile'
  | 'shield'
  | 'vault'
  | 'prism'
  | 'ribbon'
  | 'coin'
  | 'spark'
  | 'diamond'
  | 'leaf'
  | 'crest'
  | 'stripe'
  | 'grid'
  | 'check'
  | 'triangle'
  | 'bag'
  | 'pulse'
  | 'split'
  | 'tag'
  | 'cross'
  | 'circle'
  | 'peak'
  | 'bolt'
  | 'bars'
  | 'stack';

export interface PhAppPreset {
  id: string;
  kind: AppAccountKind;
  name: string;
  shortTag: string;
  color: string;
  accentColor: string;
  textColor: string;
  glyph: AppLogoGlyph;
}

/**
 * Curated geometric SVG logo styles for Savings / Bank / Wallet accounts.
 * Users can pair any logo style with any custom account name they choose.
 */
export const PH_SAVINGS_APPS: PhAppPreset[] = [
  { id: 'logo-sav-01-midnight', kind: 'savings', name: 'Midnight Cyan', shortTag: 'Orbit Ring', color: '#081B33', accentColor: '#00F0FF', textColor: '#00F0FF', glyph: 'ring' },
  { id: 'logo-sav-02-sunset', kind: 'savings', name: 'Sunset Wave', shortTag: 'Horizon Wave', color: '#FF6B00', accentColor: '#FFE0C2', textColor: '#FFFFFF', glyph: 'wave' },
  { id: 'logo-sav-03-emerald', kind: 'savings', name: 'Emerald Slate', shortTag: 'Neon Frame', color: '#0F172A', accentColor: '#00D66C', textColor: '#00D66C', glyph: 'frame' },
  { id: 'logo-sav-04-sky', kind: 'savings', name: 'Sky Arc', shortTag: 'Open Arc', color: '#007DFE', accentColor: '#93C5FD', textColor: '#FFFFFF', glyph: 'arc' },
  { id: 'logo-sav-05-violet', kind: 'savings', name: 'Violet Smile', shortTag: 'Playful Curve', color: '#6C2BD9', accentColor: '#FDE047', textColor: '#FFFFFF', glyph: 'smile' },
  { id: 'logo-sav-06-crimson', kind: 'savings', name: 'Crimson Shield', shortTag: 'Vault Shield', color: '#DC0018', accentColor: '#FFFFFF', textColor: '#FFFFFF', glyph: 'shield' },
  { id: 'logo-sav-07-cobalt', kind: 'savings', name: 'Cobalt Vault', shortTag: 'Safe Lock', color: '#1E3A8A', accentColor: '#38BDF8', textColor: '#FFFFFF', glyph: 'vault' },
  { id: 'logo-sav-08-teal', kind: 'savings', name: 'Deep Teal', shortTag: 'Crystal Prism', color: '#0A192F', accentColor: '#2DD4BF', textColor: '#2DD4BF', glyph: 'prism' },
  { id: 'logo-sav-09-amber', kind: 'savings', name: 'Amber Gold', shortTag: 'Dual Ribbon', color: '#0033A0', accentColor: '#FDB913', textColor: '#FDB913', glyph: 'ribbon' },
  { id: 'logo-sav-10-royal', kind: 'savings', name: 'Royal Coin', shortTag: 'Gold Coin', color: '#0052FF', accentColor: '#60A5FA', textColor: '#FFFFFF', glyph: 'coin' },
  { id: 'logo-sav-11-orchid', kind: 'savings', name: 'Orchid Spark', shortTag: 'Four-Point Spark', color: '#6D28D9', accentColor: '#F472B6', textColor: '#FFFFFF', glyph: 'spark' },
  { id: 'logo-sav-12-ocean', kind: 'savings', name: 'Ocean Diamond', shortTag: 'Faceted Gem', color: '#0284C7', accentColor: '#FACC15', textColor: '#FFFFFF', glyph: 'diamond' },
  { id: 'logo-sav-13-forest', kind: 'savings', name: 'Forest Leaf', shortTag: 'Growth Leaf', color: '#15803D', accentColor: '#FACC15', textColor: '#FFFFFF', glyph: 'leaf' },
  { id: 'logo-sav-14-ruby', kind: 'savings', name: 'Ruby Crest', shortTag: 'Framed Crest', color: '#B11116', accentColor: '#F59E0B', textColor: '#FFFFFF', glyph: 'crest' },
  { id: 'logo-sav-15-tangerine', kind: 'savings', name: 'Tangerine Stripe', shortTag: 'Bold Bars', color: '#FF6A00', accentColor: '#FFFFFF', textColor: '#FFFFFF', glyph: 'stripe' },
  { id: 'logo-sav-16-jade', kind: 'savings', name: 'Jade Grid', shortTag: 'Clean Grid', color: '#00B14F', accentColor: '#FFFFFF', textColor: '#FFFFFF', glyph: 'grid' },
  { id: 'logo-sav-17-coral', kind: 'savings', name: 'Coral Bag', shortTag: 'Wallet Tote', color: '#EE4D2D', accentColor: '#FFFFFF', textColor: '#FFFFFF', glyph: 'bag' },
  { id: 'logo-sav-18-rose', kind: 'savings', name: 'Rose Prism', shortTag: 'Soft Diamond', color: '#E11D48', accentColor: '#FDA4AF', textColor: '#FFFFFF', glyph: 'diamond' },
  { id: 'logo-sav-19-gold', kind: 'savings', name: 'Sunburst Gold', shortTag: 'Classic Emblem', color: '#FFCC00', accentColor: '#111827', textColor: '#111827', glyph: 'crest' },
  { id: 'logo-sav-20-slate', kind: 'savings', name: 'Obsidian Gold', shortTag: 'Minimal Vault', color: '#0F172A', accentColor: '#D97706', textColor: '#FBBF24', glyph: 'vault' },
];

/**
 * Curated geometric SVG logo styles for Loan / Credit / Installment accounts.
 * Users can pair any logo style with any custom account name they choose.
 */
export const PH_DEBT_APPS: PhAppPreset[] = [
  { id: 'logo-debt-01-cobalt', kind: 'debt', name: 'Cobalt Check', shortTag: 'Verified Badge', color: '#2563EB', accentColor: '#10B981', textColor: '#FFFFFF', glyph: 'check' },
  { id: 'logo-debt-02-obsidian', kind: 'debt', name: 'Obsidian Lime', shortTag: 'Apex Triangle', color: '#111827', accentColor: '#CCFF00', textColor: '#CCFF00', glyph: 'triangle' },
  { id: 'logo-debt-03-coral', kind: 'debt', name: 'Coral Tote', shortTag: 'Checkout Bag', color: '#EE4D2D', accentColor: '#FDE047', textColor: '#FFFFFF', glyph: 'bag' },
  { id: 'logo-debt-04-emerald', kind: 'debt', name: 'Emerald Pulse', shortTag: 'Credit Frame', color: '#0F172A', accentColor: '#00D66C', textColor: '#00D66C', glyph: 'pulse' },
  { id: 'logo-debt-05-azure', kind: 'debt', name: 'Azure Ring', shortTag: 'Credit Orbit', color: '#007DFE', accentColor: '#FFFFFF', textColor: '#FFFFFF', glyph: 'arc' },
  { id: 'logo-debt-06-ocean', kind: 'debt', name: 'Ocean Split', shortTag: 'Split Layers', color: '#0284C7', accentColor: '#7DD3FC', textColor: '#FFFFFF', glyph: 'split' },
  { id: 'logo-debt-07-tangerine', kind: 'debt', name: 'Tangerine Tag', shortTag: 'Loan Tag', color: '#F97316', accentColor: '#FFFFFF', textColor: '#FFFFFF', glyph: 'tag' },
  { id: 'logo-debt-08-teal', kind: 'debt', name: 'Teal Plus', shortTag: 'Balance Mark', color: '#0D9488', accentColor: '#99F6E4', textColor: '#FFFFFF', glyph: 'cross' },
  { id: 'logo-debt-09-rose', kind: 'debt', name: 'Rose Core', shortTag: 'Ring Core', color: '#E11D48', accentColor: '#FFFFFF', textColor: '#FFFFFF', glyph: 'circle' },
  { id: 'logo-debt-10-ember', kind: 'debt', name: 'Ember Crest', shortTag: 'Curved Fin', color: '#FF5A36', accentColor: '#1E293B', textColor: '#FFFFFF', glyph: 'wave' },
  { id: 'logo-debt-11-violet', kind: 'debt', name: 'Violet Peak', shortTag: 'Summit Mark', color: '#6D28D9', accentColor: '#22D3EE', textColor: '#FFFFFF', glyph: 'peak' },
  { id: 'logo-debt-12-indigo', kind: 'debt', name: 'Indigo Spark', shortTag: 'Electric Gem', color: '#0F146D', accentColor: '#FF007A', textColor: '#FFFFFF', glyph: 'spark' },
  { id: 'logo-debt-13-forest', kind: 'debt', name: 'Forest Stack', shortTag: 'Installment Stack', color: '#064E3B', accentColor: '#00D66C', textColor: '#FFFFFF', glyph: 'stack' },
  { id: 'logo-debt-14-charcoal', kind: 'debt', name: 'Charcoal Bolt', shortTag: 'Fast Credit', color: '#111827', accentColor: '#FE2C55', textColor: '#FFFFFF', glyph: 'bolt' },
  { id: 'logo-debt-15-crimson', kind: 'debt', name: 'Crimson Bars', shortTag: 'Statement Bars', color: '#DC0018', accentColor: '#FFFFFF', textColor: '#FFFFFF', glyph: 'bars' },
  { id: 'logo-debt-16-purple', kind: 'debt', name: 'Purple Shield', shortTag: 'Card Shield', color: '#581C87', accentColor: '#C084FC', textColor: '#FFFFFF', glyph: 'shield' },
  { id: 'logo-debt-17-navy', kind: 'debt', name: 'Navy Ribbon', shortTag: 'Gold Accent', color: '#003087', accentColor: '#F59E0B', textColor: '#FFFFFF', glyph: 'ribbon' },
  { id: 'logo-debt-18-jade', kind: 'debt', name: 'Jade Check', shortTag: 'Clear Mark', color: '#059669', accentColor: '#A7F3D0', textColor: '#FFFFFF', glyph: 'check' },
];

const PRESET_MAP = new Map<string, PhAppPreset>(
  [...PH_SAVINGS_APPS, ...PH_DEBT_APPS].map((item) => [item.id, item])
);

export function getPhAppPreset(presetId?: string): PhAppPreset | undefined {
  if (!presetId) return undefined;
  const exact = PRESET_MAP.get(presetId);
  if (exact) return exact;
  // Graceful fallback for older saved preset IDs without embedding brand strings
  if (presetId.startsWith('ph-sav-') || presetId.startsWith('logo-sav-')) {
    const hash = Array.from(presetId).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 0);
    return PH_SAVINGS_APPS[hash % PH_SAVINGS_APPS.length];
  }
  if (presetId.startsWith('ph-debt-') || presetId.startsWith('logo-debt-')) {
    const hash = Array.from(presetId).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) >>> 0, 0);
    return PH_DEBT_APPS[hash % PH_DEBT_APPS.length];
  }
  return undefined;
}

export function getPhAppsByKind(kind: AppAccountKind): PhAppPreset[] {
  return kind === 'savings' ? PH_SAVINGS_APPS : PH_DEBT_APPS;
}

export function isLightHexColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.65;
}

interface PhOfficialLogoProps {
  preset: PhAppPreset;
  className?: string;
}

/**
 * Renders a pure geometric SVG emblem for each selectable logo style.
 */
export const PhOfficialLogo: React.FC<PhOfficialLogoProps> = ({
  preset,
  className = 'w-12 h-12',
}) => {
  const { color, accentColor, textColor, glyph } = preset;

  return (
    <svg viewBox="0 0 56 56" className={className} aria-hidden="true">
      <rect width="56" height="56" rx="15" fill={color} />

      {glyph === 'ring' && (
        <g>
          <circle
            cx="28"
            cy="28"
            r="17"
            fill="none"
            stroke={accentColor}
            strokeWidth="3"
            strokeDasharray="78 24"
          />
          <circle cx="28" cy="28" r="7" fill={accentColor} />
        </g>
      )}

      {glyph === 'wave' && (
        <g>
          <path
            d="M10 35 Q19 25 28 32 T46 30 L46 44 Q28 49 10 43 Z"
            fill="#FFFFFF"
            fillOpacity="0.28"
          />
          <path
            d="M12 26 Q20 18 28 24 T44 21"
            fill="none"
            stroke={textColor}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <circle cx="39" cy="15" r="4" fill={accentColor} />
        </g>
      )}

      {glyph === 'frame' && (
        <g>
          <rect
            x="9"
            y="9"
            width="38"
            height="38"
            rx="11"
            fill="none"
            stroke={accentColor}
            strokeWidth="2.4"
            strokeOpacity="0.65"
          />
          <path
            d="M18 33 L24 22 L30 30 L38 19"
            fill="none"
            stroke={accentColor}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <rect x="18" y="38" width="20" height="3.2" rx="1.6" fill={accentColor} />
        </g>
      )}

      {glyph === 'arc' && (
        <g>
          <circle cx="28" cy="28" r="18" fill="none" stroke={accentColor} strokeWidth="2.4" strokeOpacity="0.45" />
          <path
            d="M39 19 A13.5 13.5 0 1 0 41 29 H29"
            fill="none"
            stroke={textColor}
            strokeWidth="4.2"
            strokeLinecap="round"
          />
        </g>
      )}

      {glyph === 'smile' && (
        <g>
          <circle cx="21" cy="22" r="3.2" fill={textColor} />
          <circle cx="35" cy="22" r="3.2" fill={accentColor} />
          <path
            d="M18 32 Q28 43 38 32"
            fill="none"
            stroke={accentColor}
            strokeWidth="3.8"
            strokeLinecap="round"
          />
        </g>
      )}

      {glyph === 'shield' && (
        <g>
          <path
            d="M28 11 L42 16 V28 C42 36.5 36 42.5 28 45 C20 42.5 14 36.5 14 28 V16 Z"
            fill={accentColor}
            fillOpacity="0.22"
            stroke={textColor}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <circle cx="28" cy="27" r="4.5" fill={textColor} />
        </g>
      )}

      {glyph === 'vault' && (
        <g>
          <rect
            x="13"
            y="14"
            width="30"
            height="28"
            rx="7"
            fill="none"
            stroke={accentColor}
            strokeWidth="2.8"
          />
          <circle cx="28" cy="28" r="6" fill="none" stroke={textColor} strokeWidth="2.8" />
          <circle cx="28" cy="28" r="2.2" fill={accentColor} />
        </g>
      )}

      {glyph === 'prism' && (
        <g>
          <polygon
            points="28,11 43,28 28,45 13,28"
            fill={accentColor}
            fillOpacity="0.22"
            stroke={accentColor}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <polygon points="28,19 35,28 28,37 21,28" fill={textColor} />
        </g>
      )}

      {glyph === 'ribbon' && (
        <g>
          <rect x="11" y="16" width="34" height="6" rx="3" fill={textColor} />
          <rect x="11" y="26" width="24" height="6" rx="3" fill={accentColor} />
          <rect x="11" y="36" width="34" height="5" rx="2.5" fill={accentColor} fillOpacity="0.55" />
        </g>
      )}

      {glyph === 'coin' && (
        <g>
          <circle cx="28" cy="28" r="16" fill={accentColor} fillOpacity="0.25" stroke={textColor} strokeWidth="2.8" />
          <circle cx="28" cy="28" r="8" fill="none" stroke={accentColor} strokeWidth="2.5" />
          <circle cx="28" cy="28" r="3" fill={textColor} />
        </g>
      )}

      {glyph === 'spark' && (
        <g>
          <path
            d="M28 11 L32.5 23.5 L45 28 L32.5 32.5 L28 45 L23.5 32.5 L11 28 L23.5 23.5 Z"
            fill={accentColor}
          />
          <circle cx="28" cy="28" r="3.5" fill={color} />
        </g>
      )}

      {glyph === 'diamond' && (
        <g>
          <polygon points="18,16 38,16 44,25 28,43 12,25" fill={accentColor} fillOpacity="0.28" stroke={textColor} strokeWidth="2.6" strokeLinejoin="round" />
          <line x1="12" y1="25" x2="44" y2="25" stroke={accentColor} strokeWidth="2.2" />
        </g>
      )}

      {glyph === 'leaf' && (
        <g>
          <path
            d="M16 39 C16 22 27 14 41 14 C41 28 33 39 16 39 Z"
            fill={accentColor}
            fillOpacity="0.3"
            stroke={textColor}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <path d="M16 39 L34 21" stroke={accentColor} strokeWidth="2.6" strokeLinecap="round" />
        </g>
      )}

      {glyph === 'crest' && (
        <g>
          <rect x="11" y="11" width="34" height="34" rx="10" fill="none" stroke={accentColor} strokeWidth="2.6" />
          <path d="M19 34 V22 L28 29 L37 22 V34" fill="none" stroke={textColor} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}

      {glyph === 'stripe' && (
        <g>
          <path d="M14 38 L24 18" stroke={textColor} strokeWidth="5" strokeLinecap="round" />
          <path d="M24 38 L34 18" stroke={accentColor} strokeWidth="5" strokeLinecap="round" strokeOpacity="0.7" />
          <path d="M34 38 L42 22" stroke={textColor} strokeWidth="5" strokeLinecap="round" />
        </g>
      )}

      {glyph === 'grid' && (
        <g>
          <rect x="14" y="14" width="12" height="12" rx="3.5" fill={textColor} />
          <rect x="30" y="14" width="12" height="12" rx="3.5" fill={accentColor} fillOpacity="0.55" />
          <rect x="14" y="30" width="12" height="12" rx="3.5" fill={accentColor} fillOpacity="0.55" />
          <rect x="30" y="30" width="12" height="12" rx="3.5" fill={textColor} />
        </g>
      )}

      {glyph === 'check' && (
        <g>
          <circle cx="28" cy="28" r="16" fill={accentColor} fillOpacity="0.24" stroke={accentColor} strokeWidth="2.6" />
          <path
            d="M20 28.5 L25.5 34 L37 22"
            fill="none"
            stroke={textColor}
            strokeWidth="3.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {glyph === 'triangle' && (
        <g>
          <path d="M28 12 L43 42 H35 L32 35.5 H24 L21 42 H13 Z" fill={accentColor} />
          <path d="M28 22 L25 30 H31 Z" fill={color} />
        </g>
      )}

      {glyph === 'bag' && (
        <g>
          <path d="M21 19 A7 7 0 0 1 35 19" fill="none" stroke={textColor} strokeWidth="3.2" strokeLinecap="round" />
          <rect x="15" y="20" width="26" height="23" rx="5" fill={textColor} />
          <rect x="22" y="29" width="12" height="4" rx="2" fill={color} />
        </g>
      )}

      {glyph === 'pulse' && (
        <g>
          <rect x="9" y="9" width="38" height="38" rx="11" fill="none" stroke={accentColor} strokeWidth="2.2" strokeOpacity="0.5" />
          <path
            d="M13 30 H20 L24 19 L30 37 L34 26 H43"
            fill="none"
            stroke={accentColor}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}

      {glyph === 'split' && (
        <g>
          <rect x="13" y="14" width="30" height="11" rx="4" fill={textColor} />
          <rect x="13" y="30" width="20" height="11" rx="4" fill={accentColor} />
          <circle cx="38.5" cy="35.5" r="4.5" fill={textColor} fillOpacity="0.8" />
        </g>
      )}

      {glyph === 'tag' && (
        <g>
          <path
            d="M15 26 V15 H26 L42 31 L31 42 Z"
            fill={accentColor}
            fillOpacity="0.25"
            stroke={textColor}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <circle cx="22" cy="22" r="2.8" fill={textColor} />
        </g>
      )}

      {glyph === 'cross' && (
        <g>
          <circle cx="28" cy="28" r="17" fill={accentColor} fillOpacity="0.22" />
          <path d="M28 17 V39 M17 28 H39" stroke={textColor} strokeWidth="4.4" strokeLinecap="round" />
        </g>
      )}

      {glyph === 'circle' && (
        <g>
          <circle cx="28" cy="28" r="17" fill={textColor} />
          <circle cx="28" cy="28" r="8" fill={color} />
          <circle cx="28" cy="28" r="3.5" fill={textColor} />
        </g>
      )}

      {glyph === 'peak' && (
        <g>
          <path d="M12 40 L28 14 L44 40 Z" fill={accentColor} fillOpacity="0.3" stroke={textColor} strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M21 40 L28 27 L35 40 Z" fill={accentColor} />
        </g>
      )}

      {glyph === 'bolt' && (
        <g>
          <polygon
            points="31,11 16,30 27,30 24,45 40,26 29,26"
            fill={accentColor}
            stroke={textColor}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </g>
      )}

      {glyph === 'bars' && (
        <g>
          <rect x="14" y="30" width="6.5" height="13" rx="3" fill={accentColor} fillOpacity="0.65" />
          <rect x="24.75" y="21" width="6.5" height="22" rx="3" fill={textColor} />
          <rect x="35.5" y="13" width="6.5" height="30" rx="3" fill={accentColor} />
        </g>
      )}

      {glyph === 'stack' && (
        <g>
          <polygon points="28,13 43,21 28,29 13,21" fill={accentColor} />
          <path d="M13 29 L28 37 L43 29" fill="none" stroke={textColor} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M13 36 L28 44 L43 36" fill="none" stroke={accentColor} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.7" />
        </g>
      )}
    </svg>
  );
};

interface UserAppLogoProps {
  app: Pick<UserApp, 'name' | 'color' | 'presetId'>;
  sizeClass?: string;
  textClass?: string;
  shape?: 'squircle' | 'circle';
}

/**
 * Renders either the user's chosen geometric icon preset (when presetId is set)
 * or the user's chosen color-only logo with initials (when custom).
 */
export const UserAppLogo: React.FC<UserAppLogoProps> = ({
  app,
  sizeClass = 'w-12 h-12',
  textClass = 'text-xs font-bold',
  shape = 'squircle',
}) => {
  const radiusClass = shape === 'circle' ? 'rounded-full' : 'rounded-2xl';
  const preset = getPhAppPreset(app.presetId);
  if (preset) {
    return (
      <span className={`relative ${sizeClass} ${radiusClass} overflow-hidden shadow-xs flex items-center justify-center shrink-0`}>
        <PhOfficialLogo preset={preset} className="w-full h-full" />
      </span>
    );
  }

  const isLight = isLightHexColor(app.color);
  const initials =
    app.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || app.name.slice(0, 2).toUpperCase();

  return (
    <span
      className={`relative ${sizeClass} ${radiusClass} overflow-hidden shadow-xs flex items-center justify-center shrink-0`}
    >
      <svg viewBox="0 0 56 56" className="absolute inset-0 w-full h-full">
        {shape === 'circle' ? (
          <circle cx="28" cy="28" r="28" fill={app.color} />
        ) : (
          <rect width="56" height="56" rx="16" fill={app.color} />
        )}
      </svg>
      <span
        className={`relative font-display tracking-tight leading-none ${textClass} ${
          isLight ? 'text-gray-600' : 'text-white'
        }`}
      >
        {initials}
      </span>
    </span>
  );
};
