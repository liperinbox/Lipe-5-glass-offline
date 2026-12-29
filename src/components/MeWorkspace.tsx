import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Check,
  Cloud,
  Copy,
  Download,
  Edit2,
  FileCode2,
  FolderArchive,
  LogOut,
  Minimize2,
  MoreVertical,
  Plus,
  RefreshCw,
  Repeat,
  Settings,
  Smartphone,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppAccountKind,
  CalendarEvent,
  LedgerState,
  SalaryConfig,
  TransactionSourceKind,
  UserApp,
  UserCategory,
  UserFriend,
  UserProfile,
} from '../types/ledger';
import { getTodayDateKey } from '../utils/date';
import { formatPeso } from '../utils/currency';
import { exportLedgerJson, importLedgerJson } from '../utils/storage';
import { AppAccountModal } from './AppAccountModal';
import { CategoryModal } from './CategoryModal';
import { FriendModal } from './FriendModal';
import { ProfileEditModal } from './ProfileEditModal';
import { TagInspectTarget, TagTransactionsModal } from './TagTransactionsModal';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { MeEventsSheet } from './MeEventsSheet';
import {
  CategoryLogoGlyph,
  SKYBLUE_THEME_COLOR,
  getEssentialById,
  matchEssentialByName,
} from '../utils/categoryEssentials';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { UserAppLogo } from '../utils/phAppsCatalog';
import { PWAInstallButton } from './PWAInstallButton';

export type MeSubTab = 'profile' | 'settings';

export interface CloudSyncControls {
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  userEmail: string | null;
  isSignedIn: boolean;
  emailVerified: boolean;
  syncBusy: boolean;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'conflict' | 'error';
  syncError: string | null;
  syncNotice: string | null;
  onSignInWithGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onPushLocalToCloud: () => Promise<void>;
  onPullCloudToLocal: () => Promise<void>;
}

interface MeWorkspaceProps {
  state: LedgerState;
  todayKey?: string;
  isAdmin?: boolean;
  onOpenCardsModal?: () => void;
  onOpenAutomationModal?: () => void;
  onOpenCalendar?: () => void;
  onSaveCalendarEvent?: (event: CalendarEvent) => void;
  onDeleteCalendarEvent?: (eventId: string) => void;
  onUpdateProfile: (profile: UserProfile) => void;
  onSaveSalary: (salary: SalaryConfig) => void;
  onDeleteSalary: (salaryId: string) => void;
  onSaveApp: (app: UserApp) => void;
  onDeleteApp: (appId: string) => void;
  onSaveCategory: (category: UserCategory) => void;
  onDeleteCategory: (categoryId: string) => void;
  onSaveFriend: (friend: UserFriend) => void;
  onDeleteFriend: (friendId: string) => void;
  onRestoreState: (newState: LedgerState) => void;
  onResetAll: () => void;
  onNavigateToLedger: () => void;
  cloudSync?: CloudSyncControls;
}

export const MeWorkspace: React.FC<MeWorkspaceProps> = ({
  state,
  todayKey: todayKeyProp,
  isAdmin = true,
  onOpenAutomationModal,
  onOpenCalendar,
  onSaveCalendarEvent,
  onDeleteCalendarEvent,
  onUpdateProfile,
  onSaveSalary,
  onDeleteSalary,
  onSaveApp,
  onDeleteApp,
  onSaveCategory,
  onDeleteCategory,
  onSaveFriend,
  onDeleteFriend,
  onRestoreState,
  onResetAll,
  onNavigateToLedger,
  cloudSync,
}) => {
  const effectiveTodayKey = todayKeyProp || getTodayDateKey();
  const [subTab, setSubTab] = useState<MeSubTab>('profile');
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [minimizedTagSheets, setMinimizedTagSheets] = useState<
    Record<'apps' | 'categories' | 'friends', boolean>
  >(() => {
    try {
      const raw = window.localStorage.getItem('pesoledger_me_tags_minimized_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Record<'apps' | 'categories' | 'friends', boolean>>;
        return {
          apps: Boolean(parsed.apps),
          categories: Boolean(parsed.categories),
          friends: Boolean(parsed.friends),
        };
      }
    } catch {
      // Ignore malformed storage
    }
    return { apps: false, categories: false, friends: false };
  });
  const toggleTagSheetMinimized = (section: 'apps' | 'categories' | 'friends') => {
    setMinimizedTagSheets((prev) => {
      const next = { ...prev, [section]: !prev[section] };
      if (next[section] && deleteSection === section) {
        setDeleteSection(null);
      }
      try {
        window.localStorage.setItem('pesoledger_me_tags_minimized_v1', JSON.stringify(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };
  const [appModalOpen, setAppModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<UserApp | null>(null);
  const [defaultAppKind, setDefaultAppKind] = useState<AppAccountKind>('savings');
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<UserCategory | null>(null);
  const [friendModalOpen, setFriendModalOpen] = useState(false);
  const [editingFriend, setEditingFriend] = useState<UserFriend | null>(null);
  const [deleteSection, setDeleteSection] = useState<'apps' | 'categories' | 'friends' | null>(null);
  const [inspectingTag, setInspectingTag] = useState<{
    kind: TransactionSourceKind;
    id: string;
  } | null>(null);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<{
    section: 'apps' | 'categories' | 'friends';
    id: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const salaries = state.salaries ?? [];

  // Settings: JSON Backup & Reset state
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [backupSuccessMsg, setBackupSuccessMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleDownloadJson = () => {
    const freshJson = exportLedgerJson(state);
    const blob = new Blob([freshJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lipe-full-backup-${getTodayDateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setDownloaded(true);
    setTimeout(() => setDownloaded(false), 2000);
  };

  const handleCopyJson = async () => {
    try {
      const freshJson = exportLedgerJson(state);
      await navigator.clipboard.writeText(freshJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setImportText(content);
      const res = importLedgerJson(content);
      if (res.ok) {
        setImportError(null);
        onRestoreState(res.state);
        setBackupSuccessMsg('Full JSON backup restored.');
      } else {
        setImportError(res.error);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handlePasteImport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!importText.trim()) {
      setImportError('Paste JSON backup text or upload a .json file.');
      return;
    }
    const res = importLedgerJson(importText);
    if (!res.ok) {
      setImportError(res.error);
      return;
    }
    setImportError(null);
    setImportText('');
    onRestoreState(res.state);
    setBackupSuccessMsg('JSON backup restored.');
  };

  const savedApps = state.apps ?? [];
  const savingsApps = savedApps.filter((a) => a.kind === 'savings');
  const debtApps = savedApps.filter((a) => a.kind === 'debt');
  const savedCategories = state.categories ?? [];
  const savedFriends = state.friends ?? [];

  const resolvedInspectTarget: TagInspectTarget | null = useMemo(() => {
    if (!inspectingTag) return null;
    if (inspectingTag.kind === 'app') {
      const app = savedApps.find((item) => item.id === inspectingTag.id);
      return app ? { kind: 'app', app } : null;
    }
    if (inspectingTag.kind === 'category') {
      const category = savedCategories.find((item) => item.id === inspectingTag.id);
      return category ? { kind: 'category', category } : null;
    }
    const friend = savedFriends.find((item) => item.id === inspectingTag.id);
    return friend ? { kind: 'friend', friend } : null;
  }, [inspectingTag, savedApps, savedCategories, savedFriends]);

  const openNewAppModal = (kind: AppAccountKind) => {
    setEditingApp(null);
    setDefaultAppKind(kind);
    setAppModalOpen(true);
  };

  const toggleDeleteSection = (section: 'apps' | 'categories' | 'friends') => {
    setDeleteSection((prev) => (prev === section ? null : section));
  };

  const handleConfirmDeleteItem = () => {
    if (!pendingDeleteItem) return;
    if (pendingDeleteItem.section === 'apps') {
      onDeleteApp(pendingDeleteItem.id);
      if (inspectingTag?.kind === 'app' && inspectingTag.id === pendingDeleteItem.id) {
        setInspectingTag(null);
      }
      if (savedApps.length <= 1) {
        setDeleteSection(null);
      }
    } else if (pendingDeleteItem.section === 'categories') {
      onDeleteCategory(pendingDeleteItem.id);
      if (inspectingTag?.kind === 'category' && inspectingTag.id === pendingDeleteItem.id) {
        setInspectingTag(null);
      }
      if (savedCategories.length <= 1) {
        setDeleteSection(null);
      }
    } else if (pendingDeleteItem.section === 'friends') {
      onDeleteFriend(pendingDeleteItem.id);
      if (inspectingTag?.kind === 'friend' && inspectingTag.id === pendingDeleteItem.id) {
        setInspectingTag(null);
      }
      if (savedFriends.length <= 1) {
        setDeleteSection(null);
      }
    }
    setPendingDeleteItem(null);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-[28px] lg-sheet lg-refract-edge p-4 sm:p-6 space-y-6">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-semibold tracking-[-0.02em] text-[#525866]">
              {subTab === 'settings' ? 'Settings' : 'Me'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {subTab === 'settings' && (
              <button
                type="button"
                onClick={() => setSubTab('profile')}
                className="px-4 py-2.5 min-h-[44px] rounded-[14px] lg-btn-secondary text-sm font-semibold cursor-pointer"
              >
                ← Back to profile
              </button>
            )}

            {/* 3-dot vertical menu in upper right */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                aria-label="More options"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                className={`w-10 h-10 flex items-center justify-center rounded-full transition-all cursor-pointer ${
                  menuOpen || subTab === 'settings'
                    ? 'lg-lens text-[#0284C7]'
                    : 'lg-glass-control text-slate-700 hover:text-slate-900'
                }`}
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-48 rounded-2xl lg-popover z-30 py-1.5 overflow-hidden"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setSubTab(subTab === 'settings' ? 'profile' : 'settings');
                      setMenuOpen(false);
                    }}
                    className={`w-full px-3.5 py-2.5 text-left text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer ${
                      subTab === 'settings'
                        ? 'bg-[#E0F4FF]/70 text-[#0369A1]'
                        : 'text-gray-600 hover:bg-slate-50'
                    }`}
                  >
                    <Settings className="w-4 h-4 text-[#31b5ff] shrink-0" />
                    <span>{subTab === 'settings' ? 'Profile View' : 'Settings'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Sub-tab 1: Profile */}
      {subTab === 'profile' && (() => {
        const currentProfile: UserProfile = state.profile ?? { name: '' };
        const displayName = currentProfile.name.trim();
        const username = currentProfile.username?.trim();

        return (
          <div className="flex items-center justify-between gap-3 py-1">
            <div className="flex items-center gap-3.5 min-w-0">
              <FunnyHumanAvatar
                logoId={currentProfile.logoId}
                className="w-12 h-12 shrink-0 shadow-xs rounded-2xl"
              />
              <div className="min-w-0">
                <p
                  className="font-poppins text-base sm:text-lg font-bold text-[#31b5ff] truncate leading-tight"
                >
                  {displayName || 'Your Name'}
                </p>
                {username && (
                  <p className="font-poppins text-xs font-normal text-[#ff0000] truncate mt-0.5">
                    @{username}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Calendar"
                title={
                  state.calendarEnabled !== false
                    ? 'Open Calendar'
                    : 'Open Calendar (Inactive)'
                }
                onClick={() => onOpenCalendar?.()}
                className={`w-10 h-10 rounded-xl inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                  state.calendarEnabled !== false
                    ? 'bg-[#E0F4FF]/85 hover:bg-[#C9ECFF] text-[#0369A1]'
                    : 'bg-slate-100 hover:bg-slate-200/80 text-slate-400'
                }`}
              >
                <CalendarDays className="w-4 h-4 shrink-0" />
              </button>
              {isAdmin && (
                <button
                  type="button"
                  aria-label="Automation"
                  title="Recurring Cashflow Automation"
                  onClick={() => onOpenAutomationModal?.()}
                  className="w-10 h-10 rounded-xl bg-[#E0F4FF]/85 hover:bg-[#C9ECFF] text-[#0369A1] inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <Repeat className="w-4 h-4 shrink-0" />
                </button>
              )}
              <button
                type="button"
                aria-label="Edit profile name and logo"
                title="Edit name, logo, and monthly salary"
                onClick={() => setProfileModalOpen(true)}
                className="w-10 h-10 rounded-xl text-slate-500 hover:text-[#0284C7] hover:bg-[#E0F4FF]/60 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <Edit2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Sub-tab 2: Settings (Cloud Sync, Offline App, JSON Backup & Reset Workspace) */}
      {subTab === 'settings' && (
        <div className="space-y-6">
          {cloudSync && (
            <div className="rounded-xl bg-white border border-[#C9ECFF] p-4 space-y-3 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#F0F9FF] text-[#0284C7] border border-[#C9ECFF] flex items-center justify-center shrink-0">
                    <Cloud className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-xs font-semibold text-[#0369A1] uppercase tracking-wide">
                      Firestore Cloud Sync
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {cloudSync.isSignedIn
                        ? `Signed in as ${cloudSync.userEmail ?? 'your Google account'}. Changes automatically sync to Firestore.`
                        : 'Sign in with Google to back up and sync your cashflow, finance, and business records across devices.'}
                    </p>
                  </div>
                </div>
                {!cloudSync.isSignedIn ? (
                  <button
                    type="button"
                    disabled={cloudSync.authBusy || !cloudSync.authReady}
                    onClick={() => {
                      void cloudSync.onSignInWithGoogle();
                    }}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] disabled:opacity-60 text-white font-semibold text-xs sm:text-sm transition-colors shrink-0 cursor-pointer"
                  >
                    <Cloud className="w-4 h-4" />
                    {cloudSync.authBusy ? 'Signing in...' : 'Sign in with Google'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={cloudSync.authBusy || cloudSync.syncBusy}
                    onClick={() => {
                      void cloudSync.onSignOut();
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 font-semibold text-xs transition-colors shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                )}
              </div>

              {cloudSync.isSignedIn && cloudSync.emailVerified && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={cloudSync.syncBusy}
                    onClick={() => {
                      void cloudSync.onPushLocalToCloud();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] disabled:opacity-60 text-white font-semibold text-xs transition-colors cursor-pointer"
                  >
                    {cloudSync.syncBusy ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    Push Device to Cloud
                  </button>
                  <button
                    type="button"
                    disabled={cloudSync.syncBusy}
                    onClick={() => {
                      void cloudSync.onPullCloudToLocal();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#E0F4FF] hover:bg-[#C9ECFF] disabled:opacity-60 text-[#0369A1] font-semibold text-xs transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Pull Cloud to Device
                  </button>
                </div>
              )}

              {cloudSync.syncNotice && (
                <div
                  className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs ${
                    cloudSync.syncStatus === 'conflict'
                      ? 'bg-amber-50 border border-amber-200 text-amber-800'
                      : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                  }`}
                >
                  {cloudSync.syncStatus === 'conflict' ? (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <Check className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{cloudSync.syncNotice}</span>
                </div>
              )}

              {(cloudSync.authError || cloudSync.syncError) && (
                <div className="flex items-start gap-2 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{cloudSync.syncError || cloudSync.authError}</span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-[#F0F9FF] border border-[#C9ECFF] p-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-white text-[#31b5ff] border border-[#C9ECFF] flex items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-xs font-semibold text-[#0369A1] uppercase tracking-wide">
                  Offline App Storage
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  All cashflow data is saved directly on this device for offline access. Export a
                  JSON backup anytime to transfer or safeguard your records.
                </p>
              </div>
            </div>
            <PWAInstallButton variant="settings" />
          </div>

          <div className="space-y-3">
            <div>
              <h2 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                Full JSON Backup
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Export or restore all data — transactions, saved loans, cards, events, business
                matters, finance records, tags, and settings.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                {downloaded ? (
                  <>
                    <Check className="w-4 h-4" />
                    Downloaded All Data
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Download Full .json Backup
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#E0F4FF] hover:bg-[#C9ECFF] text-[#0369A1] font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" />
                    Copied JSON
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy JSON
                  </>
                )}
              </button>
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* Static HTML & ZIP Export for Google Stitch */}
          <div className="space-y-3">
            <div>
              <h2 className="text-xs font-semibold text-gray-600 uppercase tracking-wide">
                Stitch HTML Export
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Download standalone static HTML screens or a ready-to-import ZIP bundle for Stitch.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href="/stitch-export/lipe-stitch-export.zip"
                download="lipe-stitch-export.zip"
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-full lg-btn-primary font-semibold text-xs sm:text-sm transition-transform active:scale-95"
              >
                <FolderArchive className="w-4 h-4" />
                Download Stitch Bundle (.zip)
              </a>
              <a
                href="/stitch-export/lipe-stitch-all.html"
                download="lipe-stitch-all.html"
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[14px] lg-btn-secondary font-semibold text-xs sm:text-sm transition-transform active:scale-95"
              >
                <FileCode2 className="w-4 h-4" />
                Full App (.html)
              </a>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {[
                { file: 'screen-finance-cards.html', label: 'Finance 3D Cards (.html)' },
                { file: 'screen-card-detail.html', label: 'Card Detail (.html)' },
                { file: 'screen-home.html', label: 'Home (.html)' },
                { file: 'screen-cashflow.html', label: 'Cashflow (.html)' },
              ].map((item) => (
                <a
                  key={item.file}
                  href={`/stitch-export/${item.file}`}
                  download={item.file}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F8FC] hover:bg-[#E0F4FF] text-[#0369A1] text-xs font-medium transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  {item.label}
                </a>
              ))}
            </div>
          </div>

          <hr className="border-slate-200" />

          <form onSubmit={handlePasteImport} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-gray-600">Import JSON Data</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Replaces current data and anchors to the earliest month found in the JSON.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#E0F4FF] hover:bg-[#C9ECFF] text-[#0369A1] text-xs font-semibold transition-colors cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Upload .json File
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <textarea
              rows={5}
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                setImportError(null);
                setBackupSuccessMsg(null);
              }}
              placeholder="Paste exported Cashflow JSON here..."
              className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-gray-600 placeholder:text-gray-400 focus:outline-none focus:border-[#31b5ff]"
            />

            {importError && (
              <div className="flex items-center gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            {backupSuccessMsg && (
              <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                {backupSuccessMsg}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="px-4 py-2.5 min-h-[44px] rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
              >
                Import & Replace Cashflow
              </button>
            </div>
          </form>

          <hr className="border-slate-200" />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-rose-50/70 border border-rose-200 p-4">
            <div>
              <h3 className="text-xs font-semibold text-[#ff0000]">Reset Workspace</h3>
              <p className="text-xs text-gray-600 mt-0.5">
                Clear all {state.transactions.length} transactions and return to the blank
                onboarding screen.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-[#ff0000] hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All Data
            </button>
          </div>
        </div>
      )}
      </section>

      {/* Events Sheet (between Profile and Tags) */}
      {onSaveCalendarEvent && onDeleteCalendarEvent && (
        <MeEventsSheet
          events={state.calendarEvents ?? []}
          todayKey={effectiveTodayKey}
          calendarEnabled={state.calendarEnabled !== false}
          onSaveEvent={onSaveCalendarEvent}
          onDeleteEvent={onDeleteCalendarEvent}
        />
      )}

      {/* Tags Section Header + Apps Card */}
      <div className="space-y-2.5">
        <h2 className="font-poppins text-sm sm:text-base font-bold tracking-wide text-[#31b5ff] uppercase text-center">
          TAGS
        </h2>

        {/* Apps Section */}
        {minimizedTagSheets.apps ? (
          <div
            role="button"
            tabIndex={0}
            aria-expanded={false}
            aria-label="Expand apps sheet"
            onClick={() => toggleTagSheetMinimized('apps')}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggleTagSheetMinimized('apps');
              }
            }}
            className="rounded-[24px] lg-sheet lg-refract-edge px-4 sm:px-6 py-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/60 transition-colors"
          >
            <h2 className="font-display text-sm sm:text-base font-bold tracking-wide text-[#31b5ff] uppercase">
              apps
            </h2>
            <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
              {savingsApps.length} savings · {debtApps.length} debt
            </span>
          </div>
        ) : (
        <section className="rounded-[28px] lg-sheet lg-refract-edge p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm sm:text-base font-bold tracking-wide text-[#31b5ff] uppercase">
            apps
          </h2>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="Minimize apps sheet"
              title="Minimize apps sheet"
              onClick={() => toggleTagSheetMinimized('apps')}
              className="w-9 h-9 rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={deleteSection === 'apps' ? 'Exit delete apps mode' : 'Delete apps'}
              aria-pressed={deleteSection === 'apps'}
              title={deleteSection === 'apps' ? 'Done deleting apps' : 'Delete apps'}
              onClick={() => toggleDeleteSection('apps')}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                deleteSection === 'apps'
                  ? 'bg-rose-100 border-[#ff0000] text-[#ff0000] ring-2 ring-[#ff0000]/20'
                  : 'bg-rose-50/70 border-rose-200 text-[#ff0000] hover:bg-rose-100'
              }`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-3 sm:gap-6">
          {/* Left Side: Savings */}
          <div className="space-y-3 min-w-0">
            <h3 className="text-xs font-bold tracking-wide text-[#0284C7] uppercase text-center">
              Savings
            </h3>
            <div className="flex flex-wrap items-start justify-center gap-3 sm:gap-4">
              {savingsApps.map((app) => (
                <div
                  key={app.id}
                  className="relative group flex flex-col items-center gap-1.5 w-14 sm:w-16"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (deleteSection === 'apps') return;
                      setInspectingTag({ kind: 'app', id: app.id });
                    }}
                    className={`flex flex-col items-center gap-1.5 w-full ${
                      deleteSection === 'apps' ? 'cursor-default' : 'cursor-pointer'
                    }`}
                    title={`${app.name} (Savings)`}
                  >
                    <UserAppLogo
                      app={app}
                      sizeClass={`w-12 h-12 sm:w-14 sm:h-14 transition-transform ${
                        deleteSection === 'apps' ? '' : 'group-hover:scale-105 group-active:scale-95'
                      }`}
                      textClass="text-xs sm:text-sm font-bold"
                    />
                    <span className="text-xs font-semibold text-gray-600 text-center w-full truncate">
                      {app.name}
                    </span>
                  </button>

                  {deleteSection === 'apps' && (
                    <button
                      type="button"
                      aria-label={`Delete ${app.name}`}
                      onClick={() =>
                        setPendingDeleteItem({ section: 'apps', id: app.id, name: app.name })
                      }
                      className="absolute -top-1.5 -right-0.5 z-10 w-6 h-6 rounded-full bg-[#ff0000] hover:bg-red-700 text-white border-2 border-white shadow-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-110 active:scale-95"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={2.75} />
                    </button>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={() => openNewAppModal('savings')}
                className="group flex flex-col items-center gap-1.5 w-14 sm:w-16 cursor-pointer"
              >
                <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 group-hover:border-[#31b5ff] group-hover:bg-[#E0F4FF]/40 flex items-center justify-center transition-colors">
                  <Plus className="w-5 h-5 text-slate-500 group-hover:text-[#0284C7]" />
                </span>
                <span className="text-xs font-medium text-slate-600 group-hover:text-[#0284C7] text-center">
                  add app
                </span>
              </button>
            </div>
          </div>

          {/* Thin Sky-Blue Vertical Separator */}
          <div
            className="w-px bg-[#31b5ff]/60 rounded-full self-stretch my-1"
            aria-hidden="true"
          />

          {/* Right Side: Debt */}
          <div className="space-y-3 min-w-0">
            <h3 className="text-xs font-bold tracking-wide text-[#ff0000] uppercase text-center">
              Debt
            </h3>
            <div className="flex flex-wrap items-start justify-center gap-3 sm:gap-4">
              {debtApps.map((app) => (
                <div
                  key={app.id}
                  className="relative group flex flex-col items-center gap-1.5 w-14 sm:w-16"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (deleteSection === 'apps') return;
                      setInspectingTag({ kind: 'app', id: app.id });
                    }}
                    className={`flex flex-col items-center gap-1.5 w-full ${
                      deleteSection === 'apps' ? 'cursor-default' : 'cursor-pointer'
                    }`}
                    title={[
                      `${app.name} (Debt)`,
                      app.creditLimit !== undefined ? `Limit ${formatPeso(app.creditLimit)}` : null,
                      app.statementDay !== undefined ? `Statement: Day ${app.statementDay}` : null,
                      app.dueDay !== undefined ? `Due: Day ${app.dueDay}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  >
                    <UserAppLogo
                      app={app}
                      sizeClass={`w-12 h-12 sm:w-14 sm:h-14 transition-transform ${
                        deleteSection === 'apps' ? '' : 'group-hover:scale-105 group-active:scale-95'
                      }`}
                      textClass="text-xs sm:text-sm font-bold"
                    />
                    <span className="text-xs font-semibold text-gray-600 text-center w-full truncate">
                      {app.name}
                    </span>
                    {app.creditLimit !== undefined && (
                      <span className="text-[10px] font-mono tabular-nums text-slate-500 leading-none truncate w-full text-center">
                        {formatPeso(app.creditLimit)}
                      </span>
                    )}
                    {(app.statementDay !== undefined || app.dueDay !== undefined) && (
                      <span className="text-[9px] font-mono tabular-nums text-slate-400 leading-none truncate w-full text-center">
                        {[
                          app.statementDay !== undefined ? `S:${app.statementDay}` : null,
                          app.dueDay !== undefined ? `D:${app.dueDay}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </button>

                  {deleteSection === 'apps' && (
                    <button
                      type="button"
                      aria-label={`Delete ${app.name}`}
                      onClick={() =>
                        setPendingDeleteItem({ section: 'apps', id: app.id, name: app.name })
                      }
                      className="absolute -top-1.5 -right-0.5 z-10 w-6 h-6 rounded-full bg-[#ff0000] hover:bg-red-700 text-white border-2 border-white shadow-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-110 active:scale-95"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={2.75} />
                    </button>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={() => openNewAppModal('debt')}
                className="group flex flex-col items-center gap-1.5 w-14 sm:w-16 cursor-pointer"
              >
                <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 group-hover:border-[#31b5ff] group-hover:bg-[#E0F4FF]/40 flex items-center justify-center transition-colors">
                  <Plus className="w-5 h-5 text-slate-500 group-hover:text-[#0284C7]" />
                </span>
                <span className="text-xs font-medium text-slate-600 group-hover:text-[#0284C7] text-center">
                  add app
                </span>
              </button>
            </div>
          </div>
        </div>
        </section>
        )}
      </div>

      {/* Categories Section */}
      {minimizedTagSheets.categories ? (
        <div
          role="button"
          tabIndex={0}
          aria-expanded={false}
          aria-label="Expand categories sheet"
          onClick={() => toggleTagSheetMinimized('categories')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleTagSheetMinimized('categories');
            }
          }}
          className="rounded-[24px] lg-sheet lg-refract-edge px-4 sm:px-6 py-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/60 transition-colors"
        >
          <h2 className="font-display text-sm sm:text-base font-bold tracking-wide text-[#31b5ff] uppercase">
            categories
          </h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
            {savedCategories.length} {savedCategories.length === 1 ? 'category' : 'categories'}
          </span>
        </div>
      ) : (
      <section className="rounded-[28px] lg-sheet lg-refract-edge p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm sm:text-base font-bold tracking-wide text-[#31b5ff] uppercase">
            categories
          </h2>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="Minimize categories sheet"
              title="Minimize categories sheet"
              onClick={() => toggleTagSheetMinimized('categories')}
              className="w-9 h-9 rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={
                deleteSection === 'categories' ? 'Exit delete categories mode' : 'Delete categories'
              }
              aria-pressed={deleteSection === 'categories'}
              title={
                deleteSection === 'categories' ? 'Done deleting categories' : 'Delete categories'
              }
              onClick={() => toggleDeleteSection('categories')}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                deleteSection === 'categories'
                  ? 'bg-rose-100 border-[#ff0000] text-[#ff0000] ring-2 ring-[#ff0000]/20'
                  : 'bg-rose-50/70 border-rose-200 text-[#ff0000] hover:bg-rose-100'
              }`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          className={`flex flex-wrap items-start justify-center gap-3 sm:gap-4 ${
            savedCategories.length === 0 ? 'py-2' : ''
          }`}
        >
          {savedCategories.map((cat) => {
            const matchedEssential = getEssentialById(cat.iconId) ?? matchEssentialByName(cat.name);
            const tileColor = SKYBLUE_THEME_COLOR;

            return (
              <div
                key={cat.id}
                className="relative group flex flex-col items-center gap-1.5 w-14 sm:w-16"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (deleteSection === 'categories') return;
                    setInspectingTag({ kind: 'category', id: cat.id });
                  }}
                  className={`flex flex-col items-center gap-1.5 w-full ${
                    deleteSection === 'categories' ? 'cursor-default' : 'cursor-pointer'
                  }`}
                  title={cat.description ? `${cat.name} — ${cat.description}` : cat.name}
                >
                  {matchedEssential ? (
                    <span
                      className={`relative w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden shadow-xs flex items-center justify-center transition-transform bg-[#EBF7FF] border border-[#C9ECFF] ${
                        deleteSection === 'categories'
                          ? ''
                          : 'group-hover:scale-105 group-active:scale-95'
                      }`}
                    >
                      <svg viewBox="0 0 56 56" className="absolute inset-0 w-full h-full">
                        <rect width="56" height="56" rx="16" fill={tileColor} />
                      </svg>
                      <CategoryLogoGlyph
                        iconId={matchedEssential.id}
                        categoryName={cat.name}
                        className="relative w-6 h-6 sm:w-7 sm:h-7 text-white"
                      />
                    </span>
                  ) : (
                    <span
                      className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 flex items-center justify-center transition-colors ${
                        deleteSection === 'categories'
                          ? ''
                          : 'group-hover:border-[#31b5ff] group-hover:bg-[#E0F4FF]/30'
                      }`}
                    >
                      <span className="text-[10px] font-medium text-slate-400">no logo</span>
                    </span>
                  )}
                  <span className="text-xs font-semibold text-gray-600 text-center w-full truncate">
                    {cat.name}
                  </span>
                </button>

                {deleteSection === 'categories' && (
                  <button
                    type="button"
                    aria-label={`Delete ${cat.name}`}
                    onClick={() =>
                      setPendingDeleteItem({
                        section: 'categories',
                        id: cat.id,
                        name: cat.name,
                      })
                    }
                    className="absolute -top-1.5 -right-0.5 z-10 w-6 h-6 rounded-full bg-[#ff0000] hover:bg-red-700 text-white border-2 border-white shadow-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-110 active:scale-95"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={2.75} />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setEditingCategory(null);
              setCategoryModalOpen(true);
            }}
            className="group flex flex-col items-center gap-1.5 w-14 sm:w-16 cursor-pointer"
          >
            <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 group-hover:border-[#31b5ff] group-hover:bg-[#E0F4FF]/40 flex items-center justify-center transition-colors">
              <Plus className="w-5 h-5 text-slate-500 group-hover:text-[#0284C7]" />
            </span>
            <span className="text-xs font-medium text-slate-600 group-hover:text-[#0284C7] text-center leading-tight">
              add category
            </span>
          </button>
        </div>
      </section>
      )}

      {/* Friends Section */}
      {minimizedTagSheets.friends ? (
        <div
          role="button"
          tabIndex={0}
          aria-expanded={false}
          aria-label="Expand friends sheet"
          onClick={() => toggleTagSheetMinimized('friends')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleTagSheetMinimized('friends');
            }
          }}
          className="rounded-[24px] lg-sheet lg-refract-edge px-4 sm:px-6 py-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-white/60 transition-colors"
        >
          <h2 className="font-display text-sm sm:text-base font-bold tracking-wide text-[#31b5ff] uppercase">
            friends
          </h2>
          <span className="text-xs font-medium text-slate-500 tabular-nums whitespace-nowrap">
            {savedFriends.length} {savedFriends.length === 1 ? 'friend' : 'friends'}
          </span>
        </div>
      ) : (
      <section className="rounded-[28px] lg-sheet lg-refract-edge p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-sm sm:text-base font-bold tracking-wide text-[#31b5ff] uppercase">
            friends
          </h2>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label="Minimize friends sheet"
              title="Minimize friends sheet"
              onClick={() => toggleTagSheetMinimized('friends')}
              className="w-9 h-9 rounded-xl bg-white/80 hover:bg-white border border-slate-200/90 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <Minimize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label={deleteSection === 'friends' ? 'Exit delete friends mode' : 'Delete friends'}
              aria-pressed={deleteSection === 'friends'}
              title={deleteSection === 'friends' ? 'Done deleting friends' : 'Delete friends'}
              onClick={() => toggleDeleteSection('friends')}
              className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                deleteSection === 'friends'
                  ? 'bg-rose-100 border-[#ff0000] text-[#ff0000] ring-2 ring-[#ff0000]/20'
                  : 'bg-rose-50/70 border-rose-200 text-[#ff0000] hover:bg-rose-100'
              }`}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          className={`flex flex-wrap items-start justify-center gap-3 sm:gap-4 ${
            savedFriends.length === 0 ? 'py-2' : ''
          }`}
        >
          {savedFriends.map((friend) => (
            <div
              key={friend.id}
              className="relative group flex flex-col items-center gap-1.5 w-14 sm:w-16"
            >
              <button
                type="button"
                onClick={() => {
                  if (deleteSection === 'friends') return;
                  setInspectingTag({ kind: 'friend', id: friend.id });
                }}
                className={`flex flex-col items-center gap-1.5 w-full ${
                  deleteSection === 'friends' ? 'cursor-default' : 'cursor-pointer'
                }`}
                title={friend.name}
              >
                <span
                  className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden shadow-xs flex items-center justify-center transition-transform ${
                    deleteSection === 'friends'
                      ? ''
                      : 'group-hover:scale-105 group-active:scale-95'
                  }`}
                >
                  <FunnyHumanAvatar logoId={friend.logoId} className="w-full h-full" />
                </span>
                <span className="text-xs font-semibold text-gray-600 text-center w-full truncate">
                  {friend.name}
                </span>
              </button>

              {deleteSection === 'friends' && (
                <button
                  type="button"
                  aria-label={`Delete ${friend.name}`}
                  onClick={() =>
                    setPendingDeleteItem({
                      section: 'friends',
                      id: friend.id,
                      name: friend.name,
                    })
                  }
                  className="absolute -top-1.5 -right-0.5 z-10 w-6 h-6 rounded-full bg-[#ff0000] hover:bg-red-700 text-white border-2 border-white shadow-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-110 active:scale-95"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2.75} />
                </button>
              )}
            </div>
          ))}

          <button
            type="button"
            onClick={() => {
              setEditingFriend(null);
              setFriendModalOpen(true);
            }}
            className="group flex flex-col items-center gap-1.5 w-14 sm:w-16 cursor-pointer"
          >
            <span className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 group-hover:border-[#31b5ff] group-hover:bg-[#E0F4FF]/40 flex items-center justify-center transition-colors">
              <Plus className="w-5 h-5 text-slate-500 group-hover:text-[#0284C7]" />
            </span>
            <span className="text-xs font-medium text-slate-600 group-hover:text-[#0284C7] text-center leading-tight">
              add friends
            </span>
          </button>
        </div>
      </section>
      )}

      <AppAccountModal
        isOpen={appModalOpen}
        editingApp={editingApp}
        defaultKind={defaultAppKind}
        onClose={() => {
          setAppModalOpen(false);
          setEditingApp(null);
        }}
        onSave={onSaveApp}
        onDelete={onDeleteApp}
      />

      <CategoryModal
        isOpen={categoryModalOpen}
        editingCategory={editingCategory}
        onClose={() => {
          setCategoryModalOpen(false);
          setEditingCategory(null);
        }}
        onSave={onSaveCategory}
        onDelete={onDeleteCategory}
      />

      <FriendModal
        isOpen={friendModalOpen}
        editingFriend={editingFriend}
        onClose={() => {
          setFriendModalOpen(false);
          setEditingFriend(null);
        }}
        onSave={onSaveFriend}
        onDelete={onDeleteFriend}
      />

      <ProfileEditModal
        isOpen={profileModalOpen}
        profile={state.profile ?? { name: '' }}
        salaries={salaries}
        onClose={() => setProfileModalOpen(false)}
        onSave={onUpdateProfile}
        onSaveSalary={onSaveSalary}
        onDeleteSalary={onDeleteSalary}
        onNavigateToLedger={onNavigateToLedger}
      />

      <TagTransactionsModal
        target={resolvedInspectTarget}
        transactions={state.transactions ?? []}
        onClose={() => setInspectingTag(null)}
        onEditTag={(target) => {
          setInspectingTag(null);
          if (target.kind === 'app') {
            setEditingApp(target.app);
            setAppModalOpen(true);
          } else if (target.kind === 'category') {
            setEditingCategory(target.category);
            setCategoryModalOpen(true);
          } else {
            setEditingFriend(target.friend);
            setFriendModalOpen(true);
          }
        }}
      />

      <ConfirmDeleteModal
        isOpen={pendingDeleteItem !== null}
        title="Confirm Delete"
        message={
          pendingDeleteItem ? (
            <>
              Are you sure you want to delete{' '}
              <span className="font-semibold text-gray-600">
                &ldquo;{pendingDeleteItem.name}&rdquo;
              </span>
              ?
            </>
          ) : null
        }
        onCancel={() => setPendingDeleteItem(null)}
        onConfirm={handleConfirmDeleteItem}
      />

      <ConfirmDeleteModal
        isOpen={confirmReset}
        title="Clear All Data?"
        message={
          <>
            Are you sure you want to clear all{' '}
            <span className="font-semibold text-gray-600">
              {state.transactions.length} transactions
            </span>{' '}
            and reset your workspace?
          </>
        }
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          onResetAll();
          setConfirmReset(false);
        }}
      />
    </div>
  );
};
