import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Palette,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AppAccountKind, UserApp } from '../types/ledger';
import { parseNumericInput } from '../utils/currency';
import { createTransactionId } from '../utils/parser';
import {
  PhAppPreset,
  PhOfficialLogo,
  UserAppLogo,
  getPhAppPreset,
  getPhAppsByKind,
  isLightHexColor,
} from '../utils/phAppsCatalog';

export { isLightHexColor };

interface AppAccountModalProps {
  isOpen: boolean;
  editingApp: UserApp | null;
  defaultKind?: AppAccountKind;
  lockKind?: boolean;
  onClose: () => void;
  onSave: (app: UserApp) => void;
  onDelete?: (appId: string) => void;
}

type AppPickMode = 'catalog' | 'custom';

const PRESET_COLORS = [
  '#31b5ff', // Sky Blue
  '#0EA5E9', // Ocean
  '#10B981', // Emerald
  '#6366F1', // Indigo
  '#8B5CF6', // Violet
  '#EC4899', // Pink
  '#F59E0B', // Amber
  '#ff0000', // Red
  '#0F172A', // Slate
];

export const AppAccountModal: React.FC<AppAccountModalProps> = ({
  isOpen,
  editingApp,
  defaultKind = 'savings',
  lockKind = false,
  onClose,
  onSave,
  onDelete,
}) => {
  const [kind, setKind] = useState<AppAccountKind>(defaultKind);
  const [pickMode, setPickMode] = useState<AppPickMode>('catalog');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [isAppPickerExpanded, setIsAppPickerExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState('#31b5ff');
  const [creditLimit, setCreditLimit] = useState('');
  const [statementDay, setStatementDay] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const scrollRafRef = useRef<number | null>(null);
  const programmaticTargetRef = useRef<{ idx: number; until: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingApp) {
      const matchedPreset = getPhAppPreset(editingApp.presetId);
      setKind(editingApp.kind);
      setName(editingApp.name);
      setColor(editingApp.color);
      setSearchQuery('');
      if (matchedPreset && matchedPreset.kind === editingApp.kind) {
        setPickMode('catalog');
        setSelectedPresetId(matchedPreset.id);
      } else {
        setPickMode('custom');
        setSelectedPresetId('');
      }
      setCreditLimit(
        editingApp.kind === 'debt' && editingApp.creditLimit !== undefined
          ? String(editingApp.creditLimit)
          : ''
      );
      setStatementDay(
        editingApp.kind === 'debt' && editingApp.statementDay !== undefined
          ? String(editingApp.statementDay)
          : ''
      );
      setDueDay(
        editingApp.kind === 'debt' && editingApp.dueDay !== undefined
          ? String(editingApp.dueDay)
          : ''
      );
    } else {
      const list = getPhAppsByKind(defaultKind);
      const topDefault = list[0];
      setKind(defaultKind);
      setPickMode('catalog');
      setSelectedPresetId(topDefault.id);
      setSearchQuery('');
      setName('');
      setColor(topDefault.color);
      setCreditLimit('');
      setStatementDay('');
      setDueDay('');
    }
    setIsAppPickerExpanded(false);
    setError(null);
    setConfirmDelete(false);
    programmaticTargetRef.current = null;
  }, [isOpen, editingApp, defaultKind]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const catalogList = useMemo(() => getPhAppsByKind(kind), [kind]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return catalogList;
    return catalogList.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.shortTag.toLowerCase().includes(q)
    );
  }, [catalogList, searchQuery]);

  const selectedPreset: PhAppPreset | undefined = useMemo(
    () =>
      pickMode === 'catalog'
        ? catalogList.find((item) => item.id === selectedPresetId) ?? catalogList[0]
        : undefined,
    [pickMode, catalogList, selectedPresetId]
  );

  const activeIndex = useMemo(() => {
    if (filteredCatalog.length === 0) return 0;
    const idx = filteredCatalog.findIndex((item) => item.id === selectedPresetId);
    return idx >= 0 ? idx : 0;
  }, [filteredCatalog, selectedPresetId]);

  const handleSelectPreset = useCallback((preset: PhAppPreset) => {
    setPickMode('catalog');
    setSelectedPresetId(preset.id);
    setColor(preset.color);
    setError(null);
  }, []);

  const scrollToIndex = useCallback(
    (idx: number, smooth = true) => {
      if (filteredCatalog.length === 0) return;
      const clamped = Math.max(0, Math.min(filteredCatalog.length - 1, idx));
      const targetPreset = filteredCatalog[clamped];
      if (targetPreset) {
        handleSelectPreset(targetPreset);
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
    },
    [filteredCatalog, handleSelectPreset]
  );

  // Snap to active preset immediately when expanded or when search/kind updates
  useEffect(() => {
    if (!isOpen || pickMode !== 'catalog' || !isAppPickerExpanded) return;
    if (filteredCatalog.length === 0) return;

    const matchIdx = filteredCatalog.findIndex((item) => item.id === selectedPresetId);
    if (matchIdx === -1 && searchQuery.trim() !== '') {
      handleSelectPreset(filteredCatalog[0]);
    }

    const targetIdx = matchIdx >= 0 ? matchIdx : 0;
    const raf = window.requestAnimationFrame(() => {
      const container = carouselRef.current;
      const item = itemRefs.current[targetIdx];
      if (!container || !item) return;
      programmaticTargetRef.current = null;
      const targetLeft = item.offsetLeft + item.offsetWidth / 2 - container.clientWidth / 2;
      container.scrollTo({ left: Math.max(0, targetLeft), behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, pickMode, isAppPickerExpanded, kind, searchQuery, filteredCatalog.length]);

  const handleCarouselScroll = () => {
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
    }
    scrollRafRef.current = window.requestAnimationFrame(() => {
      const container = carouselRef.current;
      if (!container || filteredCatalog.length === 0) return;

      const viewportCenter = container.scrollLeft + container.clientWidth / 2;
      let closestIdx = activeIndex;
      let closestDist = Infinity;

      for (let idx = 0; idx < filteredCatalog.length; idx++) {
        const el = itemRefs.current[idx];
        if (!el) continue;
        const itemCenter = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(itemCenter - viewportCenter);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = idx;
        }
      }

      const programmatic = programmaticTargetRef.current;
      if (programmatic) {
        if (closestIdx === programmatic.idx || Date.now() >= programmatic.until) {
          programmaticTargetRef.current = null;
        } else {
          return;
        }
      }

      const nextPreset = filteredCatalog[closestIdx];
      if (nextPreset && nextPreset.id !== selectedPresetId) {
        handleSelectPreset(nextPreset);
      }
    });
  };

  if (!isOpen) return null;

  const handleKindChange = (nextKind: AppAccountKind) => {
    setKind(nextKind);
    setSearchQuery('');
    setError(null);
    if (pickMode === 'catalog') {
      const nextTop = getPhAppsByKind(nextKind)[0];
      setSelectedPresetId(nextTop.id);
      setColor(nextTop.color);
    }
  };

  const handleSwitchMode = (mode: AppPickMode) => {
    setPickMode(mode);
    setError(null);
    if (mode === 'catalog') {
      const current = catalogList.find((item) => item.id === selectedPresetId) ?? catalogList[0];
      setSelectedPresetId(current.id);
      setColor(current.color);
    } else {
      setIsAppPickerExpanded(false);
      setSelectedPresetId('');
      if (editingApp && !editingApp.presetId) {
        setColor(editingApp.color);
      } else if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
        setColor('#31b5ff');
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedName = name.trim();
    if (!resolvedName) {
      setError('Please enter a name for this account or app.');
      return;
    }

    let parsedLimit: number | undefined;
    let parsedStatementDay: number | undefined;
    let parsedDueDay: number | undefined;

    if (kind === 'debt') {
      const val = parseNumericInput(creditLimit);
      if (!creditLimit.trim() || !Number.isFinite(val) || val < 0) {
        setError('Please enter a valid credit limit amount.');
        return;
      }
      parsedLimit = val;

      if (statementDay.trim()) {
        const sd = Number(statementDay);
        if (!Number.isInteger(sd) || sd < 1 || sd > 31) {
          setError('Statement date day must be between 1 and 31.');
          return;
        }
        parsedStatementDay = sd;
      }

      if (dueDay.trim()) {
        const dd = Number(dueDay);
        if (!Number.isInteger(dd) || dd < 1 || dd > 31) {
          setError('Due day must be between 1 and 31.');
          return;
        }
        parsedDueDay = dd;
      }
    }

    const resolvedColor =
      pickMode === 'catalog' && selectedPreset
        ? selectedPreset.color
        : /^#[0-9a-fA-F]{6}$/.test(color)
          ? color
          : '#31b5ff';

    const app: UserApp = {
      id: editingApp?.id ?? createTransactionId(),
      kind,
      name: resolvedName,
      color: resolvedColor,
      ...(pickMode === 'catalog' && selectedPreset
        ? { presetId: selectedPreset.id }
        : {}),
      ...(kind === 'debt'
        ? {
            creditLimit: parsedLimit,
            ...(parsedStatementDay !== undefined ? { statementDay: parsedStatementDay } : {}),
            ...(parsedDueDay !== undefined ? { dueDay: parsedDueDay } : {}),
          }
        : {}),
      createdAt: editingApp?.createdAt ?? Date.now(),
    };

    onSave(app);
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
      aria-labelledby="app-modal-title"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <h2 id="app-modal-title" className="font-display text-base font-bold text-gray-600">
            {lockKind && defaultKind === 'savings'
              ? editingApp
                ? 'Edit Savings Account'
                : 'Add Savings Account'
              : editingApp
                ? 'Edit App'
                : 'Add App'}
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
          {/* 1. Drop-down: Savings or Debt */}
          {!lockKind && (
            <div>
              <label
                htmlFor="app-kind"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Type
              </label>
              <select
                id="app-kind"
                value={kind}
                onChange={(e) => handleKindChange(e.target.value as AppAccountKind)}
                className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-gray-600 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
              >
                <option value="savings">Savings</option>
                <option value="debt">Debt</option>
              </select>
            </div>
          )}

          {/* Account / App Name (always customizable) */}
          <div>
            <label
              htmlFor="app-name"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {kind === 'savings' ? 'Bank / Savings Account Name' : 'Loan / Credit App Name'}
            </label>
            <input
              id="app-name"
              type="text"
              maxLength={100}
              placeholder={
                kind === 'savings'
                  ? 'e.g. Main Savings, Daily Wallet, Emergency Fund'
                  : 'e.g. Personal Loan, Installment Line, Credit App'
              }
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
            />
          </div>

          {/* Mode Toggle: Choose Logo vs Color & Initials */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
            <button
              type="button"
              onClick={() => handleSwitchMode('catalog')}
              className={`h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                pickMode === 'catalog'
                  ? 'bg-[#E0F4FF] text-[#0369A1] shadow-xs'
                  : 'text-slate-600 hover:text-gray-700'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Choose Logo</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('custom')}
              className={`h-9 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                pickMode === 'custom'
                  ? 'bg-[#E0F4FF] text-[#0369A1] shadow-xs'
                  : 'text-slate-600 hover:text-gray-700'
              }`}
            >
              <Palette className="w-3.5 h-3.5 shrink-0" />
              <span>Color &amp; Initials</span>
            </button>
          </div>

          {pickMode === 'catalog' ? (
            <div className="space-y-3">
              {/* Click-to-Expand Selected Logo Preview Card */}
              {selectedPreset && (
                <button
                  type="button"
                  aria-expanded={isAppPickerExpanded}
                  aria-controls="app-catalog-carousel"
                  onClick={() => setIsAppPickerExpanded((prev) => !prev)}
                  className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-[#E0F4FF]/50 hover:bg-[#E0F4FF]/80 border border-[#31b5ff]/40 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <PhOfficialLogo
                      preset={selectedPreset}
                      className="w-12 h-12 shrink-0 rounded-2xl shadow-xs"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-gray-600 truncate">
                        {name.trim() || selectedPreset.name}
                      </span>
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 truncate">
                        <span className="truncate">
                          {selectedPreset.name} · {selectedPreset.shortTag}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#31b5ff] shrink-0">
                    <span>{isAppPickerExpanded ? 'Done' : 'Change Logo'}</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${
                        isAppPickerExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </span>
                </button>
              )}

              {/* Expandable Search + Horizontal Snap-Scrolling Logo Carousel */}
              <AnimatePresence initial={false}>
                {isAppPickerExpanded && (
                  <motion.div
                    id="app-catalog-carousel"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-2.5 pt-0.5">
                      {/* Search logo styles */}
                      <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search logo styles (e.g. cyan, wave, shield)..."
                          className="w-full h-10 pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                        />
                      </div>

                      {/* Horizontal Snap-Scrolling Logo Carousel */}
                      <div className="relative rounded-xl border border-slate-200 bg-slate-50/70 py-2">
                        {filteredCatalog.length === 0 ? (
                          <div className="py-6 px-3 text-center space-y-2">
                            <p className="text-xs text-slate-500">
                              No matching logo style found.
                            </p>
                            <button
                              type="button"
                              onClick={() => handleSwitchMode('custom')}
                              className="text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
                            >
                              Use Color &amp; Initials instead
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              aria-label="Previous logo"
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
                              aria-label="App logo styles carousel"
                              className="w-full overflow-x-auto snap-x snap-mandatory no-scrollbar flex items-start gap-3 py-3 px-2"
                            >
                              {/* Leading spacer so first logo snaps dead-center */}
                              <div
                                className="shrink-0 w-[calc(50%-48px)] sm:w-[calc(50%-56px)]"
                                aria-hidden="true"
                              />

                              {filteredCatalog.map((preset, idx) => {
                                const isCentered = idx === activeIndex;

                                return (
                                  <button
                                    key={preset.id}
                                    ref={(el) => {
                                      itemRefs.current[idx] = el;
                                    }}
                                    type="button"
                                    role="radio"
                                    aria-checked={isCentered}
                                    aria-label={preset.name}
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
                                      <PhOfficialLogo
                                        preset={preset}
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
                                      {preset.name}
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
                              aria-label="Next logo"
                              disabled={activeIndex === filteredCatalog.length - 1}
                              onClick={() => scrollToIndex(activeIndex + 1)}
                              className="hidden sm:flex absolute right-2 top-1/2 -translate-y-5 z-10 w-8 h-8 rounded-full bg-white/95 border border-slate-200 shadow-xs items-center justify-center text-[#31b5ff] hover:text-[#18A4F5] hover:border-[#31b5ff] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                            >
                              <ChevronRight className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Custom Color Preview */}
              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <UserAppLogo
                  app={{ name: name.trim() || 'App', color }}
                  sizeClass="w-12 h-12"
                  textClass="text-xs font-bold"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-gray-600 truncate">
                    {name.trim() || 'Custom Account'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Color &amp; initials badge ({color.toUpperCase()})
                  </p>
                </div>
              </div>

              {/* Color-Only Logo Picker */}
              <div>
                <label
                  htmlFor="app-logo-color"
                  className="block text-xs font-semibold text-slate-700 mb-2"
                >
                  Choose logo color
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {PRESET_COLORS.map((preset) => {
                    const isActive = color.toLowerCase() === preset.toLowerCase();
                    return (
                      <button
                        key={preset}
                        type="button"
                        aria-label={`Select color ${preset}`}
                        onClick={() => setColor(preset)}
                        className={`relative w-9 h-9 rounded-xl flex items-center justify-center transition-transform cursor-pointer ${
                          isActive ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : 'hover:scale-105'
                        }`}
                      >
                        <svg viewBox="0 0 36 36" className="w-full h-full rounded-xl">
                          <rect width="36" height="36" rx="10" fill={preset} />
                        </svg>
                        {isActive && (
                          <Check
                            className={`w-4 h-4 absolute ${
                              isLightHexColor(preset) ? 'text-gray-600' : 'text-white'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}

                  <label className="inline-flex items-center gap-2 h-9 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 cursor-pointer hover:border-[#31b5ff]">
                    <input
                      id="app-logo-color"
                      type="color"
                      value={color}
                      onChange={(e) => setColor(e.target.value)}
                      className="w-5 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
                    />
                    <span>{color.toUpperCase()}</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* 4. Credit limit, Statement date & Due day - only when Debt is selected */}
          {kind === 'debt' && (
            <div className="space-y-4 pt-1 border-t border-slate-100">
              <div>
                <label
                  htmlFor="app-credit-limit"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Credit limit (amount)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono text-slate-500">
                    ₱
                  </span>
                  <input
                    id="app-credit-limit"
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={creditLimit}
                    onChange={(e) => {
                      setCreditLimit(e.target.value);
                      setError(null);
                    }}
                    className="w-full h-11 pl-8 pr-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="app-statement-day"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Statement date (day of month)
                  </label>
                  <select
                    id="app-statement-day"
                    value={statementDay}
                    onChange={(e) => {
                      setStatementDay(e.target.value);
                      setError(null);
                    }}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-gray-600 focus:outline-none focus:border-[#31b5ff] cursor-pointer"
                  >
                    <option value="">Select day (1–31)</option>
                    {Array.from({ length: 31 }, (_, idx) => {
                      const d = idx + 1;
                      return (
                        <option key={d} value={String(d)}>
                          Day {d}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="app-due-day"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Due day (day of month)
                  </label>
                  <input
                    id="app-due-day"
                    type="number"
                    min={1}
                    max={31}
                    placeholder="e.g. 15"
                    value={dueDay}
                    onChange={(e) => {
                      setDueDay(e.target.value);
                      setError(null);
                    }}
                    className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                  />
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {editingApp && onDelete && confirmDelete ? (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 space-y-3">
              <p className="text-xs font-semibold text-gray-600">
                Are you sure you want to delete &ldquo;{editingApp.name}&rdquo;?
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
                    onDelete(editingApp.id);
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
                className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                save app
              </button>

              {editingApp && onDelete && (
                <button
                  type="button"
                  aria-label={`Delete ${editingApp.name}`}
                  title="Delete app"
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
