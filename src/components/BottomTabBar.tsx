import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Award, Briefcase, Home, Landmark, User } from 'lucide-react';
import { motion, useMotionValue, useSpring, useTransform, useVelocity } from 'framer-motion';

export type AppTab = 'ledger' | 'finance' | 'home' | 'business' | 'me';

interface BottomTabBarProps {
  activeTab: AppTab;
  isAdmin?: boolean;
  onSelectTab: (tab: AppTab) => void;
}

interface TabItem {
  id: AppTab;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  activeTab,
  isAdmin = false,
  onSelectTab,
}) => {
  const tabs: TabItem[] = useMemo(() => {
    const items: TabItem[] = [{ id: 'ledger', label: 'Cashflow', Icon: Award }];
    if (isAdmin) {
      items.push({ id: 'finance', label: 'Finance', Icon: Landmark });
    }
    items.push({ id: 'home', label: 'Home', Icon: Home });
    if (isAdmin) {
      items.push({ id: 'business', label: 'Business', Icon: Briefcase });
    }
    items.push({ id: 'me', label: 'Me', Icon: User });
    return items;
  }, [isAdmin]);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Partial<Record<AppTab, HTMLButtonElement | null>>>({});
  const hasMeasuredRef = useRef(false);

  const [isDragging, setIsDragging] = useState(false);
  const [hoveredTab, setHoveredTab] = useState<AppTab | null>(null);
  const [isReady, setIsReady] = useState(false);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragStartXRef = useRef<number>(0);
  const didDragMoveRef = useRef<boolean>(false);

  // Smooth spring-driven horizontal glide & droplet elasticity
  const targetX = useMotionValue(0);
  const targetWidth = useMotionValue(0);
  const lensScaleTarget = useMotionValue(1);

  const springX = useSpring(targetX, {
    stiffness: 245,
    damping: 24,
    mass: 0.9,
  });

  const springWidth = useSpring(targetWidth, {
    stiffness: 280,
    damping: 26,
    mass: 0.85,
  });

  const pressScale = useSpring(lensScaleTarget, {
    stiffness: 380,
    damping: 24,
    mass: 0.72,
  });

  // Velocity-coupled liquid droplet stretch & compression during glide
  const rawVelocityX = useVelocity(springX);
  const smoothVelocityX = useSpring(rawVelocityX, {
    stiffness: 200,
    damping: 20,
    mass: 0.5,
  });

  const motionScaleX = useTransform(smoothVelocityX, [-1400, 0, 1400], [1.16, 1, 1.16]);
  const motionScaleY = useTransform(smoothVelocityX, [-1400, 0, 1400], [0.9, 1, 0.9]);

  const combinedScaleX = useTransform([motionScaleX, pressScale], ([vx, ps]: number[]) => vx * ps);
  const combinedScaleY = useTransform([motionScaleY, pressScale], ([vy, ps]: number[]) => vy * ps);

  const syncLensToTab = useCallback(
    (tabId: AppTab, immediate = false) => {
      const btn = buttonRefs.current[tabId];
      const track = trackRef.current;
      if (!btn || !track) return;

      const left = btn.offsetLeft;
      const width = btn.offsetWidth;

      if (immediate) {
        targetX.jump(left);
        springX.jump(left);
        targetWidth.jump(width);
        springWidth.jump(width);
      } else {
        targetX.set(left);
        targetWidth.set(width);
      }
      if (!hasMeasuredRef.current) {
        hasMeasuredRef.current = true;
        setIsReady(true);
      }
    },
    [springWidth, springX, targetWidth, targetX]
  );

  useLayoutEffect(() => {
    syncLensToTab(activeTab, !hasMeasuredRef.current);
  }, [activeTab, isAdmin, syncLensToTab]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      syncLensToTab(activeTab, true);
    });
    ro.observe(track);
    return () => ro.disconnect();
  }, [activeTab, syncLensToTab]);

  const getTabAtClientX = useCallback(
    (clientX: number): AppTab => {
      let closest: AppTab = activeTab;
      let minDist = Infinity;
      for (const tab of tabs) {
        const el = buttonRefs.current[tab.id];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const center = rect.left + rect.width / 2;
        const dist = Math.abs(clientX - center);
        if (dist < minDist) {
          minDist = dist;
          closest = tab.id;
        }
      }
      return closest;
    },
    [activeTab, tabs]
  );

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragPointerIdRef.current = e.pointerId;
    dragStartXRef.current = e.clientX;
    didDragMoveRef.current = false;
    lensScaleTarget.set(1.06);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    const track = trackRef.current;
    if (!track) return;

    const delta = Math.abs(e.clientX - dragStartXRef.current);
    if (delta > 6) {
      if (!didDragMoveRef.current) {
        didDragMoveRef.current = true;
        setIsDragging(true);
        try {
          track.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture is unsupported
        }
      }
      const rect = track.getBoundingClientRect();
      const pillW = targetWidth.get() || rect.width / tabs.length;
      const rawLeft = e.clientX - rect.left - pillW / 2;
      const clampedLeft = Math.max(0, Math.min(rect.width - pillW, rawLeft));
      targetX.set(clampedLeft);
      lensScaleTarget.set(1.09);
      setHoveredTab(getTabAtClientX(e.clientX));
    }
  };

  const finishPointerInteraction = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragPointerIdRef.current !== e.pointerId) return;
    dragPointerIdRef.current = null;
    lensScaleTarget.set(1);

    if (didDragMoveRef.current) {
      didDragMoveRef.current = false;
      setIsDragging(false);
      const chosen = getTabAtClientX(e.clientX);
      setHoveredTab(null);
      if (chosen !== activeTab) {
        onSelectTab(chosen);
      } else {
        syncLensToTab(activeTab, false);
      }
    }
  };

  const effectiveHighlightedTab = isDragging && hoveredTab ? hoveredTab : activeTab;

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 pointer-events-none px-3 sm:px-5 pb-[calc(0.65rem+env(safe-area-inset-bottom))] pt-2">
      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto relative max-w-xl mx-auto rounded-full lg-dock lg-refract-edge p-1.5 transform-gpu will-change-transform select-none touch-none"
      >
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={finishPointerInteraction}
          onPointerCancel={finishPointerInteraction}
          className={`relative z-10 grid items-center gap-1 ${
            isAdmin ? 'grid-cols-5' : 'grid-cols-3'
          }`}
        >
          {/* Layer 1 (z-10): Sliding Liquid Glass Water-Droplet Capsule Body */}
          {isReady && (
            <motion.div
              aria-hidden="true"
              style={{
                x: springX,
                width: springWidth,
                scaleX: combinedScaleX,
                scaleY: combinedScaleY,
              }}
              className="pointer-events-none absolute top-0 bottom-0 left-0 z-10 rounded-full lg-nav-glass-lens will-change-transform"
            />
          )}

          {/* Layer 2 (z-20): Crisp, Undistorted Tab Icons & Labels */}
          {tabs.map(({ id, label, Icon }) => {
            const isActive = effectiveHighlightedTab === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  buttonRefs.current[id] = el;
                }}
                type="button"
                onClick={() => {
                  if (didDragMoveRef.current) return;
                  onSelectTab(id);
                }}
                aria-current={activeTab === id ? 'page' : undefined}
                className={`relative z-20 flex flex-col items-center justify-center gap-0.5 min-h-[50px] px-1 rounded-full transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]/60 ${
                  isActive
                    ? 'text-[#31b5ff] font-semibold scale-[1.03]'
                    : 'text-[#808796] hover:text-[#525866]'
                }`}
              >
                <Icon
                  className={`w-[19px] h-[19px] transition-colors duration-200 ${
                    isActive ? 'text-[#31b5ff]' : 'text-[#808796]'
                  }`}
                  strokeWidth={isActive ? 2.25 : 1.9}
                />
                <span className="text-[11px] leading-none whitespace-nowrap">{label}</span>
              </button>
            );
          })}

          {/* Layer 3 (z-30): Refractive Chromatic Rim & Specular Top Dome Gloss (open center = 100% sharp text) */}
          {isReady && (
            <motion.div
              aria-hidden="true"
              style={{
                x: springX,
                width: springWidth,
                scaleX: combinedScaleX,
                scaleY: combinedScaleY,
              }}
              className="pointer-events-none absolute top-0 bottom-0 left-0 z-30 rounded-full lg-nav-glass-rim will-change-transform"
            />
          )}
        </div>
      </nav>
    </div>
  );
};
