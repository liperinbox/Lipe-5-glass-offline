import React from 'react';
import {
  Coffee,
  Footprints,
  Gem,
  Headphones,
  Home,
  Laptop,
  Package,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  SprayCan,
  Utensils,
  Watch,
} from 'lucide-react';
import { SellItemLogoId } from '../types/ledger';

export interface SellItemLogoOption {
  id: SellItemLogoId;
  label: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
}

export const SELL_ITEM_LOGO_OPTIONS: SellItemLogoOption[] = [
  {
    id: 'perfume',
    label: 'Perfume',
    bgClass: 'bg-fuchsia-50',
    textClass: 'text-fuchsia-600',
    borderClass: 'border-fuchsia-200',
  },
  {
    id: 'phone',
    label: 'Phone',
    bgClass: 'bg-sky-50',
    textClass: 'text-sky-600',
    borderClass: 'border-sky-200',
  },
  {
    id: 'accessories',
    label: 'Accessories',
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-600',
    borderClass: 'border-amber-200',
  },
  {
    id: 'watch',
    label: 'Watch',
    bgClass: 'bg-slate-100',
    textClass: 'text-slate-700',
    borderClass: 'border-slate-200',
  },
  {
    id: 'bag',
    label: 'Bag',
    bgClass: 'bg-rose-50',
    textClass: 'text-rose-600',
    borderClass: 'border-rose-200',
  },
  {
    id: 'shoes',
    label: 'Shoes',
    bgClass: 'bg-orange-50',
    textClass: 'text-orange-600',
    borderClass: 'border-orange-200',
  },
  {
    id: 'clothing',
    label: 'Clothing',
    bgClass: 'bg-indigo-50',
    textClass: 'text-indigo-600',
    borderClass: 'border-indigo-200',
  },
  {
    id: 'cosmetics',
    label: 'Beauty',
    bgClass: 'bg-pink-50',
    textClass: 'text-pink-600',
    borderClass: 'border-pink-200',
  },
  {
    id: 'electronics',
    label: 'Gadgets',
    bgClass: 'bg-cyan-50',
    textClass: 'text-cyan-700',
    borderClass: 'border-cyan-200',
  },
  {
    id: 'headphones',
    label: 'Audio',
    bgClass: 'bg-violet-50',
    textClass: 'text-violet-600',
    borderClass: 'border-violet-200',
  },
  {
    id: 'food',
    label: 'Food',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-600',
    borderClass: 'border-emerald-200',
  },
  {
    id: 'coffee',
    label: 'Drinks',
    bgClass: 'bg-yellow-50',
    textClass: 'text-yellow-700',
    borderClass: 'border-yellow-200',
  },
  {
    id: 'home',
    label: 'Home',
    bgClass: 'bg-teal-50',
    textClass: 'text-teal-600',
    borderClass: 'border-teal-200',
  },
  {
    id: 'box',
    label: 'Other',
    bgClass: 'bg-stone-100',
    textClass: 'text-stone-600',
    borderClass: 'border-stone-200',
  },
];

export const VALID_SELL_ITEM_LOGO_IDS = new Set<SellItemLogoId>(
  SELL_ITEM_LOGO_OPTIONS.map((opt) => opt.id)
);

export function getSellItemLogoOption(logoId?: string): SellItemLogoOption {
  return (
    SELL_ITEM_LOGO_OPTIONS.find((opt) => opt.id === logoId) ??
    SELL_ITEM_LOGO_OPTIONS[SELL_ITEM_LOGO_OPTIONS.length - 1]
  );
}

export const SellItemLogoBadge: React.FC<{
  logoId?: SellItemLogoId;
  sizeClass?: string;
  iconClass?: string;
}> = ({ logoId = 'box', sizeClass = 'w-9 h-9', iconClass = 'w-4 h-4' }) => {
  const opt = getSellItemLogoOption(logoId);

  const renderIcon = () => {
    switch (opt.id) {
      case 'perfume':
        return <SprayCan className={iconClass} strokeWidth={2} />;
      case 'phone':
        return <Smartphone className={iconClass} strokeWidth={2} />;
      case 'accessories':
        return <Gem className={iconClass} strokeWidth={2} />;
      case 'watch':
        return <Watch className={iconClass} strokeWidth={2} />;
      case 'bag':
        return <ShoppingBag className={iconClass} strokeWidth={2} />;
      case 'shoes':
        return <Footprints className={iconClass} strokeWidth={2} />;
      case 'clothing':
        return <Shirt className={iconClass} strokeWidth={2} />;
      case 'cosmetics':
        return <Sparkles className={iconClass} strokeWidth={2} />;
      case 'electronics':
        return <Laptop className={iconClass} strokeWidth={2} />;
      case 'headphones':
        return <Headphones className={iconClass} strokeWidth={2} />;
      case 'food':
        return <Utensils className={iconClass} strokeWidth={2} />;
      case 'coffee':
        return <Coffee className={iconClass} strokeWidth={2} />;
      case 'home':
        return <Home className={iconClass} strokeWidth={2} />;
      default:
        return <Package className={iconClass} strokeWidth={2} />;
    }
  };

  return (
    <span
      title={opt.label}
      className={`${sizeClass} rounded-xl border ${opt.bgClass} ${opt.borderClass} ${opt.textClass} inline-flex items-center justify-center shrink-0`}
    >
      {renderIcon()}
    </span>
  );
};
