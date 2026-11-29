import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AtSign,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { SalaryConfig, UserProfile } from '../types/ledger';
import { formatPeso, parseNumericInput } from '../utils/currency';
import { getTodayDateKey } from '../utils/date';
import { createTransactionId } from '../utils/parser';
import { normalizeUsernameInput, validateUsername } from '../utils/storage';
import {
  FUNNY_HUMAN_LOGOS,
  FunnyHumanAvatar,
  getFunnyHumanLogo,
} from '../utils/funnyHumanLogos';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

interface ProfileEditModalProps {
  isOpen: boolean;
  profile: UserProfile;
  salaries: SalaryConfig[];
  onClose: () => void;
  onSave: (profile: UserProfile) => void;
  onSaveSalary: (salary: SalaryConfig) => void;
  onDeleteSalary: (salaryId: string) => void;
  onNavigateToLedger: () => void;
}

export const ProfileEditModal: React.FC<ProfileEditModalProps> = ({
  isOpen,
  profile,
  salaries,
  onClose,
  onSave,
  onSaveSalary,
  onDeleteSalary,
  onNavigateToLedger,
}) => {
  const [name, setName] = useState(profile.name ?? '');
  const [usernameInput, setUsernameInput] = useState(profile.username ?? '');
  const [logoId, setLogoId] = useState<string>(() => getFunnyHumanLogo(profile.logoId).id);
  const [isLogoPickerExpanded, setIsLogoPickerExpanded] = useState(false);

  const carouselRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const scrollRafRef = useRef<number | null>(null);
  const programmaticTargetRef = useRef<{ idx: number; until: number } | null>(null);

  const [saveGuardError, setSaveGuardError] = useState<string | null>(null);

  // Monthly Salary Schedule State
  const [activeSalaryId, setActiveSalaryId] = useState<string | null>(
    salaries[0]?.id ?? null
  );
  const [salaryName, setSalaryName] = useState('');
  const [salaryDay, setSalaryDay] = useState('15');
  const [salaryAmount, setSalaryAmount] = useState('');
  const [salaryEnabled, setSalaryEnabled] = useState(true);
  const [salaryError, setSalaryError] = useState<string | null>(null);
  const [salaryFeedback, setSalaryFeedback] = useState<string | null>(null);
  const [pendingDeleteSalary, setPendingDeleteSalary] = useState<SalaryConfig | null>(null);

  const todayKey = useMemo(() => getTodayDateKey(), []);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) {
      return;
    }
    wasOpenRef.current = true;

    setName(profile.name ?? '');
    setUsernameInput(profile.username ?? '');
    setLogoId(getFunnyHumanLogo(profile.logoId).id);
    setIsLogoPickerExpanded(false);
    programmaticTargetRef.current = null;
    setSaveGuardError(null);

    setActiveSalaryId((prev) =>
      prev && salaries.some((s) => s.id === prev) ? prev : salaries[0]?.id ?? null
    );
    setSalaryError(null);
    setSalaryFeedback(null);
    setPendingDeleteSalary(null);
  }, [isOpen, profile, salaries]);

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

  useEffect(() => {
    if (!isOpen || !isLogoPickerExpanded) return;
    const raf = window.requestAnimationFrame(() => {
      scrollToIndex(activeIndex, false);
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

      const nextLogo = FUNNY_HUMAN_LOGOS[closestIdx];
      if (nextLogo && nextLogo.id !== logoId) {
        setLogoId(nextLogo.id);
      }
    });
  };

  const selectedSalary = useMemo(
    () => salaries.find((s) => s.id === activeSalaryId) ?? null,
    [salaries, activeSalaryId]
  );

  useEffect(() => {
    if (selectedSalary) {
      setSalaryName(selectedSalary.name);
      setSalaryDay(String(selectedSalary.dayOfMonth));
      setSalaryAmount(selectedSalary.amount > 0 ? String(selectedSalary.amount) : '');
      setSalaryEnabled(selectedSalary.enabled);
      setSalaryError(null);
    }
  }, [selectedSalary]);

  if (!isOpen) return null;

  const activeLogo = getFunnyHumanLogo(logoId);
  const normalizedDraftUsername = normalizeUsernameInput(usernameInput);
  const usernameValidation = normalizedDraftUsername
    ? validateUsername(normalizedDraftUsername)
    : null;

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setSaveGuardError(null);

    let resolvedUsername: string | undefined;
    if (normalizedDraftUsername) {
      const validation = validateUsername(normalizedDraftUsername);
      if (!validation.ok) {
        setSaveGuardError(validation.error);
        return;
      }
      resolvedUsername = validation.username;
    }

    onSave({
      name: name.trim(),
      ...(resolvedUsername ? { username: resolvedUsername } : {}),
      logoId: activeLogo.id,
    });
    onClose();
  };

  const handleCreateSalarySlot = () => {
    const nextIndex = salaries.length + 1;
    const newId = createTransactionId();
    const newSalary: SalaryConfig = {
      id: newId,
      name: `Salary ${nextIndex}`,
      dayOfMonth: 15,
      amount: 0,
      enabled: true,
    };
    onSaveSalary(newSalary);
    setActiveSalaryId(newId);
    setSalaryName(newSalary.name);
    setSalaryDay('15');
    setSalaryAmount('');
    setSalaryEnabled(true);
    setSalaryError(null);
    setSalaryFeedback(null);
  };

  const handleSaveSalaryClick = () => {
    if (!selectedSalary) return;

    const trimmedName = salaryName.trim() || selectedSalary.name;
    const dayNum = Math.round(Number(salaryDay));
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) {
      setSalaryError('Day of the month must be between 1 and 31.');
      return;
    }
    const amt = parseNumericInput(salaryAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setSalaryError('Enter a salary amount greater than 0.');
      return;
    }

    setSalaryError(null);
    onSaveSalary({
      id: selectedSalary.id,
      name: trimmedName,
      dayOfMonth: dayNum,
      amount: amt,
      enabled: salaryEnabled,
    });
    setSalaryFeedback(
      `${trimmedName} saved (${formatPeso(amt)} every month on day ${dayNum}). Past passed days remain untouched.`
    );
  };

  const handleRemoveSalary = (id: string) => {
    onDeleteSalary(id);
    if (activeSalaryId === id) {
      const remaining = salaries.filter((s) => s.id !== id);
      setActiveSalaryId(remaining[0]?.id ?? null);
    }
    setSalaryFeedback(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <h2 id="profile-modal-title" className="font-display text-base font-bold text-gray-600">
            Edit Profile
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

        <form onSubmit={handleSaveProfile} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Live Preview + Clickable Trigger to Expand Funny Face Selector */}
          <div className="space-y-2.5">
            <button
              type="button"
              aria-expanded={isLogoPickerExpanded}
              aria-controls="profile-face-carousel"
              onClick={() => setIsLogoPickerExpanded((prev) => !prev)}
              className="w-full flex items-center justify-between gap-3.5 rounded-xl bg-[#F0F9FF] hover:bg-[#E0F4FF]/80 border border-[#C9ECFF] p-3 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff]"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <FunnyHumanAvatar logoId={activeLogo.id} className="w-12 h-12 shrink-0" />
                <div className="min-w-0">
                  <p className="font-poppins text-sm font-bold text-[#31b5ff] truncate">
                    {name.trim() || 'Your Name'}
                  </p>
                  {normalizedDraftUsername && (
                    <p className="font-poppins text-xs font-normal text-[#ff0000] truncate mt-0.5">
                      @{normalizedDraftUsername}
                    </p>
                  )}
                  <p className="text-xs font-semibold text-[#31b5ff] mt-0.5">
                    {salaries.length} {salaries.length === 1 ? 'salary' : 'salaries'}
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

            {/* Collapsible Horizontal Snap-Scroll Funny Face Carousel */}
            <AnimatePresence initial={false}>
              {isLogoPickerExpanded && (
                <motion.div
                  id="profile-face-carousel"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="space-y-2 pt-0.5">
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span className="block text-xs font-semibold text-gray-600">
                        Human Logo
                      </span>
                      <span className="text-[11px] font-medium text-[#31b5ff]">
                        {activeLogo.label}
                      </span>
                    </div>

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
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Name & Username */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div>
              <label
                htmlFor="edit-profile-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Name
              </label>
              <input
                id="edit-profile-name"
                type="text"
                placeholder="Enter your name..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="edit-profile-username"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Username
                </label>
                {usernameValidation?.ok && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3 h-3" />
                    Valid
                  </span>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                  <AtSign className="w-3.5 h-3.5" />
                </span>
                <input
                  id="edit-profile-username"
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  maxLength={25}
                  placeholder="username"
                  value={usernameInput}
                  onChange={(e) => {
                    setUsernameInput(e.target.value.replace(/^@+/, '').toLowerCase());
                    setSaveGuardError(null);
                  }}
                  className={`w-full h-11 pl-8 pr-3.5 rounded-xl bg-slate-50 border text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:bg-white ${
                    usernameValidation && !usernameValidation.ok
                      ? 'border-[#ff0000] focus:border-[#ff0000]'
                      : 'border-slate-200 focus:border-[#31b5ff]'
                  }`}
                />
              </div>
              {usernameValidation && !usernameValidation.ok && (
                <p className="mt-1 text-[11px] font-medium text-[#ff0000]">
                  {usernameValidation.error}
                </p>
              )}
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* Monthly Salary Section */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#E0F4FF] text-[#0369A1] flex items-center justify-center shrink-0 mt-0.5">
                  <Banknote className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-bold text-gray-600">
                    Monthly Salary
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Set recurring monthly pay days and amounts for upcoming months.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCreateSalarySlot}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#E0F4FF] hover:bg-[#C9ECFF] text-[#0369A1] font-semibold text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Salary {salaries.length + 1}
              </button>
            </div>

            {salaries.length === 0 ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-5 text-center space-y-1.5">
                <Banknote className="w-5 h-5 text-[#31b5ff] mx-auto" />
                <p className="text-xs font-semibold text-gray-600">No salaries configured yet</p>
                <p className="text-xs text-slate-500">
                  Click &ldquo;Add Salary 1&rdquo; to set up your recurring monthly pay day and amount.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
                {/* Salary Slot Selector List */}
                <div className="space-y-2">
                  {salaries.map((sal) => {
                    const isSelected = sal.id === activeSalaryId;
                    return (
                      <button
                        key={sal.id}
                        type="button"
                        onClick={() => {
                          setActiveSalaryId(sal.id);
                          setSalaryFeedback(null);
                        }}
                        className={`w-full text-left rounded-xl p-3 border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? 'bg-[#E0F4FF]/70 border-[#31b5ff] text-gray-600'
                            : 'bg-white border-slate-200 hover:bg-slate-50 text-gray-600'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold truncate">{sal.name}</span>
                            {!sal.enabled && (
                              <span className="text-[10px] font-medium text-slate-500">
                                · Paused
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5 truncate">
                            Day {sal.dayOfMonth} ·{' '}
                            {sal.amount > 0 ? formatPeso(sal.amount) : 'Not set'}
                          </p>
                        </div>
                        <span className="text-[11px] font-semibold text-[#0284C7] shrink-0">
                          Edit
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Salary Editor */}
                {selectedSalary && (
                  <div className="md:col-span-2 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-xs font-bold text-[#0284C7]">
                        Configure {selectedSalary.name}
                      </h4>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteSalary(selectedSalary)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-[#ff0000] hover:bg-rose-100/70 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label
                          htmlFor="modal-sal-name"
                          className="block text-[11px] font-semibold text-slate-700 mb-1"
                        >
                          Salary Label
                        </label>
                        <input
                          id="modal-sal-name"
                          type="text"
                          value={salaryName}
                          onChange={(e) => {
                            setSalaryName(e.target.value);
                            setSalaryError(null);
                            setSalaryFeedback(null);
                          }}
                          className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-gray-600 focus:outline-none focus:border-[#31b5ff]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="modal-sal-day"
                          className="block text-[11px] font-semibold text-slate-700 mb-1"
                        >
                          Day of Month (1–31)
                        </label>
                        <input
                          id="modal-sal-day"
                          type="number"
                          min={1}
                          max={31}
                          value={salaryDay}
                          onChange={(e) => {
                            setSalaryDay(e.target.value);
                            setSalaryError(null);
                            setSalaryFeedback(null);
                          }}
                          className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-gray-600 focus:outline-none focus:border-[#31b5ff]"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="modal-sal-amount"
                          className="block text-[11px] font-semibold text-slate-700 mb-1"
                        >
                          Salary Amount (₱)
                        </label>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">
                            ₱
                          </span>
                          <input
                            id="modal-sal-amount"
                            type="text"
                            inputMode="decimal"
                            placeholder="0.00"
                            value={salaryAmount}
                            onChange={(e) => {
                              setSalaryAmount(e.target.value);
                              setSalaryError(null);
                              setSalaryFeedback(null);
                            }}
                            className="w-full h-10 pl-7 pr-2.5 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-mono tabular-nums text-gray-600 placeholder:text-slate-400 focus:outline-none focus:border-[#31b5ff]"
                          />
                        </div>
                      </div>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={salaryEnabled}
                        onChange={(e) => {
                          setSalaryEnabled(e.target.checked);
                          setSalaryFeedback(null);
                        }}
                        className="w-4 h-4 rounded border-slate-300 accent-[#31b5ff]"
                      />
                      <span className="text-xs text-slate-700 font-medium">
                        Active — automatically reflect on upcoming months (today{' '}
                        <span className="font-mono">{todayKey}</span> onward)
                      </span>
                    </label>

                    {salaryError && (
                      <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{salaryError}</span>
                      </div>
                    )}

                    {salaryFeedback && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                        <span>{salaryFeedback}</span>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateToLedger();
                          }}
                          className="font-semibold text-[#0284C7] hover:underline cursor-pointer"
                        >
                          View in Cashflow →
                        </button>
                      </div>
                    )}

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleSaveSalaryClick}
                        className="px-4 py-2 min-h-[40px] rounded-xl bg-[#E0F4FF] hover:bg-[#C9ECFF] text-[#0369A1] font-semibold text-xs transition-colors cursor-pointer"
                      >
                        Save &amp; Apply Salary
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {saveGuardError && (
            <div
              role="alert"
              className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{saveGuardError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-xs sm:text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
            >
              Save Profile
            </button>
          </div>
        </form>
      </div>

      <ConfirmDeleteModal
        isOpen={pendingDeleteSalary !== null}
        title="Confirm Delete"
        message={
          pendingDeleteSalary ? (
            <>
              Are you sure you want to delete{' '}
              <span className="font-semibold text-gray-600">
                &ldquo;{pendingDeleteSalary.name}&rdquo;
              </span>
              ?
            </>
          ) : null
        }
        onCancel={() => setPendingDeleteSalary(null)}
        onConfirm={() => {
          if (!pendingDeleteSalary) return;
          handleRemoveSalary(pendingDeleteSalary.id);
          setPendingDeleteSalary(null);
        }}
      />
    </div>
  );
};
