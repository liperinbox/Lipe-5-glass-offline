import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ChevronDown, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import { UserFriend } from '../types/ledger';
import { createTransactionId } from '../utils/parser';
import {
  FUNNY_HUMAN_LOGOS,
  FunnyHumanAvatar,
  getFunnyHumanLogo,
} from '../utils/funnyHumanLogos';

interface FriendModalProps {
  isOpen: boolean;
  editingFriend: UserFriend | null;
  onClose: () => void;
  onSave: (friend: UserFriend) => void;
  onDelete?: (friendId: string) => void;
}

export const FriendModal: React.FC<FriendModalProps> = ({
  isOpen,
  editingFriend,
  onClose,
  onSave,
  onDelete,
}) => {
  const [logoId, setLogoId] = useState<string>(FUNNY_HUMAN_LOGOS[0].id);
  const [name, setName] = useState('');
  const [isFacePickerExpanded, setIsFacePickerExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const scrollRafRef = useRef<number | null>(null);
  const programmaticTargetRef = useRef<{ idx: number; until: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingFriend) {
      setLogoId(getFunnyHumanLogo(editingFriend.logoId).id);
      setName(editingFriend.name);
    } else {
      setLogoId(FUNNY_HUMAN_LOGOS[0].id);
      setName('');
    }
    setIsFacePickerExpanded(false);
    setError(null);
    setConfirmDelete(false);
    programmaticTargetRef.current = null;
  }, [isOpen, editingFriend]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const activeIndex = useMemo(() => {
    const idx = FUNNY_HUMAN_LOGOS.findIndex((item) => item.id === logoId);
    return idx >= 0 ? idx : 0;
  }, [logoId]);

  const scrollToIndex = useCallback((idx: number, smooth = true) => {
    const clamped = Math.max(0, Math.min(FUNNY_HUMAN_LOGOS.length - 1, idx));
    const targetLogo = FUNNY_HUMAN_LOGOS[clamped];
    if (targetLogo) {
      setLogoId(targetLogo.id);
    }

    const container = carouselRef.current;
    const item = itemRefs.current[clamped];
    if (!container || !item) return;

    if (smooth) {
      programmaticTargetRef.current = { idx: clamped, until: Date.now() + 550 };
    } else {
      programmaticTargetRef.current = null;
    }

    const targetLeft = item.offsetLeft + item.offsetWidth / 2 - container.clientWidth / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: smooth ? 'smooth' : 'auto',
    });
  }, []);

  // Snap to currently selected face immediately when carousel expands
  useEffect(() => {
    if (!isOpen || !isFacePickerExpanded) return;
    const raf = window.requestAnimationFrame(() => {
      scrollToIndex(activeIndex, false);
    });
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isFacePickerExpanded]);

  const handleCarouselScroll = () => {
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
    }
    scrollRafRef.current = window.requestAnimationFrame(() => {
      const container = carouselRef.current;
      if (!container) return;

      const viewportCenter = container.scrollLeft + container.clientWidth / 2;
      let closestIdx = activeIndex;
      let closestDist = Infinity;

      itemRefs.current.forEach((el, idx) => {
        if (!el) return;
        const itemCenter = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(itemCenter - viewportCenter);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = idx;
        }
      });

      const programmatic = programmaticTargetRef.current;
      if (programmatic) {
        if (closestIdx === programmatic.idx || Date.now() >= programmatic.until) {
          programmaticTargetRef.current = null;
        } else {
          return;
        }
      }

      const nextLogo = FUNNY_HUMAN_LOGOS[closestIdx];
      if (nextLogo && nextLogo.id !== logoId) {
        setLogoId(nextLogo.id);
      }
    });
  };

  if (!isOpen) return null;

  const activeLogo = getFunnyHumanLogo(logoId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Please enter your friend's name.");
      return;
    }

    const friend: UserFriend = {
      id: editingFriend?.id ?? createTransactionId(),
      name: trimmedName,
      logoId: activeLogo.id,
      color: activeLogo.bg,
      createdAt: editingFriend?.createdAt ?? Date.now(),
    };

    onSave(friend);
    onClose();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="friend-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 id="friend-modal-title" className="font-display text-base font-bold text-gray-600">
            {editingFriend ? 'Edit Friend' : 'Add Friend'}
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* 1. Choose a face (Expandable Horizontal Carousel) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="block text-xs font-semibold text-gray-600">
                1. Choose a face
              </span>
              <span className="text-[11px] font-medium text-[#31b5ff]">
                {activeLogo.label}
              </span>
            </div>

            {/* Clickable Trigger Preview Card */}
            <button
              type="button"
              aria-expanded={isFacePickerExpanded}
              aria-controls="friend-face-carousel"
              onClick={() => setIsFacePickerExpanded((prev) => !prev)}
              className="w-full flex items-center justify-between gap-3 rounded-xl bg-[#F0F9FF] hover:bg-[#E0F4FF]/80 border border-[#C9ECFF] p-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FunnyHumanAvatar logoId={activeLogo.id} className="w-12 h-12 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-gray-600 truncate">
                    {name.trim() || "Friend's Name"}
                  </p>
                  <p className="text-xs font-medium text-[#0284C7] truncate">
                    {activeLogo.label}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#31b5ff] shrink-0">
                <span>{isFacePickerExpanded ? 'Done' : 'Change'}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isFacePickerExpanded ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            {/* Expandable Horizontal Snap-Scrolling Carousel */}
            <AnimatePresence initial={false}>
              {isFacePickerExpanded && (
                <motion.div
                  id="friend-face-carousel"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="relative rounded-xl bg-slate-50 border border-slate-200 py-2">
                    <button
                      type="button"
                      aria-label="Previous face"
                      disabled={activeIndex === 0}
                      onClick={() => scrollToIndex(activeIndex - 1)}
                      className="hidden sm:flex absolute left-2 top-1/2 -translate-y-5 z-10 w-8 h-8 rounded-full bg-white/95 border border-slate-200 shadow-xs items-center justify-center text-[#31b5ff] hover:text-[#18A4F5] hover:border-[#31b5ff] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <div
                      ref={carouselRef}
                      onScroll={handleCarouselScroll}
                      onPointerDown={() => {
                        programmaticTargetRef.current = null;
                      }}
                      onWheel={() => {
                        programmaticTargetRef.current = null;
                      }}
                      onTouchStart={() => {
                        programmaticTargetRef.current = null;
                      }}
                      role="radiogroup"
                      aria-label="50 funny human faces carousel"
                      className="w-full overflow-x-auto snap-x snap-mandatory no-scrollbar flex items-start gap-3 py-3 px-2"
                    >
                      {/* Leading spacer so first face snaps dead-center */}
                      <div
                        className="shrink-0 w-[calc(50%-48px)] sm:w-[calc(50%-56px)]"
                        aria-hidden="true"
                      />

                      {FUNNY_HUMAN_LOGOS.map((item, idx) => {
                        const isCentered = idx === activeIndex;

                        return (
                          <button
                            key={item.id}
                            ref={(el) => {
                              itemRefs.current[idx] = el;
                            }}
                            type="button"
                            role="radio"
                            aria-checked={isCentered}
                            aria-label={item.label}
                            onClick={() => scrollToIndex(idx)}
                            className={`snap-center shrink-0 w-24 sm:w-28 flex flex-col items-center justify-start gap-2.5 py-1.5 cursor-pointer transition-all duration-200 focus-visible:outline-none ${
                              isCentered ? 'opacity-100 scale-110' : 'opacity-60 scale-90'
                            }`}
                          >
                            <span
                              className={`rounded-2xl transition-all duration-200 ${
                                isCentered
                                  ? 'ring-3 ring-[#31b5ff]/45 shadow-[0_8px_24px_rgba(49,181,255,0.22)]'
                                  : ''
                              }`}
                            >
                              <FunnyHumanAvatar
                                logoId={item.id}
                                className="w-16 h-16 sm:w-[72px] sm:h-[72px]"
                              />
                            </span>

                            <span
                              aria-hidden={!isCentered}
                              className={`text-xs font-bold text-gray-600 text-center whitespace-nowrap transition-opacity duration-200 min-h-[18px] ${
                                isCentered
                                  ? 'opacity-100'
                                  : 'opacity-0 pointer-events-none select-none'
                              }`}
                            >
                              {item.label}
                            </span>
                          </button>
                        );
                      })}

                      {/* Trailing spacer so last face snaps dead-center */}
                      <div
                        className="shrink-0 w-[calc(50%-48px)] sm:w-[calc(50%-56px)]"
                        aria-hidden="true"
                      />
                    </div>

                    <button
                      type="button"
                      aria-label="Next face"
                      disabled={activeIndex === FUNNY_HUMAN_LOGOS.length - 1}
                      onClick={() => scrollToIndex(activeIndex + 1)}
                      className="hidden sm:flex absolute right-2 top-1/2 -translate-y-5 z-10 w-8 h-8 rounded-full bg-white/95 border border-slate-200 shadow-xs items-center justify-center text-[#31b5ff] hover:text-[#18A4F5] hover:border-[#31b5ff] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 2. Friend's Name */}
          <div>
            <label
              htmlFor="friend-name"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              2. Friend&apos;s Name
            </label>
            <input
              id="friend-name"
              type="text"
              placeholder="Enter friend's name..."
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {editingFriend && onDelete && confirmDelete ? (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 space-y-3">
              <p className="text-xs font-semibold text-gray-600">
                Are you sure you want to delete &ldquo;{editingFriend.name}&rdquo;?
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-4 py-2 min-h-[40px] rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(editingFriend.id);
                    setConfirmDelete(false);
                    onClose();
                  }}
                  className="px-4 py-2 min-h-[40px] rounded-xl bg-[#ff0000] hover:bg-red-700 text-xs font-semibold text-white transition-colors cursor-pointer"
                >
                  Yes
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="submit"
                className="px-6 py-3 min-h-[44px] rounded-full lg-btn-primary font-semibold text-sm cursor-pointer"
              >
                Save friend
              </button>

              {editingFriend && onDelete && (
                <button
                  type="button"
                  aria-label={`Delete ${editingFriend.name}`}
                  title="Delete friend"
                  onClick={() => setConfirmDelete(true)}
                  className="w-11 h-11 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[#ff0000] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </form>
      </motion.div>
    </motion.div>
  );
};
