import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  AtSign,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Landmark,
  Upload,
} from 'lucide-react';
import { LedgerState, UserApp } from '../types/ledger';
import { getCurrentMonthKey, getTodayDateKey } from '../utils/date';
import { parseNumericInput } from '../utils/currency';
import { createTransactionId } from '../utils/parser';
import { getPhAppPreset, PhOfficialLogo } from '../utils/phAppsCatalog';
import {
  importLedgerJson,
  normalizeUsernameInput,
  USERNAME_REGEX,
  validateUsername,
} from '../utils/storage';
import { BrandLogo } from './BrandLogo';
import { LiquidGlassBackdrop } from './LiquidGlassBackdrop';
import { PWAInstallButton } from './PWAInstallButton';

interface OnboardingEmptyStateProps {
  existingUsername?: string;
  onUsernameClaimed: (username: string) => void;
  onRestoreBackup?: (state: LedgerState) => void;
  onCompleteSetup: (payload: {
    startMonth: string;
    startDate: string;
    startingBalance: number;
    app: UserApp;
  }) => void;
}

type SetupStep = 'welcome' | 'username' | 'carousel-balance';

interface OnboardingAppChoice {
  key: string;
  label: string;
  presetId?: string;
  color: string;
  isOther?: boolean;
}

const FEATURED_SAVINGS_CHOICES: OnboardingAppChoice[] = [
  {
    key: 'sunset',
    label: 'Sunset',
    presetId: 'logo-sav-02-sunset',
    color: '#FF6B00',
  },
  {
    key: 'midnight',
    label: 'Midnight',
    presetId: 'logo-sav-01-midnight',
    color: '#081B33',
  },
  {
    key: 'sky',
    label: 'Sky',
    presetId: 'logo-sav-04-sky',
    color: '#007DFE',
  },
  {
    key: 'emerald',
    label: 'Emerald',
    presetId: 'logo-sav-03-emerald',
    color: '#0F172A',
  },
  {
    key: 'ruby',
    label: 'Ruby',
    presetId: 'logo-sav-14-ruby',
    color: '#B11116',
  },
  {
    key: 'amber',
    label: 'Amber',
    presetId: 'logo-sav-15-tangerine',
    color: '#FF6A00',
  },
  {
    key: 'custom',
    label: 'Minimal',
    color: '#31b5ff',
    isOther: true,
  },
];

export const OnboardingEmptyState: React.FC<OnboardingEmptyStateProps> = ({
  existingUsername,
  onUsernameClaimed,
  onRestoreBackup,
  onCompleteSetup,
}) => {
  const [step, setStep] = useState<SetupStep>('welcome');

  // Step 2: Local Username State
  const [usernameInput, setUsernameInput] = useState(existingUsername ?? '');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  // Step 3: Horizontal Snap Carousel & Balance State
  const [activeIndex, setActiveIndex] = useState(0);
  const [customAppName, setCustomAppName] = useState('');
  const [balanceInput, setBalanceInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const usernameInputRef = useRef<HTMLInputElement | null>(null);
  const balanceInputRef = useRef<HTMLInputElement | null>(null);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const scrollRafRef = useRef<number | null>(null);

  // Step 1 -> Step 2 automatic welcome transition
  useEffect(() => {
    if (step !== 'welcome') return;
    const timer = window.setTimeout(() => {
      setStep('username');
    }, 950);
    return () => window.clearTimeout(timer);
  }, [step]);

  // Autofocus username input on entering Step 2
  useEffect(() => {
    if (step !== 'username') return;
    const timer = window.setTimeout(() => {
      usernameInputRef.current?.focus();
    }, 240);
    return () => window.clearTimeout(timer);
  }, [step]);

  const scrollToIndex = useCallback((idx: number, smooth = true) => {
    const clamped = Math.max(0, Math.min(FEATURED_SAVINGS_CHOICES.length - 1, idx));
    const container = carouselRef.current;
    const item = itemRefs.current[clamped];
    setActiveIndex(clamped);
    if (!container || !item) return;

    const targetLeft = item.offsetLeft + item.offsetWidth / 2 - container.clientWidth / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: smooth ? 'smooth' : 'auto',
    });
  }, []);

  // Center active carousel item when Step 3 mounts
  useEffect(() => {
    if (step !== 'carousel-balance') return;
    const timer = window.setTimeout(() => {
      scrollToIndex(activeIndex, false);
    }, 40);
    return () => window.clearTimeout(timer);
  }, [step]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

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

      if (closestIdx !== activeIndex) {
        setActiveIndex(closestIdx);
        setFormError(null);
      }
    });
  };

  const activeChoice = useMemo(
    () => FEATURED_SAVINGS_CHOICES[activeIndex] ?? FEATURED_SAVINGS_CHOICES[0],
    [activeIndex]
  );

  const normalizedDraft = normalizeUsernameInput(usernameInput);
  const validation = useMemo(
    () => (normalizedDraft ? validateUsername(normalizedDraft) : null),
    [normalizedDraft]
  );
  const isUsernameValid = Boolean(validation?.ok);
  const canConfirmUsername = USERNAME_REGEX.test(normalizedDraft);

  const handleConfirmUsername = (e: React.FormEvent) => {
    e.preventDefault();
    const res = validateUsername(usernameInput);
    if (!res.ok) {
      setUsernameError(res.error);
      return;
    }

    setUsernameError(null);
    onUsernameClaimed(res.username);
    setStep('carousel-balance');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onRestoreBackup) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const res = importLedgerJson(content);
      if (res.ok) {
        setImportError(null);
        onRestoreBackup(res.state);
      } else {
        setImportError(res.error);
      }
    };
    reader.readAsText(file);
  };

  const handleGetStarted = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChoice) return;

    const appName = customAppName.trim() || 'Primary Savings';

    const trimmedBalance = balanceInput.trim();
    const numericBalance = trimmedBalance === '' ? 0 : parseNumericInput(trimmedBalance);
    if (!Number.isFinite(numericBalance)) {
      setFormError('Please enter a valid numeric balance.');
      return;
    }

    const startMonth = getCurrentMonthKey();
    const startDate = getTodayDateKey();

    const newApp: UserApp = {
      id: createTransactionId(),
      kind: 'savings',
      name: appName.slice(0, 100),
      color: activeChoice.color,
      ...(activeChoice.presetId ? { presetId: activeChoice.presetId } : {}),
      createdAt: Date.now(),
    };

    setFormError(null);
    onCompleteSetup({
      startMonth,
      startDate,
      startingBalance: numericBalance,
      app: newApp,
    });
  };

  const isWelcome = step === 'welcome';

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen relative text-slate-900 flex flex-col">
        <LiquidGlassBackdrop />
        {/* Main Animated Stage */}
        <main
          className={`relative z-10 flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 flex flex-col ${
            isWelcome ? 'justify-center pb-12' : 'justify-start pt-8 sm:pt-12 pb-12'
          }`}
        >
          {/* Step 1: Welcome Text + Official Logo */}
          <motion.div
            layout="position"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              layout: { duration: 0.65, ease: [0.16, 1, 0.3, 1] },
              opacity: { duration: 0.6, ease: [0.16, 1, 0.3, 1] },
              y: { duration: 0.6, ease: [0.16, 1, 0.3, 1] },
            }}
            className="text-center flex flex-col items-center justify-center"
          >
            <h1
              className={`font-display font-extrabold tracking-tight text-balance transition-all duration-500 inline-flex items-center justify-center gap-2.5 flex-wrap ${
                isWelcome
                  ? 'text-3xl sm:text-5xl text-gray-600'
                  : 'text-2xl sm:text-3xl text-gray-600'
              }`}
            >
              <span>Welcome to</span>
              <BrandLogo
                variant="badge"
                className="px-4 py-1.5"
                imgClassName={
                  isWelcome
                    ? 'h-10 sm:h-12 w-auto transition-all duration-500'
                    : 'h-7 sm:h-9 w-auto transition-all duration-500'
                }
              />
            </h1>
          </motion.div>

          {/* Step 2 & Step 3 Container */}
          <AnimatePresence mode="wait">
            {step === 'username' && (
              <motion.section
                key="step-username"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="mt-8 sm:mt-10 w-full max-w-md mx-auto space-y-5"
              >
                <div className="text-center space-y-1">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                    Choose your local username
                  </h2>
                  <p className="text-xs text-slate-600">
                    Stored offline on this device — no login required.
                  </p>
                </div>

                <form
                  onSubmit={handleConfirmUsername}
                  className="rounded-[28px] lg-sheet lg-refract-edge p-6 sm:p-7 space-y-4"
                >
                  <div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
                        <AtSign className="w-4 h-4" />
                      </span>
                      <input
                        ref={usernameInputRef}
                        id="onboard-username"
                        aria-label="Username"
                        type="text"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        maxLength={25}
                        placeholder="username"
                        value={usernameInput}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/^@+/, '').toLowerCase();
                          setUsernameInput(raw);
                          setUsernameError(null);
                        }}
                        className={`w-full h-12 pl-10 pr-10 rounded-xl bg-slate-50 border text-sm font-medium text-gray-600 placeholder:text-gray-400 focus:outline-none focus:bg-white transition-colors ${
                          (validation && !validation.ok) || usernameError
                            ? 'border-[#ff0000] focus:border-[#ff0000]'
                            : isUsernameValid
                              ? 'border-emerald-500 focus:border-emerald-500'
                              : 'border-slate-200 focus:border-[#31b5ff]'
                        }`}
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2">
                        {isUsernameValid && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        )}
                        {((validation && !validation.ok) || usernameError) && (
                          <AlertCircle className="w-4 h-4 text-[#ff0000]" />
                        )}
                      </span>
                    </div>
                  </div>

                  {(usernameError || (validation && !validation.ok)) && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{usernameError ?? (validation && !validation.ok ? validation.error : '')}</span>
                    </div>
                  )}

                  {isUsernameValid && !usernameError && (
                    <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>@{normalizedDraft} is ready to use offline.</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={!canConfirmUsername}
                    className="w-full min-h-[48px] px-6 py-3 rounded-full lg-btn-primary disabled:opacity-45 disabled:cursor-not-allowed font-semibold text-base inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff] focus-visible:ring-offset-2"
                  >
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                {onRestoreBackup && (
                  <div className="flex flex-col items-center gap-2.5 pt-1">
                    <label className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-[14px] lg-btn-secondary text-sm font-semibold cursor-pointer">
                      <Upload className="w-4 h-4" />
                      <span>Restore from .json backup</span>
                      <input
                        type="file"
                        accept="application/json,.json"
                        onChange={handleImportFile}
                        className="hidden"
                      />
                    </label>
                    {importError && (
                      <p className="text-xs text-[#ff0000] text-center">{importError}</p>
                    )}
                    <PWAInstallButton variant="settings" />
                  </div>
                )}
              </motion.section>
            )}

            {step === 'carousel-balance' && (
              <motion.section
                key="step-carousel-balance"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="mt-8 sm:mt-10 w-full max-w-lg mx-auto space-y-6"
              >
                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={() => setStep('username')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#31b5ff] hover:text-[#18A4F5] transition-colors cursor-pointer py-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>@{normalizedDraft || existingUsername || 'username'}</span>
                  </button>
                </div>

                <div className="text-center">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-[#31b5ff]">
                    Choose a logo &amp; name your account
                  </h2>
                </div>

                {/* Horizontal Snap-Scrolling Logo Carousel */}
                <div className="relative">
                  <button
                    type="button"
                    aria-label="Previous savings app"
                    disabled={activeIndex === 0}
                    onClick={() => scrollToIndex(activeIndex - 1)}
                    className="hidden sm:flex absolute left-0 top-1/2 -translate-y-6 z-10 w-9 h-9 rounded-full bg-white/95 border border-slate-200 shadow-xs items-center justify-center text-[#31b5ff] hover:text-[#18A4F5] hover:border-[#31b5ff] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div
                    ref={carouselRef}
                    onScroll={handleCarouselScroll}
                    aria-label="Savings apps carousel"
                    className="w-full overflow-x-auto snap-x snap-mandatory no-scrollbar flex items-start gap-3 py-4 px-2"
                  >
                    <div className="shrink-0 w-[calc(50%-52px)] sm:w-[calc(50%-58px)]" aria-hidden="true" />

                    {FEATURED_SAVINGS_CHOICES.map((choice, idx) => {
                      const preset = choice.presetId ? getPhAppPreset(choice.presetId) : undefined;
                      const isCentered = idx === activeIndex;

                      return (
                        <button
                          key={choice.key}
                          ref={(el) => {
                            itemRefs.current[idx] = el;
                          }}
                          type="button"
                          aria-label={choice.label}
                          aria-pressed={isCentered}
                          onClick={() => scrollToIndex(idx)}
                          className={`snap-center shrink-0 w-24 sm:w-28 flex flex-col items-center justify-start gap-3 py-2 cursor-pointer transition-all duration-200 focus-visible:outline-none ${
                            isCentered
                              ? 'opacity-100 scale-110'
                              : 'opacity-60 scale-90 hover:opacity-80'
                          }`}
                        >
                          <span
                            className={`rounded-2xl transition-all duration-200 ${
                              isCentered
                                ? 'ring-3 ring-[#31b5ff]/35 shadow-[0_10px_28px_rgba(49,181,255,0.22)]'
                                : ''
                            }`}
                          >
                            {preset ? (
                              <PhOfficialLogo
                                preset={preset}
                                className="w-16 h-16 sm:w-[72px] sm:h-[72px]"
                              />
                            ) : (
                              <span className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl bg-[#E0F4FF] text-[#31b5ff] flex items-center justify-center">
                                <Landmark className="w-7 h-7 sm:w-8 sm:h-8" />
                              </span>
                            )}
                          </span>

                          <span
                            aria-hidden={!isCentered}
                            className={`text-sm font-bold text-[#31b5ff] text-center whitespace-nowrap transition-opacity duration-200 min-h-[20px] ${
                              isCentered
                                ? 'opacity-100'
                                : 'opacity-0 pointer-events-none select-none'
                            }`}
                          >
                            {choice.label}
                          </span>
                        </button>
                      );
                    })}

                    <div className="shrink-0 w-[calc(50%-52px)] sm:w-[calc(50%-58px)]" aria-hidden="true" />
                  </div>

                  <button
                    type="button"
                    aria-label="Next savings app"
                    disabled={activeIndex === FEATURED_SAVINGS_CHOICES.length - 1}
                    onClick={() => scrollToIndex(activeIndex + 1)}
                    className="hidden sm:flex absolute right-0 top-1/2 -translate-y-6 z-10 w-9 h-9 rounded-full bg-white/95 border border-slate-200 shadow-xs items-center justify-center text-[#31b5ff] hover:text-[#18A4F5] hover:border-[#31b5ff] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Current Balance & Get Started Card */}
                <form
                  onSubmit={handleGetStarted}
                  className="max-w-md mx-auto rounded-[28px] lg-sheet lg-refract-edge p-6 sm:p-7 space-y-4"
                >
                  <div>
                    <label
                      htmlFor="onboard-custom-app"
                      className="block text-xs font-semibold text-[#31b5ff] mb-1.5 text-center"
                    >
                      Savings Account / Bank Name
                    </label>
                    <input
                      id="onboard-custom-app"
                      type="text"
                      maxLength={100}
                      placeholder="e.g. Main Savings, Daily Wallet"
                      value={customAppName}
                      onChange={(e) => setCustomAppName(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-center font-medium text-[#31b5ff] placeholder:text-[#31b5ff]/55 focus:outline-none focus:bg-white focus:border-[#31b5ff]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="onboard-current-balance"
                      className="block text-xs font-semibold text-[#31b5ff] mb-1.5 text-center"
                    >
                      {customAppName.trim()
                        ? `${customAppName.trim()} Current Balance (₱)`
                        : 'Current Balance (₱)'}
                    </label>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-base font-mono font-semibold text-[#31b5ff] pointer-events-none">
                        ₱
                      </span>
                      <input
                        ref={balanceInputRef}
                        id="onboard-current-balance"
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={balanceInput}
                        onChange={(e) => {
                          setBalanceInput(e.target.value);
                          setFormError(null);
                        }}
                        className="w-full h-13 px-10 rounded-xl bg-slate-50 border border-slate-200 text-lg font-mono font-bold tabular-nums text-center text-[#31b5ff] placeholder:text-[#31b5ff]/55 focus:outline-none focus:bg-white focus:border-[#31b5ff]"
                      />
                    </div>
                  </div>

                  {formError && (
                    <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full min-h-[48px] px-6 py-3 rounded-full lg-btn-primary font-semibold text-base inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff] focus-visible:ring-offset-2"
                  >
                    <span>Get started</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </motion.section>
            )}
          </AnimatePresence>
        </main>
      </div>
    </MotionConfig>
  );
};
