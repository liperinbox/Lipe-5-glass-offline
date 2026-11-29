import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ChevronDown, ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import { UserCategory } from '../types/ledger';
import { createTransactionId } from '../utils/parser';
import {
  ESSENTIAL_CATEGORIES,
  SKYBLUE_THEME_COLOR,
  getEssentialById,
  matchEssentialByName,
} from '../utils/categoryEssentials';

interface CategoryModalProps {
  isOpen: boolean;
  editingCategory: UserCategory | null;
  onClose: () => void;
  onSave: (category: UserCategory) => void;
  onDelete?: (categoryId: string) => void;
}

export const CategoryModal: React.FC<CategoryModalProps> = ({
  isOpen,
  editingCategory,
  onClose,
  onSave,
  onDelete,
}) => {
  const [selectedEssentialId, setSelectedEssentialId] = useState<string>('food');
  const [name, setName] = useState('Food');
  const [description, setDescription] = useState('');
  const [iconId, setIconId] = useState<string>('food');
  const [logoManuallyChosen, setLogoManuallyChosen] = useState(false);
  const [isLogoPickerExpanded, setIsLogoPickerExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const scrollRafRef = useRef<number | null>(null);
  const programmaticTargetRef = useRef<{ idx: number; until: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingCategory) {
      const matchedByIcon = getEssentialById(editingCategory.iconId);
      const matchedByName = matchEssentialByName(editingCategory.name);
      const exactNameEssential = ESSENTIAL_CATEGORIES.find(
        (item) => item.label.toLowerCase() === editingCategory.name.trim().toLowerCase()
      );
      setSelectedEssentialId(exactNameEssential ? exactNameEssential.id : 'custom');
      setName(editingCategory.name);
      setDescription(editingCategory.description ?? '');
      setIconId(matchedByIcon?.id ?? matchedByName?.id ?? ESSENTIAL_CATEGORIES[0].id);
      setLogoManuallyChosen(Boolean(editingCategory.iconId));
    } else {
      const initial = ESSENTIAL_CATEGORIES[0];
      setSelectedEssentialId(initial.id);
      setName(initial.label);
      setDescription('');
      setIconId(initial.id);
      setLogoManuallyChosen(false);
    }
    setIsLogoPickerExpanded(false);
    setError(null);
    setConfirmDelete(false);
    programmaticTargetRef.current = null;
  }, [isOpen, editingCategory]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const activeIndex = useMemo(() => {
    const idx = ESSENTIAL_CATEGORIES.findIndex((item) => item.id === iconId);
    return idx >= 0 ? idx : 0;
  }, [iconId]);

  const scrollToIndex = useCallback((idx: number, smooth = true) => {
    const clamped = Math.max(0, Math.min(ESSENTIAL_CATEGORIES.length - 1, idx));
    const targetItem = ESSENTIAL_CATEGORIES[clamped];
    if (targetItem) {
      setIconId(targetItem.id);
      setLogoManuallyChosen(true);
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

  // Snap to currently selected category logo immediately when carousel expands
  useEffect(() => {
    if (!isOpen || !isLogoPickerExpanded) return;
    const raf = window.requestAnimationFrame(() => {
      const container = carouselRef.current;
      const item = itemRefs.current[activeIndex];
      if (!container || !item) return;
      programmaticTargetRef.current = null;
      const targetLeft = item.offsetLeft + item.offsetWidth / 2 - container.clientWidth / 2;
      container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isLogoPickerExpanded]);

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

      const nextItem = ESSENTIAL_CATEGORIES[closestIdx];
      if (nextItem && nextItem.id !== iconId) {
        setIconId(nextItem.id);
        setLogoManuallyChosen(true);
      }
    });
  };

  if (!isOpen) return null;

  const handleEssentialSelect = (value: string) => {
    setSelectedEssentialId(value);
    setError(null);

    if (value === 'custom') {
      if (ESSENTIAL_CATEGORIES.some((item) => item.label === name)) {
        setName('');
      }
      return;
    }

    const chosen = getEssentialById(value);
    if (chosen) {
      setName(chosen.label);
      setIconId(chosen.id);
      setLogoManuallyChosen(false);
      if (isLogoPickerExpanded) {
        const chosenIdx = ESSENTIAL_CATEGORIES.findIndex((item) => item.id === chosen.id);
        if (chosenIdx >= 0) {
          const container = carouselRef.current;
          const item = itemRefs.current[chosenIdx];
          if (container && item) {
            programmaticTargetRef.current = { idx: chosenIdx, until: Date.now() + 550 };
            const targetLeft = item.offsetLeft + item.offsetWidth / 2 - container.clientWidth / 2;
            container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
          }
        }
      }
    }
  };

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    setError(null);

    const exact = ESSENTIAL_CATEGORIES.find(
      (item) => item.label.toLowerCase() === nextName.trim().toLowerCase()
    );
    setSelectedEssentialId(exact ? exact.id : 'custom');

    if (!logoManuallyChosen) {
      const matched = matchEssentialByName(nextName);
      if (matched) {
        setIconId(matched.id);
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please choose or enter a category name.');
      return;
    }

    const resolvedIconId =
      getEssentialById(iconId)?.id ??
      matchEssentialByName(trimmedName)?.id ??
      ESSENTIAL_CATEGORIES[0].id;
    const trimmedDescription = description.trim();

    const category: UserCategory = {
      id: editingCategory?.id ?? createTransactionId(),
      name: trimmedName,
      ...(trimmedDescription ? { description: trimmedDescription } : {}),
      color: SKYBLUE_THEME_COLOR,
      iconId: resolvedIconId,
      createdAt: editingCategory?.createdAt ?? Date.now(),
    };

    onSave(category);
    onClose();
  };

  const activeEssential = getEssentialById(iconId) ?? ESSENTIAL_CATEGORIES[0];
  const ActiveIcon = activeEssential.icon;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="category-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <h2 id="category-modal-title" className="font-display text-base font-bold text-gray-600">
            {editingCategory ? 'Edit Category' : 'Add Category'}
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
          {/* 1. Category (30 Essentials) */}
          <div className="space-y-2.5">
            <label
              htmlFor="category-essential-select"
              className="block text-xs font-semibold text-slate-700"
            >
              1. Category (30 Essentials)
            </label>
            <select
              id="category-essential-select"
              value={selectedEssentialId}
              onChange={(e) => handleEssentialSelect(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-gray-600 focus:outline-none focus:border-[#31b5ff]"
            >
              {ESSENTIAL_CATEGORIES.map((item, idx) => (
                <option key={item.id} value={item.id}>
                  {idx + 1}. {item.label}
                </option>
              ))}
              <option value="custom">Custom category name...</option>
            </select>

            <div>
              <label
                htmlFor="category-name"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Category label (editable)
              </label>
              <input
                id="category-name"
                type="text"
                placeholder="e.g. Food, Electricity, Rent, Bills"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
              />
            </div>

            <div>
              <label
                htmlFor="category-description"
                className="block text-[11px] font-medium text-slate-500 mb-1"
              >
                Category description
              </label>
              <input
                id="category-description"
                type="text"
                placeholder="Category description..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full h-10 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
              />
            </div>
          </div>

          {/* 2. Skyblue Theme Logo Picker (Expandable Horizontal Carousel) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="block text-xs font-semibold text-gray-600">
                2. Category Logo (Skyblue Theme)
              </span>
              <span className="text-[11px] font-medium text-[#31b5ff]">
                {activeEssential.label}
              </span>
            </div>

            {/* Clickable Trigger Preview Card */}
            <button
              type="button"
              aria-expanded={isLogoPickerExpanded}
              aria-controls="category-logo-carousel"
              onClick={() => setIsLogoPickerExpanded((prev) => !prev)}
              className="w-full flex items-center justify-between gap-3 rounded-xl bg-[#F0F9FF] hover:bg-[#E0F4FF]/80 border border-[#C9ECFF] p-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-[#31b5ff] text-white shadow-xs flex items-center justify-center shrink-0">
                  <ActiveIcon className="w-6 h-6" strokeWidth={2.2} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-gray-600 truncate">
                    {name.trim() || activeEssential.label}
                  </p>
                  <p className="text-xs font-medium text-[#0284C7] truncate">
                    {description.trim() || `${activeEssential.label} skyblue icon`}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#31b5ff] shrink-0">
                <span>{isLogoPickerExpanded ? 'Done' : 'Change'}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform duration-200 ${
                    isLogoPickerExpanded ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            {/* Expandable Horizontal Snap-Scrolling Category Logo Carousel */}
            <AnimatePresence initial={false}>
              {isLogoPickerExpanded && (
                <motion.div
                  id="category-logo-carousel"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="relative rounded-xl bg-slate-50 border border-slate-200 py-2">
                    <button
                      type="button"
                      aria-label="Previous category logo"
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
                      aria-label="30 essential category skyblue logos carousel"
                      className="w-full overflow-x-auto snap-x snap-mandatory no-scrollbar flex items-start gap-3 py-3 px-2"
                    >
                      {/* Leading spacer so first logo snaps dead-center */}
                      <div
                        className="shrink-0 w-[calc(50%-48px)] sm:w-[calc(50%-56px)]"
                        aria-hidden="true"
                      />

                      {ESSENTIAL_CATEGORIES.map((item, idx) => {
                        const Icon = item.icon;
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
                              className={`w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl flex items-center justify-center transition-all duration-200 ${
                                isCentered
                                  ? 'bg-[#31b5ff] text-white ring-3 ring-[#31b5ff]/35 shadow-[0_8px_24px_rgba(49,181,255,0.28)]'
                                  : 'bg-[#EBF7FF] border border-[#CFEBFB] text-[#31b5ff]'
                              }`}
                            >
                              <Icon className="w-7 h-7 sm:w-8 sm:h-8" strokeWidth={2.1} />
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

                      {/* Trailing spacer so last logo snaps dead-center */}
                      <div
                        className="shrink-0 w-[calc(50%-48px)] sm:w-[calc(50%-56px)]"
                        aria-hidden="true"
                      />
                    </div>

                    <button
                      type="button"
                      aria-label="Next category logo"
                      disabled={activeIndex === ESSENTIAL_CATEGORIES.length - 1}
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

          {error && (
            <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {editingCategory && onDelete && confirmDelete ? (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 space-y-3">
              <p className="text-xs font-semibold text-gray-600">
                Are you sure you want to delete &ldquo;{editingCategory.name}&rdquo;?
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
                    onDelete(editingCategory.id);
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
                Save category
              </button>

              {editingCategory && onDelete && (
                <button
                  type="button"
                  aria-label={`Delete ${editingCategory.name}`}
                  title="Delete category"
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
