import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Plus, X } from 'lucide-react';
import {
  TransactionSourceKind,
  UserApp,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import {
  CategoryLogoGlyph,
  SKYBLUE_THEME_COLOR,
  getEssentialById,
  matchEssentialByName,
} from '../utils/categoryEssentials';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { recordRecentUse, useSortedByRecentUse } from '../utils/recentUsage';

export type ResolvedTagItem =
  | { kind: 'app'; item: UserApp; label: string }
  | { kind: 'category'; item: UserCategory; label: string }
  | { kind: 'friend'; item: UserFriend; label: string };

export function resolveSelectedTag(
  sourceKind: TransactionSourceKind | undefined,
  sourceId: string | undefined,
  apps: UserApp[],
  categories: UserCategory[],
  friends: UserFriend[]
): ResolvedTagItem | null {
  if (!sourceKind || !sourceId) return null;
  if (sourceKind === 'app') {
    const app = apps.find((a) => a.id === sourceId);
    return app ? { kind: 'app', item: app, label: app.name } : null;
  }
  if (sourceKind === 'category') {
    const cat = categories.find((c) => c.id === sourceId);
    return cat ? { kind: 'category', item: cat, label: cat.name } : null;
  }
  const friend = friends.find((f) => f.id === sourceId);
  return friend ? { kind: 'friend', item: friend, label: friend.name } : null;
}

export const TAG_SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.78,
};

interface TagVisualProps {
  kind: TransactionSourceKind;
  app?: UserApp;
  category?: UserCategory;
  friend?: UserFriend;
  size: 'floating' | 'docked';
}

export const TagIconVisual: React.FC<TagVisualProps> = ({
  kind,
  app,
  category,
  friend,
  size,
}) => {
  if (kind === 'app' && app) {
    return (
      <UserAppLogo
        app={app}
        sizeClass="w-full h-full rounded-full"
        textClass={size === 'floating' ? 'text-sm font-bold' : 'text-[9px] font-bold'}
      />
    );
  }

  if (kind === 'category' && category) {
    const matched = getEssentialById(category.iconId) ?? matchEssentialByName(category.name);
    if (matched) {
      return (
        <span className="relative w-full h-full rounded-full overflow-hidden flex items-center justify-center">
          <svg viewBox="0 0 24 24" className="absolute inset-0 w-full h-full">
            <rect width="24" height="24" rx="12" fill={SKYBLUE_THEME_COLOR} />
          </svg>
          <CategoryLogoGlyph
            iconId={matched.id}
            categoryName={category.name}
            className={
              size === 'floating' ? 'relative w-6 h-6 text-white' : 'relative w-3.5 h-3.5 text-white'
            }
          />
        </span>
      );
    }
    const initial = category.name.trim().slice(0, 2).toUpperCase() || '?';
    return (
      <span className="w-full h-full rounded-full bg-[#31b5ff] text-white flex items-center justify-center font-bold text-[10px]">
        {initial}
      </span>
    );
  }

  if (kind === 'friend' && friend) {
    return <FunnyHumanAvatar logoId={friend.logoId} className="w-full h-full rounded-full" />;
  }

  return null;
};

interface DockedAmountTagButtonProps {
  resolvedTag: ResolvedTagItem;
  onClick: () => void;
}

export const DockedAmountTagButton: React.FC<DockedAmountTagButtonProps> = ({
  resolvedTag,
  onClick,
}) => {
  const layoutId = `tag-icon-${resolvedTag.kind}-${resolvedTag.item.id}`;

  return (
    <motion.button
      type="button"
      layoutId={layoutId}
      transition={TAG_SPRING_TRANSITION}
      onClick={onClick}
      aria-label={`Change selected ${resolvedTag.kind} tag (${resolvedTag.label})`}
      title={`${resolvedTag.label} — click to change`}
      whileHover={{ scale: 1.08 }}
      whileTap={{ scale: 0.92 }}
      className="w-6 h-6 rounded-full overflow-hidden ring-1 ring-[#31b5ff]/60 shadow-xs flex items-center justify-center shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#31b5ff]"
    >
      <TagIconVisual
        kind={resolvedTag.kind}
        app={resolvedTag.kind === 'app' ? resolvedTag.item : undefined}
        category={resolvedTag.kind === 'category' ? resolvedTag.item : undefined}
        friend={resolvedTag.kind === 'friend' ? resolvedTag.item : undefined}
        size="docked"
      />
    </motion.button>
  );
};

interface FloatingTagOverlayProps {
  activeKind: TransactionSourceKind | null;
  selectedKind?: TransactionSourceKind;
  selectedId?: string;
  apps: UserApp[];
  categories: UserCategory[];
  friends: UserFriend[];
  onSelect: (kind: TransactionSourceKind, id: string, label: string) => void;
  onClearSelection: () => void;
  onRequestAdd: (kind: TransactionSourceKind) => void;
  onClose: () => void;
}

export const FloatingTagOverlay: React.FC<FloatingTagOverlayProps> = ({
  activeKind,
  selectedKind,
  selectedId,
  apps,
  categories,
  friends,
  onSelect,
  onClearSelection,
  onRequestAdd,
  onClose,
}) => {
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const visualRefs = useRef<(HTMLDivElement | null)[]>([]);
  const scrollRafRef = useRef<number | null>(null);
  const pendingSelectTimerRef = useRef<number | null>(null);
  const addFadeTimersRef = useRef<number[]>([]);
  const centeredIdxRef = useRef<number>(0);

  const [centeredIdx, setCenteredIdx] = useState<number>(0);
  const [isFadingToAdd, setIsFadingToAdd] = useState<boolean>(false);

  const sortedApps = useSortedByRecentUse(apps, 'app');
  const sortedCategories = useSortedByRecentUse(categories, 'category');
  const sortedFriends = useSortedByRecentUse(friends, 'friend');

  const items: Array<{
    id: string;
    label: string;
    app?: UserApp;
    category?: UserCategory;
    friend?: UserFriend;
  }> =
    activeKind === 'app'
      ? sortedApps.map((a) => ({ id: a.id, label: a.name, app: a }))
      : activeKind === 'category'
        ? sortedCategories.map((c) => ({ id: c.id, label: c.name, category: c }))
        : activeKind === 'friend'
          ? sortedFriends.map((f) => ({ id: f.id, label: f.name, friend: f }))
          : [];

  const clearTimers = useCallback(() => {
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
    if (pendingSelectTimerRef.current !== null) {
      window.clearTimeout(pendingSelectTimerRef.current);
      pendingSelectTimerRef.current = null;
    }
    addFadeTimersRef.current.forEach((t) => window.clearTimeout(t));
    addFadeTimersRef.current = [];
  }, []);

  const updateScrollVisuals = useCallback(() => {
    const container = carouselRef.current;
    if (!container) return;

    const viewportCenter = container.scrollLeft + container.clientWidth / 2;
    const halfWidth = container.clientWidth / 2;

    // Step distance between neighboring items (80px slot + 16px gap = 96px fallback)
    let stepPx = 96;
    if (slotRefs.current[0] && slotRefs.current[1]) {
      const s0 = slotRefs.current[0];
      const s1 = slotRefs.current[1];
      const measured = Math.abs(
        s1.offsetLeft + s1.offsetWidth / 2 - (s0.offsetLeft + s0.offsetWidth / 2)
      );
      if (measured > 20) stepPx = measured;
    }

    const outerEdgeDist = Math.max(stepPx * 2.1, halfWidth - 44);
    let closestIdx = 0;
    let closestDist = Infinity;

    slotRefs.current.forEach((slotEl, idx) => {
      const visualEl = visualRefs.current[idx];
      if (!slotEl || !visualEl) return;

      const itemCenter = slotEl.offsetLeft + slotEl.offsetWidth / 2;
      const dist = Math.abs(itemCenter - viewportCenter);

      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = idx;
      }

      let scale: number;
      let opacity: number;

      if (dist <= stepPx) {
        // Center (1.25 scale, 1.0 opacity) -> 1 step off-center (0.95 scale, 0.4 opacity)
        const t = dist / stepPx;
        scale = 1.25 - 0.3 * t;
        opacity = 1.0 - 0.6 * t;
      } else {
        // 1 step off-center (0.95 scale, 0.4 opacity) -> screen edges (0.8 scale, 0.1 opacity)
        const tOuter = Math.min(1, (dist - stepPx) / Math.max(1, outerEdgeDist - stepPx));
        scale = 0.95 - 0.15 * tOuter;
        opacity = 0.4 - 0.3 * tOuter;
      }

      visualEl.style.transform = `scale(${scale.toFixed(4)})`;
      visualEl.style.opacity = opacity.toFixed(4);
    });

    if (closestIdx !== centeredIdxRef.current) {
      centeredIdxRef.current = closestIdx;
      setCenteredIdx(closestIdx);
    }
  }, []);

  // Reset fade state and snap to initial/selected item cleanly when overlay opens
  useLayoutEffect(() => {
    if (!activeKind) {
      clearTimers();
      setIsFadingToAdd(false);
      return;
    }

    setIsFadingToAdd(false);
    slotRefs.current = slotRefs.current.slice(0, items.length);
    visualRefs.current = visualRefs.current.slice(0, items.length);

    const initialIdx =
      selectedKind === activeKind && selectedId
        ? Math.max(0, items.findIndex((i) => i.id === selectedId))
        : 0;

    centeredIdxRef.current = initialIdx;
    setCenteredIdx(initialIdx);

    const container = carouselRef.current;
    const initialSlot = slotRefs.current[initialIdx];
    if (container && initialSlot) {
      const targetLeft =
        initialSlot.offsetLeft + initialSlot.offsetWidth / 2 - container.clientWidth / 2;
      container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'auto' });
    }

    updateScrollVisuals();
    const raf = window.requestAnimationFrame(() => updateScrollVisuals());
    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [activeKind, selectedKind, selectedId, items.length, clearTimers, updateScrollVisuals]);

  useEffect(() => {
    if (!activeKind) return;
    const handleResize = () => updateScrollVisuals();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [activeKind, updateScrollVisuals]);

  useEffect(() => {
    if (!activeKind) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isFadingToAdd) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeKind, isFadingToAdd, onClose]);

  useEffect(() => clearTimers, [clearTimers]);

  if (!activeKind) return null;

  const heading =
    activeKind === 'app'
      ? 'Select App'
      : activeKind === 'category'
        ? 'Select Category'
        : 'Select Friend';

  const addLabel =
    activeKind === 'app'
      ? 'Add App'
      : activeKind === 'category'
        ? 'Add Category'
        : 'Add Friend';

  const hasCurrentSelectionInKind = Boolean(selectedKind === activeKind && selectedId);

  const handleScroll = () => {
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
    }
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      updateScrollVisuals();
    });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const container = carouselRef.current;
    if (!container) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      container.scrollLeft += e.deltaY;
    }
  };

  const handleItemClick = (
    idx: number,
    entry: { id: string; label: string }
  ) => {
    if (isFadingToAdd) return;
    const container = carouselRef.current;
    const slot = slotRefs.current[idx];

    if (pendingSelectTimerRef.current !== null) {
      window.clearTimeout(pendingSelectTimerRef.current);
      pendingSelectTimerRef.current = null;
    }

    if (!container || !slot) {
      recordRecentUse(activeKind, entry.id);
      onSelect(activeKind, entry.id, entry.label);
      return;
    }

    const viewportCenter = container.scrollLeft + container.clientWidth / 2;
    const itemCenter = slot.offsetLeft + slot.offsetWidth / 2;
    const distFromCenter = Math.abs(itemCenter - viewportCenter);

    if (distFromCenter <= 26) {
      recordRecentUse(activeKind, entry.id);
      onSelect(activeKind, entry.id, entry.label);
      return;
    }

    const targetLeft = itemCenter - container.clientWidth / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: 'smooth',
    });

    pendingSelectTimerRef.current = window.setTimeout(() => {
      pendingSelectTimerRef.current = null;
      recordRecentUse(activeKind, entry.id);
      onSelect(activeKind, entry.id, entry.label);
    }, 260);
  };

  const handleTriggerAdd = () => {
    if (isFadingToAdd) return;
    if (pendingSelectTimerRef.current !== null) {
      window.clearTimeout(pendingSelectTimerRef.current);
      pendingSelectTimerRef.current = null;
    }

    setIsFadingToAdd(true);
    const openTimer = window.setTimeout(() => {
      onRequestAdd(activeKind);
    }, 90);
    const closeTimer = window.setTimeout(() => {
      onClose();
    }, 250);
    addFadeTimersRef.current.push(openTimer, closeTimer);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: isFadingToAdd ? 0 : 1 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      onClick={() => {
        if (!isFadingToAdd) onClose();
      }}
      style={{
        backgroundColor: 'rgba(255, 255, 255, 0.12)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
      }}
      className={`fixed inset-0 z-[60] flex flex-col items-center justify-between py-6 sm:py-8 ${
        isFadingToAdd ? 'pointer-events-none' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      {/* Top Floating Pill Header (no X here; X is bottom-right) */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: isFadingToAdd ? 0 : 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        onClick={(e) => e.stopPropagation()}
        className="mt-2 flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-white/92 border border-slate-200/80 shadow-lg backdrop-blur-sm"
      >
        <span className="text-xs font-bold tracking-wide text-slate-700">{heading}</span>
        {(hasCurrentSelectionInKind || selectedId) && (
          <button
            type="button"
            onClick={() => {
              onClearSelection();
              onClose();
            }}
            className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 px-2 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 transition-colors cursor-pointer"
          >
            Clear
          </button>
        )}
      </motion.div>

      {/* Single-Row Floating Horizontal Carousel */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full flex-1 flex items-center justify-center overflow-hidden"
      >
        {items.length === 0 ? (
          <div className="px-4 py-2 rounded-full bg-white/90 border border-slate-200/80 shadow-md text-xs font-medium text-slate-600">
            No saved {activeKind}s yet — tap + below to add one
          </div>
        ) : (
          <div
            ref={carouselRef}
            onScroll={handleScroll}
            onWheel={handleWheel}
            style={{
              paddingInline: 'calc(50% - 40px)',
              scrollSnapType: 'x mandatory',
            }}
            className="relative w-full flex items-center gap-4 overflow-x-auto py-14 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
          >
            {items.map((entry, idx) => {
              const isSelected = selectedKind === activeKind && selectedId === entry.id;
              const isCentered = idx === centeredIdx;
              const layoutId = `tag-icon-${activeKind}-${entry.id}`;

              return (
                <div
                  key={entry.id}
                  ref={(el) => {
                    slotRefs.current[idx] = el;
                  }}
                  style={{ scrollSnapAlign: 'center' }}
                  className="w-[80px] shrink-0 flex items-center justify-center"
                >
                  <div
                    ref={(el) => {
                      visualRefs.current[idx] = el;
                    }}
                    className="will-change-transform flex flex-col items-center"
                  >
                    <button
                      type="button"
                      onClick={() => handleItemClick(idx, entry)}
                      className="group flex flex-col items-center gap-2 w-[80px] cursor-pointer focus:outline-none"
                    >
                      <motion.span
                        layoutId={layoutId}
                        transition={TAG_SPRING_TRANSITION}
                        className={`w-14 h-14 rounded-full overflow-hidden flex items-center justify-center bg-white shadow-[0_12px_26px_-6px_rgba(15,23,42,0.32)] transition-shadow ${
                          isSelected
                            ? 'ring-3 ring-[#31b5ff] ring-offset-2 ring-offset-white/60'
                            : isCentered
                              ? 'ring-2 ring-[#31b5ff]/85 group-hover:ring-[#31b5ff]'
                              : 'ring-2 ring-white/90 group-hover:ring-[#31b5ff]'
                        }`}
                      >
                        <TagIconVisual
                          kind={activeKind}
                          app={entry.app}
                          category={entry.category}
                          friend={entry.friend}
                          size="floating"
                        />
                      </motion.span>
                      <span
                        className={`text-[11px] font-semibold leading-tight text-center max-w-[78px] truncate px-2 py-0.5 rounded-full transition-colors ${
                          isSelected
                            ? 'bg-[#31b5ff] text-white shadow-sm'
                            : isCentered
                              ? 'bg-white/95 text-slate-800 shadow-sm border border-slate-200/70'
                              : 'bg-white/85 text-slate-700 shadow-xs'
                        }`}
                        title={entry.label}
                      >
                        {entry.label}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Bottom Spacer matching top header balance */}
      <div className="h-8 shrink-0" />

      {/* Floating Bottom-Right Controls: Smaller X Cancel + Prominent + Add */}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ transition: 'opacity 250ms ease' }}
        className={`fixed bottom-6 right-6 sm:bottom-8 sm:right-8 z-[65] flex items-center gap-3 ${
          isFadingToAdd ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <motion.button
          type="button"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: isFadingToAdd ? 0 : 1, scale: 1 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          whileHover={{ scale: 1.08 }}
          whileTap={{ scale: 0.92 }}
          onClick={onClose}
          aria-label="Cancel and close tag selector"
          title="Close"
          className="w-10 h-10 rounded-full bg-white/95 hover:bg-white border border-slate-200/90 text-slate-600 hover:text-slate-900 shadow-[0_8px_20px_-4px_rgba(15,23,42,0.28)] flex items-center justify-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-slate-300"
        >
          <X className="w-4 h-4 stroke-[2.2]" />
        </motion.button>

        <motion.button
          type="button"
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: isFadingToAdd ? 0 : 1, scale: 1 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          whileHover={{ scale: 1.07 }}
          whileTap={{ scale: 0.93 }}
          onClick={handleTriggerAdd}
          aria-label={addLabel}
          title={addLabel}
          className="w-14 h-14 rounded-full bg-[#31b5ff] hover:bg-[#18A4F5] text-white shadow-[0_14px_28px_-4px_rgba(2,132,199,0.5)] ring-2 ring-white/90 flex items-center justify-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#31b5ff]"
        >
          <Plus className="w-6 h-6 stroke-[2.5]" />
        </motion.button>
      </div>
    </motion.div>
  );
};
