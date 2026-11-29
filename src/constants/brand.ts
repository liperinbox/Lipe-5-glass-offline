/**
 * Official brand system tokens for lipe.
 * - App name is always lowercase: "lipe"
 * - Main colors: #31b5ff (sky blue), #ff0000 (red), #ffffff (white)
 * - Secondary colors: super light grays (#f7f8fa, #f2f4f7, #e7e9ef, #525866, #808796)
 * - Strictly no harsh dark colors or black anywhere in the system.
 */
export const BRAND_APP_NAME = 'lipe' as const;

export const BRAND_COLORS = {
  blue: '#31b5ff',
  blueHover: '#18A4F5',
  blueTint: 'rgba(49, 181, 255, 0.12)',
  red: '#ff0000',
  redHover: '#E60000',
  redTint: 'rgba(255, 0, 0, 0.08)',
  white: '#ffffff',
  grayCanvas: '#f7f8fa',
  graySurface: '#f2f4f7',
  grayBorder: '#e7e9ef',
  grayDivider: 'rgba(130, 138, 152, 0.14)',
  textPrimary: '#525866',
  textSecondary: '#808796',
  textMuted: '#a0a6b3',
} as const;

export const BRAND_PALETTE_ASSET_SRC =
  '/assets/aistudio/lipe_20261129_062742_0000_a8649638.png';
