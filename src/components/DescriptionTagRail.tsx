import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AppWindow, Check, Plus, Tag, Users, X } from 'lucide-react';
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
import { recordRecentUse, useSortedMixedByRecentUse } from '../utils/recentUsage';

export interface DescriptionTagEntry {
  key: string; // `${kind}:${id}`
  kind: TransactionSourceKind;
  id: string;
  label: string;
  app?: UserApp;
  category?: UserCategory;
  friend?: UserFriend;
}

export function buildAllDescriptionTags(
  apps: UserApp[],
  categories: UserCategory[],
  friends: UserFriend[]
): DescriptionTagEntry[] {
  const list: DescriptionTagEntry[] = [];
  for (const cat of categories) {
    list.push({
      key: `category:${cat.id}`,
      kind: 'category',
      id: cat.id,
      label: cat.name,
      category: cat,
    });
  }
  for (const app of apps) {
    list.push({
      key: `app:${app.id}`,
      kind: 'app',
      id: app.id,
      label: app.name,
      app,
    });
  }
  for (const friend of friends) {
    list.push({
      key: `friend:${friend.id}`,
      kind: 'friend',
      id: friend.id,
      label: friend.name,
      friend,
    });
  }
  return list;
}

export function resolveDescriptionTags(
  keys: string[] | undefined,
  apps: UserApp[],
  categories: UserCategory[],
  friends: UserFriend[]
): DescriptionTagEntry[] {
  if (!keys || keys.length === 0) return [];
  const all = buildAllDescriptionTags(apps, categories, friends);
  const lookup = new Map(all.map((entry) => [entry.key, entry]));
  const resolved: DescriptionTagEntry[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key)) continue;
    const found = lookup.get(key);
    if (found) {
      seen.add(key);
      resolved.push(found);
    }
  }
  return resolved;
}

export function formatAutoDescriptionFromTags(entries: DescriptionTagEntry[]): string {
  return entries
    .map((e) => e.label.trim())
    .filter(Boolean)
    .join(', ')
    .slice(0, 300);
}

interface MiniTagVisualProps {
  entry: DescriptionTagEntry;
  variant: 'bubble' | 'rail';
}

const DescriptionTagVisual: React.FC<MiniTagVisualProps> = ({ entry, variant }) => {
  if (entry.kind === 'app' && entry.app) {
    return (
      <UserAppLogo
        app={entry.app}
        sizeClass="w-full h-full rounded-full"
        textClass={variant === 'rail' ? 'text-xs font-bold' : 'text-[8px] font-bold'}
      />
    );
  }

  if (entry.kind === 'category' && entry.category) {
    const matched =
      getEssentialById(entry.category.iconId) ?? matchEssentialByName(entry.category.name);
    if (matched) {
      return (
        <span className="relative w-full h-full rounded-full overflow-hidden flex items-center justify-center">
          <svg viewBox="0 0 24 24" className="absolute inset-0 w-full h-full">
            <rect width="24" height="24" rx="12" fill={SKYBLUE_THEME_COLOR} />
          </svg>
          <CategoryLogoGlyph
            iconId={matched.id}
            categoryName={entry.category.name}
            className={
              variant === 'rail'
                ? 'relative w-5 h-5 text-white'
                : 'relative w-2.5 h-2.5 text-white'
            }
          />
        </span>
      );
    }
    const initial = entry.category.name.trim().slice(0, 2).toUpperCase() || '?';
    return (
      <span
        className={`w-full h-full rounded-full bg-[#31b5ff] text-white flex items-center justify-center font-bold ${
          variant === 'rail' ? 'text-[11px]' : 'text-[8px]'
        }`}
      >
        {initial}
      </span>
    );
  }

  if (entry.kind === 'friend' && entry.friend) {
    return <FunnyHumanAvatar logoId={entry.friend.logoId} className="w-full h-full rounded-full" />;
  }

  return null;
};

interface DescriptionTagInputBoxProps {
  inputId: string;
  value: string;
  placeholder: string;
  selectedTagKeys: string[];
  isRailOpen: boolean;
  apps: UserApp[];
  categories: UserCategory[];
  friends: UserFriend[];
  leadingBadge?: React.ReactNode;
  onChangeValue: (nextVal: string) => void;
  onToggleRail: () => void;
  onRemoveTag: (key: string) => void;
}

export const DescriptionTagInputBox: React.FC<DescriptionTagInputBoxProps> = ({
  inputId,
  value,
  placeholder,
  selectedTagKeys,
  isRailOpen,
  apps,
  categories,
  friends,
  leadingBadge,
  onChangeValue,
  onToggleRail,
  onRemoveTag,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedEntries = useMemo(
    () => resolveDescriptionTags(selectedTagKeys, apps, categories, friends),
    [selectedTagKeys, apps, categories, friends]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && value === '' && selectedEntries.length > 0) {
      const last = selectedEntries[selectedEntries.length - 1];
      onRemoveTag(last.key);
    }
  };

  return (
    <div
      onClick={() => inputRef.current?.focus()}
      className={`min-h-[44px] px-2.5 py-1.5 rounded-xl bg-slate-50 border transition-colors flex flex-wrap items-center gap-1.5 cursor-text ${
        isRailOpen
          ? 'border-[#31b5ff] ring-2 ring-[#31b5ff]/20'
          : 'border-slate-200 focus-within:border-[#31b5ff]'
      }`}
    >
      {/* Borderless clickable + symbol inside left side of description box */}
      <button
        type="button"
        aria-label={isRailOpen ? 'Close tag icon rail' : 'Add tag icons to description'}
        aria-expanded={isRailOpen}
        title="Add tags to description"
        onClick={(e) => {
          e.stopPropagation();
          onToggleRail();
        }}
        className={`inline-flex items-center justify-center w-6 h-6 -ml-0.5 bg-transparent border-0 p-0 shrink-0 transition-transform active:scale-90 cursor-pointer focus:outline-none ${
          isRailOpen
            ? 'text-[#0284C7] scale-110'
            : 'text-slate-400 hover:text-[#0284C7]'
        }`}
      >
        <Plus className="w-[18px] h-[18px] stroke-[2.4]" />
      </button>

      {leadingBadge}

      {/* Inline animated icon + text tag bubbles */}
      <AnimatePresence initial={false}>
        {selectedEntries.map((entry) => (
          <motion.button
            key={entry.key}
            type="button"
            layout
            initial={{ opacity: 0, scale: 0.35, x: 18 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.45 }}
            transition={{ type: 'spring', stiffness: 460, damping: 26, mass: 0.72 }}
            onClick={(e) => {
              e.stopPropagation();
              onRemoveTag(entry.key);
            }}
            title={`Remove ${entry.label}`}
            aria-label={`Remove ${entry.label} tag from description`}
            className="group inline-flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-full bg-[#E0F4FF] hover:bg-[#BAE6FD]/90 border border-[#7DD3FC]/80 text-[#0369A1] text-[11px] font-semibold shadow-[0_2px_6px_rgba(2,132,199,0.12)] shrink-0 cursor-pointer transition-colors"
          >
            <span className="w-4 h-4 rounded-full overflow-hidden flex items-center justify-center shrink-0 bg-white ring-1 ring-white">
              <DescriptionTagVisual entry={entry} variant="bubble" />
            </span>
            <span className="max-w-[110px] truncate leading-none">{entry.label}</span>
            <X className="w-3 h-3 text-[#0284C7]/65 group-hover:text-[#0369A1] shrink-0" />
          </motion.button>
        ))}
      </AnimatePresence>

      <input
        ref={inputRef}
        id={inputId}
        type="text"
        placeholder={selectedEntries.length > 0 ? 'Add note...' : placeholder}
        value={value}
        onChange={(e) => onChangeValue(e.target.value)}
        onKeyDown={handleKeyDown}
        className="flex-1 min-w-[100px] h-8 bg-transparent text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none"
      />
    </div>
  );
};

interface DescriptionTagRailProps {
  isOpen: boolean;
  isSubModalOpen?: boolean;
  selectedTagKeys: string[];
  apps: UserApp[];
  categories: UserCategory[];
  friends: UserFriend[];
  onToggleTag: (key: string) => void;
  onRequestAddTag: (kind: TransactionSourceKind) => void;
  onClose: () => void;
}

export const DescriptionTagRail: React.FC<DescriptionTagRailProps> = ({
  isOpen,
  isSubModalOpen = false,
  selectedTagKeys,
  apps,
  categories,
  friends,
  onToggleTag,
  onRequestAddTag,
  onClose,
}) => {
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const rawTags = useMemo(
    () => buildAllDescriptionTags(apps, categories, friends),
    [apps, categories, friends]
  );
  const allTags = useSortedMixedByRecentUse(rawTags);

  const selectedSet = useMemo(() => new Set(selectedTagKeys), [selectedTagKeys]);

  useEffect(() => {
    if (!isOpen) {
      setAddMenuOpen(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || isSubModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (addMenuOpen) {
          setAddMenuOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, isSubModalOpen, addMenuOpen, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Full-screen transparent click-away catcher: ZERO background blur, ZERO dim scrim */}
          <div
            aria-hidden="true"
            onClick={(e) => {
              e.stopPropagation();
              setAddMenuOpen(false);
              onClose();
            }}
            className="fixed inset-0 z-[60] bg-transparent"
          />

          {/* Right-side vertical icon rail anchored to full screen height */}
          <motion.div
            role="region"
            aria-label="Description tag icon picker"
            initial={{ opacity: 0, x: 28 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 28 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="fixed right-2.5 sm:right-5 top-0 bottom-0 z-[61] flex flex-col items-center justify-center py-5 pointer-events-none"
          >
            {/* Scrollable vertical icon column with exact 80% edge fade (20% opacity top & bottom, 100% center) */}
            <div
              style={{
                maskImage:
                  'linear-gradient(to bottom, rgba(0,0,0,0.2) 0%, rgba(0,0,0,1) 24%, rgba(0,0,0,1) 76%, rgba(0,0,0,0.2) 100%)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, rgba(0,0,0,0.2) 0%, rgba(0,0,0,1) 24%, rgba(0,0,0,1) 76%, rgba(0,0,0,0.2) 100%)',
              }}
              className="pointer-events-auto relative w-[78px] sm:w-[86px] max-h-[74dvh] flex-1 overflow-y-auto overflow-x-visible [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
            >
              <div className="min-h-full py-12 px-1.5 flex flex-col items-center justify-center gap-3">
                {allTags.length === 0 ? (
                  <div className="px-2.5 py-2 rounded-2xl bg-white/95 border border-slate-200 shadow-md text-[10px] font-semibold text-slate-500 text-center leading-tight">
                    No tags yet
                  </div>
                ) : (
                  allTags.map((entry) => {
                    const isSelected = selectedSet.has(entry.key);
                    return (
                      <motion.button
                        key={entry.key}
                        type="button"
                        whileHover={{ scale: 1.08 }}
                        whileTap={{ scale: 0.9 }}
                        onClick={() => {
                          setAddMenuOpen(false);
                          if (!isSelected) {
                            recordRecentUse(entry.kind, entry.id);
                          }
                          onToggleTag(entry.key);
                        }}
                        aria-pressed={isSelected}
                        aria-label={`${isSelected ? 'Remove' : 'Add'} ${entry.label} tag`}
                        title={entry.label}
                        className="group relative flex flex-col items-center gap-1 w-[68px] shrink-0 cursor-pointer focus:outline-none"
                      >
                        <span
                          className={`relative w-12 h-12 sm:w-[52px] sm:h-[52px] rounded-full overflow-hidden flex items-center justify-center bg-white shadow-[0_10px_24px_-6px_rgba(15,23,42,0.3)] transition-all ${
                            isSelected
                              ? 'ring-[3px] ring-[#31b5ff] ring-offset-2 ring-offset-white scale-[1.03]'
                              : 'ring-2 ring-white/95 group-hover:ring-[#31b5ff]/85'
                          }`}
                        >
                          <DescriptionTagVisual entry={entry} variant="rail" />
                        </span>

                        {isSelected && (
                          <motion.span
                            initial={{ scale: 0 }}
                            animate={{ scale: 1 }}
                            className="absolute top-0 right-1.5 w-4 h-4 rounded-full bg-[#31b5ff] text-white ring-2 ring-white flex items-center justify-center shadow-xs"
                          >
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </motion.span>
                        )}

                        <span
                          className={`text-[10px] font-semibold leading-tight text-center max-w-[70px] truncate px-1.5 py-0.5 rounded-full transition-colors ${
                            isSelected
                              ? 'bg-[#31b5ff] text-white shadow-xs'
                              : 'bg-white/95 text-slate-700 border border-slate-200/80 shadow-xs'
                          }`}
                        >
                          {entry.label}
                        </span>
                      </motion.button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Bottom + sign below the vertical icon rail for adding new tags */}
            <div className="pointer-events-auto relative mt-2.5 flex items-center justify-center">
              <AnimatePresence>
                {addMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, x: 10, scale: 0.92 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: 10, scale: 0.92 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    className="absolute right-full mr-2.5 bottom-0 flex flex-col gap-1 p-1.5 rounded-2xl bg-white border border-slate-200/90 shadow-[0_14px_32px_rgba(15,23,42,0.18)] min-w-[132px]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setAddMenuOpen(false);
                        onRequestAddTag('category');
                      }}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[#E0F4FF] text-xs font-semibold text-slate-700 hover:text-[#0369A1] transition-colors cursor-pointer text-left"
                    >
                      <Tag className="w-3.5 h-3.5 text-[#31b5ff] shrink-0" />
                      <span>New Category</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddMenuOpen(false);
                        onRequestAddTag('app');
                      }}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[#E0F4FF] text-xs font-semibold text-slate-700 hover:text-[#0369A1] transition-colors cursor-pointer text-left"
                    >
                      <AppWindow className="w-3.5 h-3.5 text-[#31b5ff] shrink-0" />
                      <span>New App</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddMenuOpen(false);
                        onRequestAddTag('friend');
                      }}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl hover:bg-[#E0F4FF] text-xs font-semibold text-slate-700 hover:text-[#0369A1] transition-colors cursor-pointer text-left"
                    >
                      <Users className="w-3.5 h-3.5 text-[#31b5ff] shrink-0" />
                      <span>New Friend</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.button
                type="button"
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                onClick={() => setAddMenuOpen((prev) => !prev)}
                aria-label="Add new tag icon"
                aria-expanded={addMenuOpen}
                title="Add new tag"
                className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full text-white shadow-[0_10px_24px_-4px_rgba(2,132,199,0.5)] ring-2 ring-white flex items-center justify-center cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[#31b5ff] ${
                  addMenuOpen
                    ? 'bg-[#0284C7]'
                    : 'bg-[#31b5ff] hover:bg-[#18A4F5]'
                }`}
              >
                <Plus
                  className={`w-5 h-5 stroke-[2.5] transition-transform duration-150 ${
                    addMenuOpen ? 'rotate-45' : ''
                  }`}
                />
              </motion.button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
};
