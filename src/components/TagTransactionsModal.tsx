import React, { useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit2,
  ReceiptText,
  X,
} from 'lucide-react';
import {
  STATUS_META,
  Transaction,
  TransactionStatus,
  UserApp,
  UserCategory,
  UserFriend,
} from '../types/ledger';
import { formatPeso } from '../utils/currency';
import { getMonthName } from '../utils/date';
import {
  CategoryLogoGlyph,
  SKYBLUE_THEME_COLOR,
  getEssentialById,
  matchEssentialByName,
} from '../utils/categoryEssentials';
import { FunnyHumanAvatar } from '../utils/funnyHumanLogos';
import { UserAppLogo } from '../utils/phAppsCatalog';

export type TagInspectTarget =
  | { kind: 'app'; app: UserApp }
  | { kind: 'category'; category: UserCategory }
  | { kind: 'friend'; friend: UserFriend };

interface TagTransactionsModalProps {
  target: TagInspectTarget | null;
  transactions: Transaction[];
  onClose: () => void;
  onEditTag: (target: TagInspectTarget) => void;
}

function formatReadableDate(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const year = parts[0];
  const monthNum = Number(parts[1]);
  const dayNum = Number(parts[2]);
  if (!Number.isFinite(monthNum) || !Number.isFinite(dayNum)) return dateKey;
  return `${getMonthName(monthNum, true)} ${dayNum}, ${year}`;
}

function renderStatusInline(status: TransactionStatus) {
  if (status === 'confirmed') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        <span>{STATUS_META[status].shortLabel}</span>
      </span>
    );
  }
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600">
        <Clock className="w-3 h-3 shrink-0" />
        <span>{STATUS_META[status].shortLabel}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#ff0000]">
      <AlertCircle className="w-3 h-3 shrink-0" />
      <span>{STATUS_META[status].shortLabel}</span>
    </span>
  );
}

export const TagTransactionsModal: React.FC<TagTransactionsModalProps> = ({
  target,
  transactions,
  onClose,
  onEditTag,
}) => {
  const targetKind = target?.kind ?? null;
  const targetId =
    target?.kind === 'app'
      ? target.app.id
      : target?.kind === 'category'
        ? target.category.id
        : target?.kind === 'friend'
          ? target.friend.id
          : null;

  const filteredTransactions = useMemo(() => {
    if (!targetKind || !targetId) return [];
    return transactions
      .filter((tx) => tx.sourceKind === targetKind && tx.sourceId === targetId)
      .sort((a, b) => {
        if (a.date !== b.date) return a.date > b.date ? -1 : 1;
        return b.createdAt - a.createdAt;
      });
  }, [transactions, targetKind, targetId]);

  const totals = useMemo(() => {
    let inflows = 0;
    let outflows = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'inflow') inflows += tx.amount;
      else outflows += tx.amount;
    }
    return {
      inflows,
      outflows,
      net: inflows - outflows,
    };
  }, [filteredTransactions]);

  if (!target) return null;

  const tagName =
    target.kind === 'app'
      ? target.app.name
      : target.kind === 'category'
        ? target.category.name
        : target.friend.name;

  const subtitleParts: string[] = [];
  if (target.kind === 'app') {
    subtitleParts.push(target.app.kind === 'savings' ? 'Savings App' : 'Debt App');
    if (target.app.kind === 'debt' && target.app.dueDay) {
      subtitleParts.push(`Due ${target.app.dueDay}`);
    }
  } else if (target.kind === 'category') {
    subtitleParts.push('Category');
    if (target.category.description?.trim()) {
      subtitleParts.push(target.category.description.trim());
    }
  } else {
    subtitleParts.push('Friend');
  }

  const renderTargetLogo = () => {
    if (target.kind === 'app') {
      return (
        <UserAppLogo
          app={target.app}
          sizeClass="w-11 h-11 rounded-2xl shrink-0"
          textClass="text-xs font-bold"
        />
      );
    }
    if (target.kind === 'category') {
      const matched =
        getEssentialById(target.category.iconId) ?? matchEssentialByName(target.category.name);
      if (!matched) {
        return (
          <span className="w-11 h-11 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 flex items-center justify-center shrink-0">
            <span className="text-[9px] font-medium text-slate-400">no logo</span>
          </span>
        );
      }
      return (
        <span className="relative w-11 h-11 rounded-2xl overflow-hidden flex items-center justify-center shrink-0 border border-[#C9ECFF] bg-[#EBF7FF]">
          <svg viewBox="0 0 44 44" className="absolute inset-0 w-full h-full">
            <rect width="44" height="44" rx="14" fill={SKYBLUE_THEME_COLOR} />
          </svg>
          <CategoryLogoGlyph
            iconId={matched.id}
            categoryName={target.category.name}
            className="relative w-5 h-5 text-white"
          />
        </span>
      );
    }
    return (
      <span className="w-11 h-11 rounded-2xl overflow-hidden shrink-0">
        <FunnyHumanAvatar logoId={target.friend.logoId} className="w-full h-full" />
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/45 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tag-transactions-title"
        className="w-full sm:max-w-lg max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Tag Logo, Name, Edit Icon, and Close */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {renderTargetLogo()}
            <div className="min-w-0">
              <h2
                id="tag-transactions-title"
                className="font-poppins text-sm sm:text-base font-bold text-[#31b5ff] truncate"
              >
                {tagName}
              </h2>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {subtitleParts.join(' · ')} · {filteredTransactions.length}{' '}
                {filteredTransactions.length === 1 ? 'transaction' : 'transactions'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-label={`Edit ${tagName} settings`}
              title={`Edit ${tagName}`}
              onClick={() => onEditTag(target)}
              className="w-10 h-10 flex items-center justify-center rounded-xl text-[#0284C7] hover:bg-[#E0F4FF] transition-colors cursor-pointer"
            >
              <Edit2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Close transactions modal"
              onClick={onClose}
              className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-400 hover:text-gray-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary Strip when transactions exist */}
        {filteredTransactions.length > 0 && (
          <div className="grid grid-cols-3 divide-x divide-slate-100 bg-slate-50/80 border-b border-slate-100 px-4 py-2.5 shrink-0">
            <div className="pr-2">
              <p className="text-[11px] font-medium text-slate-500">Inflows</p>
              <p className="text-xs sm:text-sm font-mono tabular-nums font-bold text-emerald-700 truncate">
                +{formatPeso(totals.inflows)}
              </p>
            </div>
            <div className="px-2.5">
              <p className="text-[11px] font-medium text-slate-500">Outflows</p>
              <p className="text-xs sm:text-sm font-mono tabular-nums font-bold text-[#ff0000] truncate">
                -{formatPeso(totals.outflows)}
              </p>
            </div>
            <div className="pl-2.5 text-right">
              <p className="text-[11px] font-medium text-slate-500">Net</p>
              <p
                className={`text-xs sm:text-sm font-mono tabular-nums font-bold truncate ${
                  totals.net < 0 ? 'text-[#ff0000]' : 'text-gray-600'
                }`}
              >
                {totals.net >= 0 ? `+${formatPeso(totals.net)}` : formatPeso(totals.net)}
              </p>
            </div>
          </div>
        )}

        {/* Transactions List */}
        <div className="flex-1 overflow-y-auto">
          {filteredTransactions.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-slate-50 border border-slate-200/80 text-slate-400 flex items-center justify-center mx-auto">
                <ReceiptText className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-gray-600">No associated transactions</p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Transactions tagged with <span className="font-semibold">{tagName}</span> will
                appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredTransactions.map((tx) => (
                <li
                  key={tx.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-semibold text-gray-600 truncate">
                      {tx.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums">
                        {formatReadableDate(tx.date)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      {renderStatusInline(tx.status)}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-sm font-mono tabular-nums font-bold ${
                        tx.type === 'inflow' ? 'text-emerald-700' : 'text-[#ff0000]'
                      }`}
                    >
                      {tx.type === 'inflow' ? '+' : '-'}
                      {formatPeso(tx.amount)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
