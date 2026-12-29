import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  History,
  X,
} from 'lucide-react';
import { ComputedTransactionRow, UserCard } from '../types/ledger';
import { MiniCardArtwork } from '../utils/cardManagement';
import { formatPeso } from '../utils/currency';
import {
  RankedPaymentPriority,
  UPCOMING_ALERT_WINDOW_DAYS,
  formatShortDueDate,
} from '../utils/paymentPriority';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { CategoryLogoGlyph } from '../utils/categoryEssentials';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { TimeMachineModal } from './TimeMachineModal';

interface TopNavProps {
  alerts?: {
    negativeRows: ComputedTransactionRow[];
    missedRows: ComputedTransactionRow[];
    pendingRows: ComputedTransactionRow[];
  };
  paymentPriorities: RankedPaymentPriority[];
  onJumpToRow: (row: ComputedTransactionRow) => void;
  onOpenCardPriority?: (card: UserCard) => void;
  isHomeDotGrid?: boolean;
  activeDateKey?: string;
  realtimeTodayKey?: string;
  isTimeMachineActive?: boolean;
  showDateButton?: boolean;
  pendingPlansCount?: number;
  onOpenPlans?: () => void;
  onViewDate?: (dateKey: string) => void;
  onReturnToday?: () => void;
}

const PrioritySourceAvatar: React.FC<{ item: RankedPaymentPriority; compact?: boolean }> = ({
  item,
  compact = false,
}) => {
  const size = compact ? 'w-8 h-8' : 'w-9 h-9';
  const glyphSize = compact ? 'w-4 h-4' : 'w-4 h-4';

  if (item.isCardStatement && item.card) {
    return (
      <span className={`${size} flex items-center justify-center shrink-0`}>
        <MiniCardArtwork
          presetId={item.card.presetId}
          className={compact ? 'w-8 h-6' : 'w-9 h-6'}
        />
      </span>
    );
  }

  if (item.app) {
    return (
      <UserAppLogo
        app={item.app}
        sizeClass={size}
        textClass={compact ? 'text-[10px] font-bold' : 'text-xs font-bold'}
      />
    );
  }

  if (item.friend) {
    return <FunnyHumanAvatar logoId={item.friend.logoId} className={`${size} shrink-0`} />;
  }

  if (item.category) {
    return (
      <span
        className={`${size} rounded-xl flex items-center justify-center shrink-0 text-white shadow-xs`}
        style={{ backgroundColor: item.category.color || '#31b5ff' }}
      >
        <CategoryLogoGlyph
          iconId={item.category.iconId}
          categoryName={item.category.name}
          className={glyphSize}
        />
      </span>
    );
  }

  return (
    <span
      className={`${size} rounded-xl flex items-center justify-center shrink-0 ${
        item.row.isLoan
          ? 'bg-[#fae6ff] text-purple-700 border border-purple-200'
          : 'bg-sky-50 text-[#31b5ff] border border-sky-200'
      }`}
    >
      <CalendarClock className={glyphSize} />
    </span>
  );
};

export const TopNav: React.FC<TopNavProps> = ({
  paymentPriorities,
  onJumpToRow,
  onOpenCardPriority,
  isHomeDotGrid = false,
  activeDateKey,
  realtimeTodayKey,
  isTimeMachineActive = false,
  showDateButton = false,
  pendingPlansCount = 0,
  onOpenPlans,
  onViewDate,
  onReturnToday,
}) => {
  const [openAlerts, setOpenAlerts] = useState(false);
  const [timeMachineOpen, setTimeMachineOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const topPriority = paymentPriorities[0] ?? null;
  const queuedPriorities = paymentPriorities.slice(1);

  const urgentCount = useMemo(() => {
    const urgentIds = new Set<string>();
    for (const p of paymentPriorities) {
      if (p.dayDiff >= 0 && p.dayDiff <= UPCOMING_ALERT_WINDOW_DAYS) {
        urgentIds.add(p.row.id);
      }
    }
    return urgentIds.size;
  }, [paymentPriorities]);

  const hasAnyContent = paymentPriorities.length > 0;

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpenAlerts(false);
      }
    };
    if (openAlerts) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [openAlerts]);

  return (
    <header className="relative z-30 pt-3.5 pb-2 px-4 sm:px-6 shrink-0">
      <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
        <BrandLogo
          variant={isHomeDotGrid ? 'bare' : 'badge'}
          imgClassName="h-7 sm:h-8 w-auto"
        />

        <div className="flex items-center gap-2">
          <PWAInstallButton variant="header" />

          {showDateButton && onOpenPlans && (
            <button
              type="button"
              aria-label={
                pendingPlansCount > 0
                  ? `Plans (${pendingPlansCount} pending from Time Machine)`
                  : 'Plans from Time Machine'
              }
              title="Plans from Time Machine"
              onClick={() => {
                setOpenAlerts(false);
                onOpenPlans();
              }}
              className={`relative flex items-center justify-center rounded-full cursor-pointer transition-transform duration-150 active:scale-95 ${
                isHomeDotGrid
                  ? 'w-10 h-10 sm:w-11 sm:h-11 home-widget-box text-[#18181B]'
                  : 'w-11 h-11 lg-glass-control text-[#525866]'
              }`}
            >
              <ClipboardList
                className={`w-[19px] h-[19px] ${
                  isTimeMachineActive
                    ? 'text-[#0284C7]'
                    : isHomeDotGrid
                      ? 'text-[#18181B]'
                      : 'text-[#525866]'
                }`}
                strokeWidth={2.05}
              />
              {pendingPlansCount > 0 && (
                <span
                  className={`absolute flex items-center justify-center rounded-full bg-[#31b5ff] text-white text-[10.5px] font-bold tabular-nums shadow-sm ${
                    isHomeDotGrid
                      ? '-top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1'
                      : '-top-1 -right-1 min-w-[20px] h-5 px-1 ring-2 ring-white/95'
                  }`}
                >
                  {pendingPlansCount > 99 ? '99+' : pendingPlansCount}
                </span>
              )}
            </button>
          )}

          {showDateButton && activeDateKey && (
            <button
              type="button"
              aria-label={
                isTimeMachineActive
                  ? `Viewing date ${formatShortDueDate(activeDateKey, true)} — open calendar`
                  : `Today ${formatShortDueDate(activeDateKey, true)} — open calendar`
              }
              onClick={() => {
                setOpenAlerts(false);
                setTimeMachineOpen(true);
              }}
              className={`h-10 sm:h-11 px-3 sm:px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-semibold tabular-nums cursor-pointer transition-all duration-150 active:scale-95 whitespace-nowrap ${
                isTimeMachineActive
                  ? 'bg-[#E0F4FF] border border-[#31b5ff] text-[#0369A1] shadow-xs'
                  : isHomeDotGrid
                    ? 'home-widget-box text-[#18181B]'
                    : 'lg-glass-control text-[#525866]'
              }`}
            >
              {isTimeMachineActive ? (
                <History className="w-3.5 h-3.5 text-[#0284C7] shrink-0" strokeWidth={2.2} />
              ) : (
                <Calendar className="w-3.5 h-3.5 text-[#31b5ff] shrink-0" strokeWidth={2.2} />
              )}
              <span>{formatShortDueDate(activeDateKey, true)}</span>
            </button>
          )}

          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              aria-label="Payment Priority"
              onClick={() => setOpenAlerts((prev) => !prev)}
              className={`relative flex items-center justify-center rounded-full cursor-pointer transition-transform duration-150 active:scale-95 ${
                isHomeDotGrid
                  ? 'w-10 h-10 sm:w-11 sm:h-11 home-widget-box text-[#18181B]'
                  : 'w-11 h-11 lg-glass-control text-[#525866]'
              }`}
            >
              <Bell
                className={`w-5 h-5 ${isHomeDotGrid ? 'text-[#18181B]' : 'text-[#525866]'}`}
                strokeWidth={2.05}
              />
              {urgentCount > 0 && (
                <span
                  className={`absolute flex items-center justify-center rounded-full bg-[#ff0000] text-white text-[11px] font-semibold tabular-nums shadow-sm ${
                    isHomeDotGrid
                      ? '-top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1'
                      : '-top-1 -right-1 min-w-[20px] h-5 px-1 ring-2 ring-white/95'
                  }`}
                >
                  {urgentCount > 99 ? '99+' : urgentCount}
                </span>
              )}
            </button>

            {openAlerts && (
              <div className="absolute right-0 mt-2.5 w-[calc(100vw-2rem)] sm:w-[360px] rounded-3xl lg-popover text-[#525866] z-50 overflow-hidden">
                {/* Clean Header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-[rgba(130,138,152,0.14)]">
                  <h3 className="text-[15px] font-semibold tracking-[-0.02em] text-[#525866]">
                    Payment Priority
                  </h3>
                  <button
                    type="button"
                    aria-label="Close notifications"
                    onClick={() => setOpenAlerts(false)}
                    className="w-8 h-8 flex items-center justify-center rounded-full text-[#808796] hover:text-[#525866] hover:bg-white/75 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="max-h-[70vh] overflow-y-auto divide-y divide-[rgba(130,138,152,0.14)]">
                  {!hasAnyContent ? (
                    <div className="p-6 text-center space-y-1.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 mx-auto" />
                      <p className="text-sm font-normal text-[#808796]">
                        All upcoming payments are clear.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* Top Priority Card */}
                      {topPriority && (
                        <div className="p-3">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenAlerts(false);
                              if (topPriority.isCardStatement && topPriority.card && onOpenCardPriority) {
                                onOpenCardPriority(topPriority.card);
                              } else {
                                onJumpToRow(topPriority.row);
                              }
                            }}
                            className={`w-full text-left rounded-2xl px-3.5 py-2.5 border transition-all cursor-pointer active:scale-[0.98] ${
                              topPriority.row.isLoan
                                ? 'bg-[#F3E8FF]/70 border-purple-200/80 hover:border-purple-300'
                                : 'bg-white/75 border-white/90 hover:bg-white/95 shadow-xs'
                            }`}
                          >
                            <div className="text-xs font-semibold text-[#31b5ff] mb-1.5">
                              Next priority
                            </div>

                            <div className="flex items-center gap-3">
                              <PrioritySourceAvatar item={topPriority} />

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-sm font-semibold text-[#525866] truncate">
                                    {topPriority.payeeName}
                                  </p>
                                  <span className="text-sm font-semibold tabular-nums text-[#ff0000] shrink-0">
                                    {formatPeso(topPriority.row.amount)}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 text-xs mt-0.5 truncate">
                                  <span
                                    className={
                                      topPriority.dayDiff <= 1
                                        ? 'font-semibold text-amber-700'
                                        : 'font-medium text-[#31b5ff]'
                                    }
                                  >
                                    {topPriority.countdownLabel}
                                  </span>
                                  <span className="text-[#808796]/40">·</span>
                                  <span className="tabular-nums text-[#808796]">
                                    {topPriority.formattedDate}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </button>
                        </div>
                      )}

                      {/* Upcoming Queue List */}
                      {queuedPriorities.length > 0 && (
                        <div className="divide-y divide-slate-200/50">
                          {queuedPriorities.slice(0, 8).map((item) => (
                            <button
                              key={`prio-${item.row.id}`}
                              type="button"
                              onClick={() => {
                                setOpenAlerts(false);
                                if (item.isCardStatement && item.card && onOpenCardPriority) {
                                  onOpenCardPriority(item.card);
                                } else {
                                  onJumpToRow(item.row);
                                }
                              }}
                              className={`w-full text-left px-4 py-2.5 transition-colors flex items-center gap-3 cursor-pointer ${
                                item.row.isLoan
                                  ? 'hover:bg-[#fae6ff]/50'
                                  : 'hover:bg-white/65'
                              }`}
                            >
                              <PrioritySourceAvatar item={item} compact />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-semibold text-slate-900 truncate">
                                    {item.payeeName}
                                  </p>
                                  <span className="text-xs font-mono font-bold tabular-nums text-[#ff0000] shrink-0">
                                    {formatPeso(item.row.amount)}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 text-[11px] mt-0.5 truncate">
                                  <span
                                    className={
                                      item.dayDiff <= 2
                                        ? 'font-semibold text-amber-700'
                                        : 'text-slate-600'
                                    }
                                  >
                                    {item.countdownLabel}
                                  </span>
                                  <span className="text-slate-300">·</span>
                                  <span className="font-mono text-slate-500">
                                    {item.formattedDate}
                                  </span>
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {activeDateKey && realtimeTodayKey && onViewDate && onReturnToday && (
        <TimeMachineModal
          isOpen={timeMachineOpen}
          activeDateKey={activeDateKey}
          realtimeTodayKey={realtimeTodayKey}
          isTimeMachineActive={isTimeMachineActive}
          onViewDate={onViewDate}
          onReturnToday={onReturnToday}
          onClose={() => setTimeMachineOpen(false)}
        />
      )}
    </header>
  );
};
