import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { UserFriend } from '../types/ledger';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { recordRecentUse, useSortedByRecentUse } from '../utils/recentUsage';

interface FinanceFriendsCarouselProps {
  friends: UserFriend[];
  onSelectFriend: (friend: UserFriend) => void;
  onAddFriend: () => void;
  hideHeader?: boolean;
}

/**
 * Compact single-lane horizontal Friends strip placed below All Cards Timeline.
 * - Center friend icon is 100% opaque and full scale.
 * - Side friend icons smoothly fade and soften toward the left/right edges.
 * - Clicking any friend centers it smoothly and opens the "Borrow Money" modal.
 */
export const FinanceFriendsCarousel: React.FC<FinanceFriendsCarouselProps> = ({
  friends,
  onSelectFriend,
  onAddFriend,
  hideHeader = false,
}) => {
  const sortedFriends = useSortedByRecentUse(friends, 'friend');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const rafRef = useRef<number | null>(null);
  const [centerIndex, setCenterIndex] = useState(0);
  const [itemStyles, setItemStyles] = useState<Array<{ opacity: number; scale: number }>>([]);

  const updateVisualFocus = useCallback(() => {
    const container = scrollRef.current;
    if (!container || sortedFriends.length === 0) return;

    const containerRect = container.getBoundingClientRect();
    const centerX = containerRect.left + containerRect.width / 2;
    const maxDist = Math.max(120, containerRect.width * 0.44);

    let closestIdx = 0;
    let closestDist = Number.POSITIVE_INFINITY;
    const nextStyles: Array<{ opacity: number; scale: number }> = [];

    for (let i = 0; i < sortedFriends.length; i += 1) {
      const el = itemRefs.current[i];
      if (!el) {
        nextStyles.push({ opacity: i === 0 ? 1 : 0.45, scale: i === 0 ? 1 : 0.86 });
        continue;
      }
      const rect = el.getBoundingClientRect();
      const elCenter = rect.left + rect.width / 2;
      const dist = Math.abs(elCenter - centerX);
      if (dist < closestDist) {
        closestDist = dist;
        closestIdx = i;
      }
      const norm = Math.min(1, dist / maxDist);
      // Smooth quadratic falloff: 1.0 at exact center -> 0.28 at outer edges
      const opacity = Number((1 - norm * norm * 0.72).toFixed(3));
      const scale = Number((1 - norm * 0.16).toFixed(3));
      nextStyles.push({ opacity, scale });
    }

    setCenterIndex(closestIdx);
    setItemStyles(nextStyles);
  }, [sortedFriends.length]);

  useEffect(() => {
    // Center the most recently used friend (index 0) initially
    const container = scrollRef.current;
    if (!container || sortedFriends.length === 0) return;

    const initialIdx = 0;
    const targetEl = itemRefs.current[initialIdx];
    if (targetEl) {
      const scrollLeft =
        targetEl.offsetLeft - container.clientWidth / 2 + targetEl.clientWidth / 2;
      container.scrollLeft = Math.max(0, scrollLeft);
    }

    const frame = window.requestAnimationFrame(updateVisualFocus);
    const onResize = () => updateVisualFocus();
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
    };
  }, [sortedFriends.length, updateVisualFocus]);

  const handleScroll = () => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      updateVisualFocus();
    });
  };

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleFriendClick = (friend: UserFriend, idx: number) => {
    recordRecentUse('friend', friend.id);
    const container = scrollRef.current;
    const el = itemRefs.current[idx];
    if (container && el) {
      const targetLeft = el.offsetLeft - container.clientWidth / 2 + el.clientWidth / 2;
      container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
    onSelectFriend(friend);
  };

  return (
    <section aria-label="Friends borrow money" className="space-y-2">
      {!hideHeader && (
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-[#31b5ff] shrink-0" />
            <h2 className="text-base font-semibold tracking-[-0.02em] text-[#525866] truncate">
              Friends
            </h2>
            {friends.length > 0 && (
              <span className="text-xs font-medium text-[#808796] truncate">
                · Tap to borrow money
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onAddFriend}
            className="inline-flex items-center gap-1 px-3.5 min-h-[40px] rounded-[14px] lg-btn-secondary text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
            Add friend
          </button>
        </div>
      )}

      {friends.length === 0 ? (
        <div className="rounded-2xl lg-card border-dashed py-5 px-4 text-center">
          <p className="text-sm font-semibold text-[#525866]">No friends added yet</p>
          <p className="mt-1 text-xs text-[#808796]">
            Add a friend to record cash loans, interest, and due dates directly to your bank.
          </p>
          <button
            type="button"
            onClick={onAddFriend}
            className="mt-3.5 inline-flex items-center gap-1.5 px-6 py-3 min-h-[44px] rounded-full lg-btn-primary text-sm font-semibold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add first friend
          </button>
        </div>
      ) : (
        <div className="relative rounded-[24px] lg-card overflow-hidden py-2.5">
          {/* Soft Left & Right Side Edge Fade Masks */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-14 sm:w-20 z-10 bg-gradient-to-r from-white/90 via-white/60 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-14 sm:w-20 z-10 bg-gradient-to-l from-white/90 via-white/60 to-transparent"
          />

          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className="flex items-center gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth px-[calc(50%-28px)] py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {sortedFriends.map((friend, idx) => {
              const visual = itemStyles[idx] ?? {
                opacity: idx === centerIndex ? 1 : 0.45,
                scale: idx === centerIndex ? 1 : 0.86,
              };
              const isCentered = idx === centerIndex;

              return (
                <button
                  key={friend.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={() => handleFriendClick(friend, idx)}
                  aria-label={`Borrow money from ${friend.name}`}
                  title={`Borrow money from ${friend.name}`}
                  style={{
                    opacity: visual.opacity,
                    transform: `scale(${visual.scale})`,
                  }}
                  className="snap-center shrink-0 w-14 flex flex-col items-center gap-1 focus:outline-none group cursor-pointer transition-[transform,opacity] duration-150 ease-out"
                >
                  <span
                    className={`w-10 h-10 rounded-xl flex items-center justify-center overflow-hidden transition-shadow ${
                      isCentered
                        ? 'ring-2 ring-[#31b5ff] ring-offset-2 ring-offset-white shadow-[0_4px_14px_rgba(49,181,255,0.25)]'
                        : 'ring-1 ring-[rgba(130,138,152,0.16)] group-hover:ring-[#31b5ff]/60'
                    }`}
                  >
                    <FunnyHumanAvatar logoId={friend.logoId} className="w-10 h-10" />
                  </span>
                  <span
                    className={`w-full text-center text-[11px] leading-tight truncate transition-colors ${
                      isCentered
                        ? 'font-semibold text-[#525866]'
                        : 'font-medium text-[#808796] group-hover:text-[#525866]'
                    }`}
                  >
                    {friend.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
