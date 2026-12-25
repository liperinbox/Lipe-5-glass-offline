import React, { useId } from 'react';
import { motion } from 'motion/react';
import { CalendarClock, ChevronLeft, ChevronRight } from 'lucide-react';
import { CardPresetId, UserCard } from '../types/ledger';
import { formatPeso } from '../utils/currency';
import { formatShortDueDate } from '../utils/paymentPriority';

export interface Card3DSurfaceTheme {
  gradient: string;
  textColor: string;
  mutedColor: string;
  waveStroke: string;
  chipTone: 'silver' | 'gold' | 'champagne';
  borderColor: string;
  sheenOpacity: number;
  isLight?: boolean;
}

export function getCard3DSurface(presetId: CardPresetId | string): Card3DSurfaceTheme {
  switch (presetId) {
    case 'credit-obsidian':
      // Rich brushed deep slate-navy metallic (inspired by premium RCBC Travel card finish)
      return {
        gradient: 'linear-gradient(135deg, #273248 0%, #1c2538 48%, #151d2e 100%)',
        textColor: '#ffffff',
        mutedColor: 'rgba(226, 232, 240, 0.78)',
        waveStroke: 'rgba(255, 255, 255, 0.14)',
        chipTone: 'silver',
        borderColor: 'rgba(255, 255, 255, 0.22)',
        sheenOpacity: 0.28,
      };
    case 'credit-sky':
    case 'debit-sky':
      return {
        gradient: 'linear-gradient(135deg, #5cc6ff 0%, #31b5ff 52%, #1d9bf0 100%)',
        textColor: '#ffffff',
        mutedColor: 'rgba(255, 255, 255, 0.84)',
        waveStroke: 'rgba(255, 255, 255, 0.20)',
        chipTone: 'silver',
        borderColor: 'rgba(255, 255, 255, 0.42)',
        sheenOpacity: 0.34,
      };
    case 'credit-rose':
      return {
        gradient: 'linear-gradient(145deg, #FBEAEF 0%, #F1C9D4 55%, #DF9FB2 100%)',
        textColor: '#3F2E34',
        mutedColor: '#5E4B52',
        waveStroke: 'rgba(255, 255, 255, 0.56)',
        chipTone: 'champagne',
        borderColor: 'rgba(255, 255, 255, 0.62)',
        sheenOpacity: 0.34,
        isLight: true,
      };
    case 'credit-amber':
    case 'debit-coral':
      return {
        gradient: 'linear-gradient(135deg, #ff7e47 0%, #f05a28 54%, #d9461a 100%)',
        textColor: '#ffffff',
        mutedColor: 'rgba(255, 241, 235, 0.84)',
        waveStroke: 'rgba(255, 255, 255, 0.18)',
        chipTone: 'gold',
        borderColor: 'rgba(255, 255, 255, 0.32)',
        sheenOpacity: 0.3,
      };
    case 'credit-yellow':
    case 'debit-yellow':
      return {
        gradient: 'linear-gradient(135deg, #ebd68d 0%, #cfb45b 52%, #b89a3e 100%)',
        textColor: '#ffffff',
        mutedColor: 'rgba(255, 252, 240, 0.86)',
        waveStroke: 'rgba(255, 255, 255, 0.22)',
        chipTone: 'gold',
        borderColor: 'rgba(255, 255, 255, 0.44)',
        sheenOpacity: 0.34,
      };
    case 'debit-midnight':
      return {
        gradient: 'linear-gradient(135deg, #4b74b8 0%, #345c9e 52%, #24457d 100%)',
        textColor: '#ffffff',
        mutedColor: 'rgba(224, 238, 255, 0.82)',
        waveStroke: 'rgba(255, 255, 255, 0.17)',
        chipTone: 'silver',
        borderColor: 'rgba(255, 255, 255, 0.28)',
        sheenOpacity: 0.3,
      };
    case 'debit-emerald':
      return {
        gradient: 'linear-gradient(135deg, #2d6a62 0%, #1e524b 52%, #143d38 100%)',
        textColor: '#ffffff',
        mutedColor: 'rgba(218, 247, 240, 0.82)',
        waveStroke: 'rgba(255, 255, 255, 0.16)',
        chipTone: 'silver',
        borderColor: 'rgba(255, 255, 255, 0.25)',
        sheenOpacity: 0.28,
      };
    case 'credit-blood':
    case 'debit-blood':
      return {
        gradient: 'linear-gradient(135deg, #dc1c2e 0%, #8f0b17 50%, #3d0308 100%)',
        textColor: '#ffffff',
        mutedColor: 'rgba(255, 228, 230, 0.84)',
        waveStroke: 'rgba(255, 255, 255, 0.16)',
        chipTone: 'gold',
        borderColor: 'rgba(255, 210, 215, 0.30)',
        sheenOpacity: 0.30,
      };
    default:
      return {
        gradient: 'linear-gradient(135deg, #f5f7fa 0%, #e7ebf2 55%, #dbe1eb 100%)',
        textColor: '#4c5260',
        mutedColor: 'rgba(76, 82, 96, 0.72)',
        waveStroke: 'rgba(255, 255, 255, 0.55)',
        chipTone: 'silver',
        borderColor: 'rgba(255, 255, 255, 0.85)',
        sheenOpacity: 0.42,
        isLight: true,
      };
  }
}

interface RealisticCard3DProps {
  presetId: CardPresetId | string;
  name: string;
  kind: 'credit' | 'debit';
  /** Optional small secondary tag top-right (defaults to CREDIT or DEBIT) */
  tierLabel?: string;
  /** Compact mode for picker/modal previews */
  compact?: boolean;
  /** Optional click handler */
  onClick?: () => void;
  className?: string;
}

export const RealisticCard3D: React.FC<RealisticCard3DProps> = ({
  presetId,
  name,
  kind,
  tierLabel,
  compact = false,
  onClick,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const surface = getCard3DSurface(presetId);
  const badgeText = (tierLabel || (kind === 'credit' ? 'CREDIT' : 'DEBIT')).toUpperCase();

  const chipBg =
    surface.chipTone === 'gold'
      ? 'linear-gradient(135deg, #f7e6a8 0%, #d9b85c 48%, #f4df96 100%)'
      : surface.chipTone === 'champagne'
        ? 'linear-gradient(135deg, #f9ece4 0%, #dfbfb0 50%, #f5e2d8 100%)'
        : 'linear-gradient(135deg, #eef2f7 0%, #c5ccd6 48%, #e4e9f0 100%)';

  const cardContent = (
    <div
      className={`relative w-full aspect-[1.586/1] rounded-[20px] sm:rounded-[22px] overflow-hidden select-none transition-transform duration-300 ${className}`}
      style={{
        background: surface.gradient,
        color: surface.textColor,
        border: `1px solid ${surface.borderColor}`,
        boxShadow: compact
          ? '0 10px 24px rgba(30, 41, 59, 0.14), inset 0 1px 1px rgba(255,255,255,0.42), inset 0 -1px 2px rgba(0,0,0,0.16)'
          : '0 22px 44px -12px rgba(28, 37, 56, 0.24), 0 8px 18px -6px rgba(28, 37, 56, 0.12), inset 0 1.5px 1.5px rgba(255,255,255,0.46), inset 0 -1.5px 2.5px rgba(0,0,0,0.20)',
      }}
    >
      {/* Brushed Metallic Horizontal Micro-Grain + Fine Guilloché Wave Pattern */}
      <svg
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
        preserveAspectRatio="none"
      >
        <defs>
          <pattern
            id={`waves-${uid}`}
            width="28"
            height="14"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 0 14 Q 7 4.5, 14 14 T 28 14"
              fill="none"
              stroke={surface.waveStroke}
              strokeWidth="0.72"
            />
            <path
              d="M -14 7 Q -7 -2.5, 0 7 T 14 7 T 28 7"
              fill="none"
              stroke={surface.waveStroke}
              strokeWidth="0.58"
              strokeOpacity="0.62"
            />
          </pattern>
          <pattern
            id={`grain-${uid}`}
            width="120"
            height="3"
            patternUnits="userSpaceOnUse"
          >
            <line
              x1="0"
              y1="0.8"
              x2="120"
              y2="0.8"
              stroke="rgba(255,255,255,0.065)"
              strokeWidth="0.65"
            />
            <line
              x1="0"
              y1="2.2"
              x2="120"
              y2="2.2"
              stroke="rgba(0,0,0,0.045)"
              strokeWidth="0.5"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#waves-${uid})`} />
        <rect width="100%" height="100%" fill={`url(#grain-${uid})`} />
      </svg>

      {/* Studio Diagonal Specular Light Reflection Sweep */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `linear-gradient(124deg, transparent 16%, rgba(255,255,255,${surface.sheenOpacity}) 39%, rgba(255,255,255,0.03) 53%, transparent 72%)`,
        }}
      />

      {/* Soft Ambient Edge Depth Vignette */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(125% 110% at 14% 8%, rgba(255,255,255,0.16) 0%, transparent 48%, rgba(15,23,42,0.18) 100%)',
        }}
      />

      {/* Crisp Physical Card Face Layout */}
      <div
        className={`relative z-10 h-full flex flex-col justify-between ${
          compact ? 'p-3.5' : 'p-5 sm:p-6 md:p-5 lg:p-6'
        }`}
      >
        {/* Top Row: Bold Card Brand / Name + Tracked Tier Label */}
        <div className="flex items-start justify-between gap-3">
          <p
            className={`font-display font-extrabold tracking-tight truncate leading-tight ${
              compact ? 'text-[14px]' : 'text-xl sm:text-[22px]'
            }`}
            style={{
              color: surface.textColor,
              textShadow: surface.isLight
                ? '0 1px 0 rgba(255,255,255,0.45)'
                : '0 1px 2px rgba(0,0,0,0.28)',
            }}
          >
            {name}
          </p>
          <span
            className={`font-semibold tracking-[0.22em] shrink-0 ${
              compact ? 'text-[9px] pt-0.5' : 'text-[11px] sm:text-xs pt-1'
            }`}
            style={{ color: surface.mutedColor }}
          >
            {badgeText}
          </span>
        </div>

        {/* Middle Row: Realistic Etched Metallic EMV Chip + Contactless NFC Waves */}
        <div className={`flex items-center ${compact ? 'gap-2 my-1' : 'gap-3 my-1.5'}`}>
          <div
            className={`relative rounded-[6px] overflow-hidden shrink-0 ${
              compact ? 'w-8 h-6' : 'w-11 h-8 sm:w-12 sm:h-9'
            }`}
            style={{
              background: chipBg,
              boxShadow:
                'inset 0 1px 1px rgba(255,255,255,0.8), inset 0 -1px 1px rgba(0,0,0,0.2), 0 1px 2px rgba(0,0,0,0.18)',
            }}
          >
            <svg viewBox="0 0 48 36" className="w-full h-full opacity-55">
              <path
                d="M16 0 V36 M32 0 V36 M0 12 H16 M32 12 H48 M0 24 H16 M32 24 H48 M16 18 H32"
                stroke="#475569"
                strokeWidth="1.2"
                fill="none"
              />
              <rect
                x="18"
                y="11"
                width="12"
                height="14"
                rx="2.5"
                stroke="#475569"
                strokeWidth="1.1"
                fill="none"
              />
            </svg>
          </div>

          {/* Contactless NFC Icon */}
          <svg
            viewBox="0 0 24 24"
            fill="none"
            className={`${compact ? 'w-4 h-4' : 'w-5 h-5 sm:w-6 sm:h-6'} opacity-80`}
            style={{ color: surface.textColor }}
          >
            <path
              d="M8.5 9.2a4.2 4.2 0 0 1 0 5.6"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            <path
              d="M12 6.8a7.4 7.4 0 0 1 0 10.4"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            <path
              d="M15.5 4.4a10.6 10.6 0 0 1 0 15.2"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Bottom Row: Embossed 4x4 Masked Dots (left) + Editorial Italic lipe Mark (right) */}
        <div className="flex items-end justify-between gap-2">
          <div
            className={`flex items-center ${compact ? 'gap-2' : 'gap-2.5 sm:gap-3.5'}`}
            aria-hidden="true"
          >
            {[0, 1, 2, 3].map((group) => (
              <span
                key={group}
                className={`inline-flex items-center ${compact ? 'gap-0.5' : 'gap-1'}`}
              >
                {[0, 1, 2, 3].map((dot) => (
                  <span
                    key={dot}
                    className={`rounded-full ${compact ? 'w-1 h-1' : 'w-1.5 h-1.5'}`}
                    style={{
                      backgroundColor: surface.textColor,
                      opacity: 0.85,
                      boxShadow: surface.isLight
                        ? '0 1px 0 rgba(255,255,255,0.6)'
                        : '0 1px 2px rgba(0,0,0,0.35)',
                    }}
                  />
                ))}
              </span>
            ))}
          </div>

          <span
            className={`font-editorial italic tracking-tight leading-none shrink-0 ${
              compact ? 'text-sm' : 'text-lg sm:text-xl'
            }`}
            style={{
              color: surface.textColor,
              opacity: 0.94,
              textShadow: surface.isLight
                ? '0 1px 0 rgba(255,255,255,0.5)'
                : '0 1px 3px rgba(0,0,0,0.28)',
            }}
          >
            lipe
          </span>
        </div>
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]/60 rounded-[22px] group"
      >
        {cardContent}
      </button>
    );
  }

  return cardContent;
};

interface CardLimitSummaryWidgetProps {
  kind: 'credit' | 'debit';
  /** Optional active card name displayed subtly in large-screen side-by-side view */
  cardName?: string;
  /** Credit card metrics */
  usedAmount?: number;
  creditLimit?: number;
  availableCredit?: number;
  nextDueDateKey?: string | null;
  /** Debit card metrics */
  debitBalance?: number;
  debitSubtitle?: string;
  debitFutureBalance?: number;
  /** Scale proportions to balance side-by-side with the card on tablet/desktop */
  expandedLayout?: boolean;
  /** Optional click action (e.g. from Finance deck to open card window) */
  onClick?: () => void;
  className?: string;
}

export const CardLimitSummaryWidget: React.FC<CardLimitSummaryWidgetProps> = ({
  kind,
  cardName,
  usedAmount = 0,
  creditLimit = 0,
  availableCredit = 0,
  nextDueDateKey,
  debitBalance = 0,
  debitSubtitle,
  debitFutureBalance,
  expandedLayout = false,
  onClick,
  className = '',
}) => {
  const usedPct =
    creditLimit > 0 ? Math.min(100, Math.max(0, (usedAmount / creditLimit) * 100)) : 0;
  const roundedPct = Math.round(usedPct);
  const isHighUsage = usedPct >= 90;
  const accentStroke = isHighUsage ? '#ff0000' : '#31b5ff';

  // 270-degree open-bottom circular gauge math (viewBox 88x88 scales smoothly at any size)
  const size = 88;
  const strokeWidth = 8.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const arcSpan = circumference * 0.75; // 270°
  const filledArc = (arcSpan * Math.min(100, Math.max(0, usedPct))) / 100;

  const inner = (
    <div
      className={`rounded-[26px] lg-card flex items-center justify-between transition-all ${
        expandedLayout
          ? 'p-5 sm:p-6 md:p-6 lg:p-7 xl:p-8 gap-4 lg:gap-6 md:min-h-[208px] lg:min-h-[252px] xl:min-h-[276px]'
          : 'p-5 sm:p-6 gap-4'
      } ${
        onClick ? 'hover:shadow-[0_14px_34px_rgba(49,181,255,0.12)] cursor-pointer' : ''
      } ${className}`}
    >
      {kind === 'credit' ? (
        <>
          <div
            className={`min-w-0 flex-1 ${
              expandedLayout ? 'space-y-2.5 lg:space-y-3.5' : 'space-y-2.5'
            }`}
          >
            <p className="text-[11px] lg:text-xs font-bold uppercase tracking-[0.14em] text-[#31b5ff] truncate">
              Credit Limit
              {expandedLayout && cardName ? (
                <span className="hidden md:inline font-semibold normal-case tracking-normal text-[#808796]">
                  {' '}
                  · {cardName}
                </span>
              ) : null}
            </p>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span
                className={`font-mono tabular-nums font-bold tracking-tight text-[#525866] leading-tight ${
                  expandedLayout
                    ? 'text-2xl sm:text-[26px] md:text-[22px] lg:text-[28px] xl:text-[32px]'
                    : 'text-2xl sm:text-[26px]'
                }`}
              >
                {formatPeso(usedAmount)}
              </span>
              <span
                className={`font-mono tabular-nums font-medium text-[#808796] ${
                  expandedLayout
                    ? 'text-sm sm:text-base md:text-xs lg:text-base'
                    : 'text-sm sm:text-base'
                }`}
              >
                / {formatPeso(creditLimit)}
              </span>
            </div>

            {/* Clean sleek horizontal progress bar */}
            <div
              className={`w-full rounded-full bg-[#ECEFF4] overflow-hidden ${
                expandedLayout ? 'h-2 lg:h-2.5' : 'h-2'
              }`}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${usedPct}%`,
                  backgroundColor: accentStroke,
                }}
              />
            </div>

            <div
              className={`flex items-center justify-between gap-2 flex-wrap ${
                expandedLayout ? 'text-xs sm:text-sm md:text-xs lg:text-sm' : 'text-xs sm:text-sm'
              }`}
            >
              <p className="text-[#808796]">
                <span className="font-mono tabular-nums font-semibold text-[#525866]">
                  {formatPeso(availableCredit)}
                </span>{' '}
                available
              </p>
              {nextDueDateKey && (
                <span className="inline-flex items-center gap-1 text-xs lg:text-[13px] text-[#808796] whitespace-nowrap">
                  <CalendarClock className="w-3.5 h-3.5 text-[#31b5ff]" />
                  Due {formatShortDueDate(nextDueDateKey)}
                </span>
              )}
            </div>
          </div>

          {/* 270° Radial Usage Gauge */}
          <div
            className={`relative shrink-0 flex items-center justify-center ${
              expandedLayout
                ? 'w-[88px] h-[88px] md:w-[82px] md:h-[82px] lg:w-[104px] lg:h-[104px] xl:w-[116px] xl:h-[116px]'
                : 'w-[88px] h-[88px]'
            }`}
          >
            <svg
              viewBox={`0 0 ${size} ${size}`}
              className="w-full h-full transform rotate-[135deg]"
              aria-hidden="true"
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#E8ECF2"
                strokeWidth={strokeWidth}
                strokeDasharray={`${arcSpan} ${circumference}`}
                strokeLinecap="round"
              />
              {filledArc > 0 && (
                <circle
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={accentStroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${filledArc} ${circumference}`}
                  strokeLinecap="round"
                  className="transition-all duration-300"
                />
              )}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pt-0.5">
              <span
                className={`font-mono tabular-nums font-bold leading-none text-[#525866] ${
                  expandedLayout
                    ? 'text-lg md:text-base lg:text-xl xl:text-2xl'
                    : 'text-lg'
                }`}
              >
                {roundedPct}%
              </span>
              <span
                className={`font-medium text-[#808796] mt-0.5 leading-none ${
                  expandedLayout ? 'text-[11px] lg:text-xs' : 'text-[11px]'
                }`}
              >
                used
              </span>
            </div>
          </div>
        </>
      ) : (
        <div className="min-w-0 flex-1 flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-1.5 lg:space-y-2">
            <p className="text-[11px] lg:text-xs font-bold uppercase tracking-[0.14em] text-[#31b5ff] truncate">
              Debit Balance
              {expandedLayout && cardName ? (
                <span className="hidden md:inline font-semibold normal-case tracking-normal text-[#808796]">
                  {' '}
                  · {cardName}
                </span>
              ) : null}
            </p>
            <p
              className={`font-mono tabular-nums font-bold tracking-tight text-[#525866] leading-tight ${
                expandedLayout
                  ? 'text-2xl sm:text-[26px] md:text-[24px] lg:text-[30px] xl:text-[34px]'
                  : 'text-2xl sm:text-[26px]'
              }`}
            >
              {formatPeso(debitBalance)}
            </p>
            {debitSubtitle && (
              <p className="text-xs lg:text-sm text-[#808796] truncate">{debitSubtitle}</p>
            )}
          </div>
          {debitFutureBalance !== undefined && (
            <div className="text-right shrink-0">
              <p className="text-[11px] lg:text-xs font-medium text-[#808796]">Future</p>
              <p
                className={`font-mono tabular-nums font-bold text-[#31b5ff] mt-0.5 ${
                  expandedLayout ? 'text-base sm:text-lg lg:text-xl' : 'text-base sm:text-lg'
                }`}
              >
                {formatPeso(debitFutureBalance)}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]/50 rounded-[26px]"
      >
        {inner}
      </button>
    );
  }

  return inner;
};

export interface DeckCardEntry {
  card: UserCard;
  /** Credit card fields */
  usedAmount?: number;
  creditLimit?: number;
  availableCredit?: number;
  nextDueDateKey?: string | null;
  /** Debit card fields */
  debitBalance?: number;
  debitSubtitle?: string;
  debitFutureBalance?: number;
}

interface CardsDeck3DProps {
  entries: DeckCardEntry[];
  activeIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onOpenCard: (cardId: string) => void;
  hideSummary?: boolean;
  hideArrows?: boolean;
  tilt3D?: boolean;
  /** On non-mobile screens (md+), place all cards on the left and the limit info sheet on the right */
  sideBySideOnDesktop?: boolean;
}

export const CardsDeck3D: React.FC<CardsDeck3DProps> = ({
  entries,
  activeIndex,
  onChangeIndex,
  onOpenCard,
  hideSummary = false,
  hideArrows = false,
  tilt3D = false,
  sideBySideOnDesktop = false,
}) => {
  if (entries.length === 0) return null;

  const safeIndex = Math.max(0, Math.min(entries.length - 1, activeIndex));
  const activeEntry = entries[safeIndex];
  const total = entries.length;

  // Build up to 3 stacked cards peeking behind the active card (ordered back-to-front)
  const maxBehind = Math.min(3, total - 1);
  const stackOrder: { entry: DeckCardEntry; index: number; depth: number }[] = [];
  for (let depth = maxBehind; depth >= 1; depth--) {
    const idx = (safeIndex + depth) % total;
    stackOrder.push({ entry: entries[idx], index: idx, depth });
  }
  stackOrder.push({ entry: activeEntry, index: safeIndex, depth: 0 });

  const stackStep = tilt3D ? 11 : 12;
  const topStackPadding = maxBehind * stackStep;
  const useSideBySide = sideBySideOnDesktop && !hideSummary;
  const showArrows = total > 1 && !hideArrows;

  const handlePrev = () => {
    onChangeIndex((safeIndex - 1 + total) % total);
  };

  const handleNext = () => {
    onChangeIndex((safeIndex + 1) % total);
  };

  const deckAndDots = (
    <div className={tilt3D ? 'space-y-3.5 min-w-0' : 'space-y-3.5 min-w-0'}>
      {/* 3D Stacked Card Deck Stage */}
      <div
        className={`relative mx-auto w-full ${
          tilt3D
            ? 'max-w-[292px] sm:max-w-[336px]'
            : useSideBySide
              ? showArrows
                ? 'max-w-[400px] md:max-w-[460px] lg:max-w-[520px] md:px-11 lg:px-12'
                : 'max-w-[400px] md:max-w-[420px] lg:max-w-[456px]'
              : 'max-w-[400px]'
        }`}
      >
        {showArrows && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous card"
              className={`hidden sm:flex absolute top-1/2 -translate-y-1/2 z-30 w-9 h-9 lg:w-10 lg:h-10 rounded-full lg-btn-secondary items-center justify-center text-[#525866] hover:text-[#31b5ff] cursor-pointer ${
                useSideBySide ? '-left-12 md:left-0' : '-left-12'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next card"
              className={`hidden sm:flex absolute top-1/2 -translate-y-1/2 z-30 w-9 h-9 lg:w-10 lg:h-10 rounded-full lg-btn-secondary items-center justify-center text-[#525866] hover:text-[#31b5ff] cursor-pointer ${
                useSideBySide ? '-right-12 md:right-0' : '-right-12'
              }`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}

        <div
          className="relative w-full"
          style={{
            paddingTop: `${topStackPadding}px`,
            ...(tilt3D ? { perspective: '900px' } : {}),
          }}
        >
          {/* Peeking Background Stacked Cards */}
          {stackOrder
            .filter((item) => item.depth > 0)
            .map(({ entry, index, depth }) => (
              <motion.div
                key={entry.card.id}
                layout
                initial={false}
                animate={{
                  y: -depth * stackStep,
                  scale: 1 - depth * (tilt3D ? 0.065 : 0.048),
                  opacity: Math.max(0.82, 1 - depth * 0.06),
                }}
                transition={{
                  type: 'spring',
                  stiffness: 320,
                  damping: 28,
                }}
                style={{
                  top: `${topStackPadding}px`,
                  zIndex: 10 - depth,
                  transformOrigin: 'top center',
                }}
                onClick={() => onChangeIndex(index)}
                className="absolute left-0 right-0 cursor-pointer"
                role="button"
                tabIndex={-1}
                aria-label={`Select ${entry.card.name}`}
              >
                <RealisticCard3D
                  presetId={entry.card.presetId}
                  name={entry.card.name}
                  kind={entry.card.kind}
                />
              </motion.div>
            ))}

          {/* Front Active 3D Card (supports swipe to cycle + click to open window) */}
          <motion.div
            key={activeEntry.card.id}
            initial={{ opacity: 0.92, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{
              type: 'spring',
              stiffness: 340,
              damping: 28,
            }}
            drag={total > 1 ? 'x' : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.22}
            onDragEnd={(_, info) => {
              if (total <= 1) return;
              if (info.offset.x < -45 || info.velocity.x < -300) {
                handleNext();
              } else if (info.offset.x > 45 || info.velocity.x > 300) {
                handlePrev();
              }
            }}
            style={tilt3D ? { transform: 'rotateX(3deg)', transformStyle: 'preserve-3d' } : undefined}
            className="relative z-20"
          >
            <RealisticCard3D
              presetId={activeEntry.card.presetId}
              name={activeEntry.card.name}
              kind={activeEntry.card.kind}
              onClick={() => onOpenCard(activeEntry.card.id)}
              className="hover:-translate-y-0.5 active:scale-[0.99]"
            />
          </motion.div>
        </div>
      </div>

      {/* Pagination Indicator Dots */}
      {total > 1 && (
        <div
          className={`flex items-center justify-center pt-0.5 ${tilt3D ? 'gap-1.5' : 'gap-2'}`}
          role="tablist"
          aria-label="Select card"
        >
          {entries.map((entry, idx) => {
            const isSelected = idx === safeIndex;
            return (
              <button
                key={entry.card.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={entry.card.name}
                onClick={() => onChangeIndex(idx)}
                className={`rounded-full transition-all duration-250 cursor-pointer ${
                  tilt3D
                    ? isSelected
                      ? 'w-5 h-1.5 bg-[#31b5ff]'
                      : 'w-1.5 h-1.5 bg-[#D4D4D0] hover:bg-[#B8B8B2]'
                    : isSelected
                      ? 'w-7 h-2 bg-[#31b5ff]'
                      : 'w-2 h-2 bg-[#D5DBE5] hover:bg-[#B8C2D1]'
                }`}
              />
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div
      className={
        useSideBySide
          ? 'space-y-4 md:space-y-0 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.02fr)] lg:grid-cols-[minmax(0,1.02fr)_minmax(0,1fr)] md:items-center md:gap-6 lg:gap-8 xl:gap-10'
          : tilt3D
            ? 'space-y-3.5'
            : 'space-y-4'
      }
    >
      {deckAndDots}

      {/* Credit Limit / Balance Summary Widget (below on mobile; right column on tablet & desktop) */}
      {!hideSummary && (
        <div
          className={
            useSideBySide
              ? 'max-w-[440px] mx-auto w-full md:max-w-none md:mx-0 min-w-0'
              : 'max-w-[440px] mx-auto w-full'
          }
        >
          <CardLimitSummaryWidget
            kind={activeEntry.card.kind}
            cardName={activeEntry.card.name}
            usedAmount={activeEntry.usedAmount}
            creditLimit={activeEntry.creditLimit}
            availableCredit={activeEntry.availableCredit}
            nextDueDateKey={activeEntry.nextDueDateKey}
            debitBalance={activeEntry.debitBalance}
            debitSubtitle={activeEntry.debitSubtitle}
            debitFutureBalance={activeEntry.debitFutureBalance}
            expandedLayout={useSideBySide}
            onClick={() => onOpenCard(activeEntry.card.id)}
          />
        </div>
      )}
    </div>
  );
};
