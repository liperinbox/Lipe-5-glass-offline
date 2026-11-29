import React from 'react';
import {
  Banknote,
  Bus,
  Car,
  Coffee,
  CreditCard,
  Droplets,
  Dumbbell,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  HandHeart,
  HeartPulse,
  Home,
  Landmark,
  PawPrint,
  Pill,
  Plane,
  Receipt,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tv,
  Users,
  Utensils,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export interface EssentialCategory {
  id: string;
  label: string;
  icon: LucideIcon;
  keywords: string[];
}

export const SKYBLUE_THEME_COLOR = '#31b5ff';

export const ESSENTIAL_CATEGORIES: EssentialCategory[] = [
  {
    id: 'food',
    label: 'Food',
    icon: Utensils,
    keywords: ['food', 'meal', 'eat', 'dining', 'lunch', 'dinner', 'breakfast', 'restaurant'],
  },
  {
    id: 'groceries',
    label: 'Groceries',
    icon: ShoppingCart,
    keywords: ['grocer', 'supermarket', 'market', 'pantry', 'palengke'],
  },
  {
    id: 'electricity',
    label: 'Electricity',
    icon: Zap,
    keywords: ['electric', 'power', 'meralco', 'kuryente', 'kwh', 'light'],
  },
  {
    id: 'water',
    label: 'Water',
    icon: Droplets,
    keywords: ['water', 'maynilad', 'manila water', 'tubig', 'drinking'],
  },
  {
    id: 'rent',
    label: 'Rent',
    icon: Home,
    keywords: ['rent', 'house', 'apartment', 'condo', 'boarding', 'mortgage', 'housing'],
  },
  {
    id: 'bills',
    label: 'Bills',
    icon: Receipt,
    keywords: ['bill', 'utility', 'utilities', 'invoice', 'statement', 'due'],
  },
  {
    id: 'internet',
    label: 'Internet',
    icon: Wifi,
    keywords: ['internet', 'wifi', 'wi-fi', 'fiber', 'broadband', 'pldt', 'converge', 'globe'],
  },
  {
    id: 'mobile',
    label: 'Mobile Load',
    icon: Smartphone,
    keywords: ['mobile', 'phone', 'load', 'data', 'sim', 'postpaid', 'prepaid', 'cell'],
  },
  {
    id: 'transport',
    label: 'Transport',
    icon: Bus,
    keywords: ['transport', 'commute', 'bus', 'jeep', 'train', 'mrt', 'lrt', 'grab', 'taxi', 'fare'],
  },
  {
    id: 'fuel',
    label: 'Fuel & Gas',
    icon: Fuel,
    keywords: ['fuel', 'gas', 'gasoline', 'diesel', 'petrol', 'station'],
  },
  {
    id: 'car',
    label: 'Car / Auto',
    icon: Car,
    keywords: ['car', 'auto', 'vehicle', 'parking', 'toll', 'maintenance', 'motor'],
  },
  {
    id: 'health',
    label: 'Health',
    icon: HeartPulse,
    keywords: ['health', 'medical', 'hospital', 'clinic', 'doctor', 'dental', 'checkup'],
  },
  {
    id: 'medicine',
    label: 'Medicine',
    icon: Pill,
    keywords: ['medicine', 'meds', 'pharmacy', 'drug', 'vitamin', 'prescription'],
  },
  {
    id: 'insurance',
    label: 'Insurance',
    icon: ShieldCheck,
    keywords: ['insurance', 'policy', 'hmo', 'philhealth', 'sss', 'life'],
  },
  {
    id: 'education',
    label: 'Education',
    icon: GraduationCap,
    keywords: ['education', 'school', 'tuition', 'books', 'course', 'study', 'class'],
  },
  {
    id: 'shopping',
    label: 'Shopping',
    icon: ShoppingBag,
    keywords: ['shopping', 'shop', 'mall', 'online', 'shopee', 'lazada', 'order'],
  },
  {
    id: 'clothing',
    label: 'Clothing',
    icon: Shirt,
    keywords: ['cloth', 'clothes', 'apparel', 'shirt', 'shoes', 'wear', 'outfit'],
  },
  {
    id: 'coffee',
    label: 'Coffee & Snacks',
    icon: Coffee,
    keywords: ['coffee', 'cafe', 'snack', 'tea', 'milk tea', 'drink', 'bakery'],
  },
  {
    id: 'subscriptions',
    label: 'Subscriptions',
    icon: Tv,
    keywords: ['subscription', 'netflix', 'spotify', 'youtube', 'streaming', 'app', 'membership'],
  },
  {
    id: 'debt',
    label: 'Debt / Loan',
    icon: CreditCard,
    keywords: ['debt', 'loan', 'credit', 'card', 'installment', 'amortization', 'repay'],
  },
  {
    id: 'family',
    label: 'Family',
    icon: Users,
    keywords: ['family', 'parents', 'kids', 'child', 'allowance', 'support', 'baby'],
  },
  {
    id: 'pets',
    label: 'Pets',
    icon: PawPrint,
    keywords: ['pet', 'dog', 'cat', 'vet', 'kibble', 'fur'],
  },
  {
    id: 'repair',
    label: 'Home Repair',
    icon: Wrench,
    keywords: ['repair', 'fix', 'hardware', 'plumbing', 'appliance', 'tools'],
  },
  {
    id: 'laundry',
    label: 'Laundry',
    icon: Sparkles,
    keywords: ['laundry', 'clean', 'detergent', 'wash', 'soap', 'hygiene', 'toiletries'],
  },
  {
    id: 'fitness',
    label: 'Fitness',
    icon: Dumbbell,
    keywords: ['fitness', 'gym', 'workout', 'sport', 'yoga', 'run'],
  },
  {
    id: 'travel',
    label: 'Travel',
    icon: Plane,
    keywords: ['travel', 'trip', 'flight', 'hotel', 'vacation', 'airfare', 'booking'],
  },
  {
    id: 'entertainment',
    label: 'Entertainment',
    icon: Gamepad2,
    keywords: ['entertainment', 'movie', 'cinema', 'game', 'leisure', 'fun', 'concert'],
  },
  {
    id: 'gifts',
    label: 'Gifts',
    icon: Gift,
    keywords: ['gift', 'present', 'birthday', 'party', 'celebration', 'holiday'],
  },
  {
    id: 'charity',
    label: 'Charity / Tithe',
    icon: HandHeart,
    keywords: ['charity', 'tithe', 'donation', 'donate', 'church', 'giving', 'help'],
  },
  {
    id: 'taxes',
    label: 'Taxes & Fees',
    icon: Landmark,
    keywords: ['tax', 'fee', 'bank', 'gov', 'bir', 'permit', 'license', 'transfer'],
  },
  {
    id: 'salary',
    label: 'Salary',
    icon: Banknote,
    keywords: ['salary', 'payroll', 'paycheck', 'wage', 'sweldo', 'sahod', 'payday', 'stipend'],
  },
];

export function getEssentialById(id?: string): EssentialCategory | undefined {
  if (!id) return undefined;
  return ESSENTIAL_CATEGORIES.find((item) => item.id === id);
}

export function matchEssentialByName(name: string): EssentialCategory | undefined {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return undefined;

  const exactLabel = ESSENTIAL_CATEGORIES.find(
    (item) => item.label.toLowerCase() === normalized || item.id === normalized
  );
  if (exactLabel) return exactLabel;

  return ESSENTIAL_CATEGORIES.find((item) =>
    item.keywords.some((kw) => normalized.includes(kw))
  );
}

interface CategoryLogoGlyphProps {
  iconId?: string;
  categoryName?: string;
  className?: string;
}

export const CategoryLogoGlyph: React.FC<CategoryLogoGlyphProps> = ({
  iconId,
  categoryName = '',
  className = 'w-6 h-6',
}) => {
  const essential = getEssentialById(iconId) ?? matchEssentialByName(categoryName);
  if (!essential) return null;
  const Icon = essential.icon;
  return <Icon className={className} strokeWidth={2.1} />;
};
