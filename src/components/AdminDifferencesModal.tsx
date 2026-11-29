import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ClockArrowUp,
  Copy,
  Plus,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { ADMIN_FEATURE_DIFFERENCES } from '../utils/adminAuth';
import {
  AdminFeatureNote,
  createAdminFeatureNote,
  RegisteredUserSummary,
  subscribeToAdminFeatureNotes,
  subscribeToRegisteredUsers,
  updateAdminFeatureNote,
} from '../utils/firestoreLedger';
import { FUNNY_HUMAN_LOGOS, FunnyHumanAvatar } from '../utils/funnyHumanLogos';

interface AdminDifferencesModalProps {
  isOpen: boolean;
  userId: string;
  onClose: () => void;
}

type AdminTab = 'features' | 'users' | 'adder';

const MAX_NOTE_LENGTH = 10000;

function formatRegistrationDate(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms <= 0) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(ms));
}

function resolveUserAvatarId(user: RegisteredUserSummary): string {
  if (user.logoId) return user.logoId;
  let hash = 0;
  for (let i = 0; i < user.uid.length; i += 1) {
    hash = (hash * 31 + user.uid.charCodeAt(i)) >>> 0;
  }
  return FUNNY_HUMAN_LOGOS[hash % FUNNY_HUMAN_LOGOS.length].id;
}

function summarizeFeatureNote(content: string): string {
  const firstLine = content
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  return firstLine ?? 'Feature Plan';
}

export const AdminDifferencesModal: React.FC<AdminDifferencesModalProps> = ({
  isOpen,
  userId,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('features');

  // Tab 2: Registered App Users
  const [users, setUsers] = useState<RegisteredUserSummary[]>([]);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);

  // Tab 3: Dynamic Feature Adder Notes
  const [featureNotes, setFeatureNotes] = useState<AdminFeatureNote[]>([]);
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);

  // Tab 3: Minimalist Note Editor Sub-Window
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [copiedNote, setCopiedNote] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setEditorOpen(false);
      setEditingNoteId(null);
      setNoteDraft('');
      setEditorError(null);
      setCopiedNote(false);
      return;
    }

    setUsersLoaded(false);
    setUsersError(null);
    const unsubUsers = subscribeToRegisteredUsers({
      onData: (list) => {
        setUsers(list);
        setUsersLoaded(true);
      },
      onError: (err) => {
        setUsersError(err.message);
        setUsersLoaded(true);
      },
    });

    setNotesLoaded(false);
    setNotesError(null);
    const unsubNotes = subscribeToAdminFeatureNotes(userId, {
      onData: (notes) => {
        setFeatureNotes(notes);
        setNotesLoaded(true);
      },
      onError: (err) => {
        setNotesError(err.message);
        setNotesLoaded(true);
      },
    });

    return () => {
      unsubUsers();
      unsubNotes();
    };
  }, [isOpen, userId]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editorOpen) {
          setEditorOpen(false);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, editorOpen, onClose]);

  const adminUserCount = useMemo(
    () => users.filter((u) => u.isAdmin).length,
    [users]
  );

  if (!isOpen) return null;

  const tabTitle =
    activeTab === 'features'
      ? 'Admin Features'
      : activeTab === 'users'
        ? 'App Users'
        : 'Future Features';

  const handleOpenNewNote = () => {
    setEditingNoteId(null);
    setNoteDraft('');
    setEditorError(null);
    setCopiedNote(false);
    setEditorOpen(true);
  };

  const handleOpenSavedNote = (note: AdminFeatureNote) => {
    setEditingNoteId(note.id);
    setNoteDraft(note.content);
    setEditorError(null);
    setCopiedNote(false);
    setEditorOpen(true);
  };

  const handleCloseEditor = () => {
    if (savingNote) return;
    setEditorOpen(false);
    setEditingNoteId(null);
    setNoteDraft('');
    setEditorError(null);
    setCopiedNote(false);
  };

  const handleCopyNote = async () => {
    if (!noteDraft) return;
    try {
      await navigator.clipboard.writeText(noteDraft);
      setCopiedNote(true);
      window.setTimeout(() => setCopiedNote(false), 1800);
    } catch {
      try {
        const helper = document.createElement('textarea');
        helper.value = noteDraft;
        helper.setAttribute('readonly', '');
        helper.style.position = 'fixed';
        helper.style.opacity = '0';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
        setCopiedNote(true);
        window.setTimeout(() => setCopiedNote(false), 1800);
      } catch {
        setEditorError('Unable to copy text to clipboard.');
      }
    }
  };

  const handleSaveNote = async () => {
    const trimmed = noteDraft.trim();
    if (!trimmed) {
      setEditorError('Write a feature note before saving.');
      return;
    }

    setSavingNote(true);
    setEditorError(null);
    try {
      if (editingNoteId) {
        await updateAdminFeatureNote(userId, editingNoteId, trimmed);
      } else {
        await createAdminFeatureNote(userId, trimmed);
      }
      setEditorOpen(false);
      setEditingNoteId(null);
      setNoteDraft('');
      setCopiedNote(false);
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'Failed to save feature note.'
      );
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Console"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white text-gray-700 border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[84vh] relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100 shrink-0">
          <h2 className="font-display text-sm font-bold text-[#0076ff] uppercase tracking-wide">
            {tabTitle}
          </h2>

          <button
            type="button"
            aria-label="Close admin window"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#31b5ff]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Clean Three-Icon Tab Navigation */}
        <div
          role="tablist"
          aria-label="Admin sections"
          className="grid grid-cols-3 gap-1.5 px-5 py-2.5 bg-slate-50/75 border-b border-slate-100 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'features'}
            aria-label="Admin Features"
            title="Admin Features"
            onClick={() => setActiveTab('features')}
            className={`h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#31b5ff] ${
              activeTab === 'features'
                ? 'bg-white text-[#0076ff] border border-sky-200 shadow-xs'
                : 'text-slate-500 hover:text-gray-800 hover:bg-white/70 border border-transparent'
            }`}
          >
            <ShieldCheck className="w-5 h-5" />
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'users'}
            aria-label="App Users List"
            title="App Users List"
            onClick={() => setActiveTab('users')}
            className={`h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#31b5ff] ${
              activeTab === 'users'
                ? 'bg-white text-[#0076ff] border border-sky-200 shadow-xs'
                : 'text-slate-500 hover:text-gray-800 hover:bg-white/70 border border-transparent'
            }`}
          >
            <Users className="w-5 h-5" />
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'adder'}
            aria-label="Dynamic Feature Adder"
            title="Dynamic Feature Adder"
            onClick={() => setActiveTab('adder')}
            className={`h-10 rounded-xl flex items-center justify-center transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#31b5ff] ${
              activeTab === 'adder'
                ? 'bg-white text-[#0076ff] border border-sky-200 shadow-xs'
                : 'text-slate-500 hover:text-gray-800 hover:bg-white/70 border border-transparent'
            }`}
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>

        {/* Tab 1: Admin Features Hub */}
        {activeTab === 'features' && (
          <div
            role="tabpanel"
            aria-label="Admin Features"
            className="overflow-y-auto divide-y divide-slate-100 px-5 py-1 flex-1"
          >
            {ADMIN_FEATURE_DIFFERENCES.map((item) => (
              <div key={item.id} className="py-3.5">
                <p className="text-sm font-semibold text-gray-800">{item.title}</p>
                <p className="mt-0.5 text-xs text-slate-500 leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Tab 2: Registered App Users Directory */}
        {activeTab === 'users' && (
          <div
            role="tabpanel"
            aria-label="App Users List"
            className="flex-1 overflow-y-auto flex flex-col"
          >
            {usersLoaded && !usersError && (
              <div className="px-5 py-2.5 border-b border-slate-100 flex items-center gap-2 text-xs text-slate-500 shrink-0">
                <span className="font-mono tabular-nums font-semibold text-gray-700">
                  {users.length}
                </span>
                <span>{users.length === 1 ? 'registered user' : 'registered users'}</span>
                {adminUserCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-[#0076ff] font-medium">
                      {adminUserCount} {adminUserCount === 1 ? 'admin' : 'admins'}
                    </span>
                  </>
                )}
              </div>
            )}

            {usersError && (
              <div className="m-5 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-[#ff0000]">
                {usersError}
              </div>
            )}

            {!usersLoaded ? (
              <div className="divide-y divide-slate-100">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="px-5 py-3 flex items-center gap-3 animate-pulse">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-3.5 w-32 bg-slate-100 rounded" />
                      <div className="h-3 w-20 bg-slate-100 rounded" />
                    </div>
                    <div className="h-3 w-20 bg-slate-100 rounded shrink-0" />
                  </div>
                ))}
              </div>
            ) : users.length === 0 ? (
              <div className="py-12 px-5 text-center text-xs text-slate-400">
                No registered app users found.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {users.map((appUser) => (
                  <li
                    key={appUser.uid}
                    className={`px-5 py-3 flex items-center justify-between gap-3 transition-colors ${
                      appUser.isAdmin
                        ? 'bg-[#E6F5FF] hover:bg-[#DCF0FF]'
                        : 'bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <FunnyHumanAvatar
                        logoId={resolveUserAvatarId(appUser)}
                        className="w-10 h-10 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-sm font-semibold text-gray-800 truncate">
                            {appUser.name}
                          </p>
                          {appUser.isAdmin && (
                            <>
                              <span className="text-slate-300 shrink-0" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-[11px] font-semibold text-[#0076ff] shrink-0">
                                Admin
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate">
                          {appUser.nickname ? `@${appUser.nickname}` : 'No nickname'}
                        </p>
                      </div>
                    </div>

                    <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                      {formatRegistrationDate(appUser.registeredAtMs)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Tab 3: Dynamic Feature Adder (+ Icon -> Red Future-Symbol Lifecycle) */}
        {activeTab === 'adder' && (
          <div
            role="tabpanel"
            aria-label="Dynamic Feature Adder"
            className="flex-1 overflow-y-auto p-5"
          >
            {notesError && (
              <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-[#ff0000]">
                {notesError}
              </div>
            )}

            {!notesLoaded ? (
              <div className="flex flex-wrap gap-4">
                <div className="w-16 h-16 rounded-2xl bg-slate-100 animate-pulse" />
              </div>
            ) : (
              <div className="flex flex-wrap items-start gap-4">
                {featureNotes.map((note) => {
                  const preview = summarizeFeatureNote(note.content);
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => handleOpenSavedNote(note)}
                      aria-label={`Open saved future feature: ${preview}`}
                      title={preview}
                      className="group w-[72px] flex flex-col items-center gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ff0000] rounded-xl"
                    >
                      <span className="w-14 h-14 rounded-2xl bg-rose-50 group-hover:bg-rose-100 border border-rose-200 text-[#ff0000] flex items-center justify-center shadow-xs transition-all group-active:scale-95">
                        <ClockArrowUp className="w-6 h-6" />
                      </span>
                      <span className="w-full text-[11px] font-medium text-slate-600 group-hover:text-gray-900 truncate text-center">
                        {preview}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={handleOpenNewNote}
                  aria-label="Add new upcoming feature"
                  title="Add upcoming feature"
                  className="group w-[72px] flex flex-col items-center gap-1.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#31b5ff] rounded-xl"
                >
                  <span className="w-14 h-14 rounded-2xl bg-[#E0F4FF] group-hover:bg-[#CBEBFF] border border-dashed border-[#31b5ff] text-[#0076ff] flex items-center justify-center transition-all group-active:scale-95">
                    <Plus className="w-6 h-6" />
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 group-hover:text-[#0076ff] whitespace-nowrap">
                    Add
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Minimalist Feature Plan Notepad Sub-Window */}
        {editorOpen && (
          <div
            className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/35 backdrop-blur-[2px] p-4"
            role="dialog"
            aria-modal="true"
            aria-label={editingNoteId ? 'Edit Feature Note' : 'New Feature Note'}
            onClick={handleCloseEditor}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-white text-gray-700 border border-slate-200 shadow-2xl overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
                <div className="flex items-center gap-2 min-w-0">
                  {editingNoteId ? (
                    <ClockArrowUp className="w-4 h-4 text-[#ff0000] shrink-0" />
                  ) : (
                    <Plus className="w-4 h-4 text-[#0076ff] shrink-0" />
                  )}
                  <h3 className="font-display text-xs font-bold uppercase tracking-wider text-gray-700 truncate">
                    {editingNoteId ? 'Saved Feature Plan' : 'New Feature Plan'}
                  </h3>
                </div>

                <button
                  type="button"
                  aria-label="Exit note window"
                  onClick={handleCloseEditor}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3">
                {editorError && (
                  <p className="text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    {editorError}
                  </p>
                )}

                <textarea
                  autoFocus
                  aria-label="Upcoming feature plan note"
                  value={noteDraft}
                  onChange={(e) => {
                    setNoteDraft(e.target.value.slice(0, MAX_NOTE_LENGTH));
                    if (editorError) setEditorError(null);
                  }}
                  placeholder="Write your upcoming feature plan..."
                  rows={8}
                  className="w-full min-h-[190px] rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#31b5ff] focus:outline-none p-3.5 text-sm text-gray-700 placeholder:text-slate-400 leading-relaxed resize-y"
                />

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-[11px] font-mono tabular-nums text-slate-400">
                    {noteDraft.length} / {MAX_NOTE_LENGTH}
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyNote()}
                      disabled={noteDraft.length === 0}
                      className="h-9 px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                      {copiedNote ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-600">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSaveNote()}
                      disabled={savingNote || noteDraft.trim().length === 0}
                      className="h-9 px-4 rounded-xl bg-[#31b5ff] hover:bg-[#18A4F5] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                      {savingNote ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
