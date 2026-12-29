export type TransactionType = 'inflow' | 'outflow';

/**
 * Strict Status Markers:
 * - 'confirmed' (✅): Confirmed inflow received / outflow paid
 * - 'pending'   (❓): Pending / future scheduled date
 * - 'missed'    (❌): Missed deadline / defaulted / negative balance warning
 */
export type TransactionStatus = 'confirmed' | 'pending' | 'missed';

export type TransactionSourceKind = 'app' | 'category' | 'friend';

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  type: TransactionType;
  amount: number; // Always positive >= 0
  status: TransactionStatus;
  createdAt: number; // Preserves stable non-sweeping order for same-day entries
  /** Optional link to a recurring Salary rule in the Me tab */
  salaryId?: string;
  /** True if the user manually edited this generated salary row in the ledger */
  salaryEdited?: boolean;
  /** Optional link to an App, Category, or Friend from the Me tab */
  sourceKind?: TransactionSourceKind;
  sourceId?: string;
  /** Optional canonical tag keys (`app:<id>`, `category:<id>`, `friend:<id>`) attached inside Description */
  descriptionTags?: string[];
  /** True when the user hearted/highlighted this transaction row (#FAF7C2) */
  hearted?: boolean;
  /** True when the user hid this transaction row (50% opacity, excluded from balances) */
  hidden?: boolean;
  /** True when this transaction is part of a loan inflow or installment repayment (#fae6ff) */
  isLoan?: boolean;
  /** Shared group identifier connecting a loan inflow with its installment due date outflows */
  loanGroupId?: string;
  /** Optional interest percentage applied to a loan due date installment */
  loanInterestPct?: number;
  /** Optional total borrowed principal for a loan group (stored on due outflows since happening inflow is excluded from Cashflow) */
  loanPrincipalAmount?: number;
  /** Optional total number of installments for a loan group */
  loanTerms?: number;
  /** Optional ID of the admin Card used for this transaction */
  cardId?: string;
  /** Optional ID of the Savings Bank or Loan/Debt UserApp used as payment method (displayed beside Amount in Cashflow) */
  paymentMethodAppId?: string;
  /** True when charged to a Credit Card (deferred from immediate cash/bank deduction) */
  isCardCreditCharge?: boolean;
  /** True when a Credit Loan happening-date inflow is shown in Cashflow in gray for display only (excluded from balance math) */
  isCreditDisplayOnly?: boolean;
  /** Optional Savings Bank UserApp ID where a Cash Loan inflow is stored for live Finance balance syncing */
  loanDepositBankId?: string;
  /** Optional ID of the Credit Card whose statement balance is being paid by this cash/bank outflow */
  cardPaymentForCardId?: string;
  /** Optional link to an admin recurring Automation rule */
  automationId?: string;
  /** Canonical YYYY-MM slot for an automation occurrence (prevents duplicates across weekend Friday shifts) */
  automationMonthKey?: string;
  /** True if the user manually edited this auto-generated automation row in Cashflow */
  automationEdited?: boolean;
  /** Optional linked FinanceBankTransaction ID for bidirectional Finance <-> Cashflow sync */
  linkedFinanceTxId?: string;
  /** Optional Business Loan ID linking synced Cashflow inflow/outflow entries to a Business Loan */
  businessLoanId?: string;
  /** Distinguishes borrower repayment inflow vs credit card/app repayment outflow for a Business Loan */
  businessLoanRole?: 'borrower_inflow' | 'card_outflow';
  /** Optional Sell Business ID linking synced Cashflow credit card charge outflows to a Sell Business */
  sellBusinessId?: string;
  /** Optional Sell Business Batch ID linking a synced Cashflow outflow to a specific Buy Items batch */
  sellBatchId?: string;
  /** Optional CalendarEvent ID linking a synced Cashflow entry to a user Calendar event */
  calendarEventId?: string;
  /** Optional DeficitBankTransaction ID linking a synced Deficit Bank withdrawal inflow in Cashflow */
  deficitBankTxId?: string;
}

export type CardKind = 'credit' | 'debit';

export type CreditCardUsageMode = 'credit' | 'cash_loan' | 'both';

export type CardPresetId =
  | 'credit-obsidian'
  | 'credit-rose'
  | 'credit-amber'
  | 'credit-sky'
  | 'credit-yellow'
  | 'credit-blood'
  | 'debit-coral'
  | 'debit-midnight'
  | 'debit-emerald'
  | 'debit-sky'
  | 'debit-yellow'
  | 'debit-blood';

export interface UserCard {
  id: string;
  presetId: CardPresetId;
  kind: CardKind;
  name: string;
  variantColor: string; // Hex color e.g. #121212, #F8BBD0
  /** Required for Credit Cards */
  creditLimit?: number;
  billingCycleStartDay?: number; // 1..31
  billingCycleEndDay?: number; // 1..31
  statementDay?: number; // 1..31
  dueDay?: number; // 1..31
  /** Days after statement/bill date before payment is due (alternative to fixed dueDay) */
  gracePeriodDays?: number; // 1..90
  /** Default monthly interest percentage (%) for this card (defaults to 0 when omitted) */
  defaultMonthlyInterestPct?: number;
  /** Credit card usage preference: Credit only, Cash Loan only, or Both (defaults to 'both') */
  creditUsageMode?: CreditCardUsageMode;
  /** Linked UserApp ID for Debit Cards */
  linkedAppId?: string;
  /** Per-card Cashflow sync toggle (defaults to true when omitted) */
  cashflowSyncEnabled?: boolean;
  createdAt: number;
}

export interface AutomationRule {
  id: string;
  type: TransactionType;
  tagName: string;
  iconId: string;
  /** Optional linked UserCategory ID so Cashflow rows inherit the exact unified tag */
  categoryId?: string;
  /** Optional linked tag source kind ('app' | 'category' | 'friend') */
  sourceKind?: TransactionSourceKind;
  /** Optional linked entity ID corresponding to sourceKind */
  sourceId?: string;
  /** True when this rule schedules recurring Cash Loan inflows + billing-cycle due outflows */
  isLoanAutomation?: boolean;
  /** Loan automation mode ('cash' active; 'credit' reserved for future release) */
  loanAutomationMode?: 'cash' | 'credit';
  /** Monthly add-on interest % applied to total borrowed principal (>= 0) */
  loanInterestPct?: number;
  /** Number of monthly installment terms (1..60) */
  loanTerms?: number;
  /** Credit Card UserCard ID whose billing cycle determines the installment due dates */
  loanCardId?: string;
  /** Optional Savings Bank UserApp ID where the Cash Loan inflow is deposited */
  loanDepositBankId?: string;
  amount: number; // > 0
  dayOfMonth: number; // 1..31
  year: number; // 4-digit calendar year e.g. 2026
  months: number[]; // Unique sorted month numbers 1..12
  enabled: boolean;
  createdAt: number;
}

export type FinanceBankTransactionType = 'inflow' | 'outflow' | 'adjustment';

export interface FinanceBankTransaction {
  id: string;
  /** Linked savings UserApp ID or Credit Card UserCard ID */
  bankAppId: string;
  /** Transaction date in YYYY-MM-DD format */
  date: string;
  type: FinanceBankTransactionType;
  /** e.g., Deposit, Transfer In, Interest, Withdrawal, Card Charge, Card Payment, Balance Adjustment */
  category: string;
  /** Always non-negative magnitude */
  amount: number;
  /** Signed impact on account balance (+inflow / payment, -outflow / charge, +/-adjustment) */
  delta: number;
  /** Optional memo, merchant description, or manual balance adjustment reason */
  note?: string;
  /** Optional primary tag kind ('app' | 'category' | 'friend') for isolated Credit Card charges */
  sourceKind?: TransactionSourceKind;
  /** Optional primary tag entity ID matching sourceKind */
  sourceId?: string;
  /** Optional savings bank UserApp ID chosen as Mode of Payment for an isolated Credit Card payment */
  paymentSourceAppId?: string;
  /** Optional paired FinanceBankTransaction ID connecting a Credit Card payment with its Finance-only bank deduction */
  pairedEntryId?: string;
  /** Optional computed billing-cycle due date (YYYY-MM-DD) for Credit Card charges */
  dueDate?: string;
  /** True when hidden (50% opacity, excluded from balances, Available Credit, Bills & Unbilled) */
  hidden?: boolean;
  /** Optional linked Cashflow Transaction ID for bidirectional Finance <-> Cashflow sync */
  linkedCashflowTxId?: string;
  /** Optional installment group ID connecting multi-term credit card charges */
  installmentGroupId?: string;
  /** 1-based installment index within an installment group */
  installmentIndex?: number;
  /** Total number of terms in an installment group (default 1) */
  installmentTerms?: number;
  /** Monthly interest percentage applied to total principal borrowed */
  interestPct?: number;
  /** Original total principal borrowed across the charge/installment group */
  principalAmount?: number;
  /** Optional Business Loan ID linking this Credit Card charge to a Loan Business record */
  businessLoanId?: string;
  /** Optional Sell Business ID linking this Credit Card charge to a Sell Business record */
  sellBusinessId?: string;
  /** Optional Sell Business Batch ID linking this Credit Card charge to a specific Buy Items batch */
  sellBatchId?: string;
  /** True when a Credit Card transaction is a Cash Loan (borrowed cash deposited to Cashflow / Savings Bank) */
  isCashLoan?: boolean;
  /** Optional Savings Bank UserApp ID where Cash Loan proceeds are stored */
  cashLoanDepositBankId?: string;
  /** Linked Cashflow Inflow Transaction ID created on the happening date for a Credit Card Cash Loan */
  cashLoanInflowTxId?: string;
  createdAt: number;
}

export interface SalaryConfig {
  id: string;
  name: string; // e.g. "Salary 1", "Salary 2"
  dayOfMonth: number; // 1..31
  amount: number; // >= 0
  enabled: boolean;
}

export interface UserProfile {
  name: string;
  username?: string;
  logoId?: string;
  logoColor?: string;
}

export type AppAccountKind = 'savings' | 'debt';

export interface UserApp {
  id: string;
  kind: AppAccountKind;
  name: string;
  color: string; // Hex color e.g. #31b5ff
  presetId?: string; // Selected logo style preset ID
  creditLimit?: number; // Present when kind === 'debt'
  statementDay?: number; // 1..31 day of month when kind === 'debt'
  dueDay?: number; // 1..31 day of month when kind === 'debt'
  createdAt: number;
}

export interface UserCategory {
  id: string;
  name: string;
  description?: string;
  color: string; // Hex color e.g. #31b5ff
  iconId?: string; // ID of one of the 30 essential skyblue logos
  createdAt: number;
}

export interface UserFriend {
  id: string;
  name: string;
  logoId: string; // ID of one of the 50 funny human logos
  color: string;
  createdAt: number;
}

export type BusinessLoanFundingKind = 'card' | 'app';

export interface BusinessLoanRecord {
  id: string;
  /** Linked Friend ID representing the borrower (Friends avatar logo) */
  borrowerFriendId: string;
  /** Editable display name / label for this borrower loan */
  name: string;
  /** Total principal borrowed (> 0) */
  principalAmount: number;
  /** Happening / disbursement date in YYYY-MM-DD (not added to Cashflow) */
  happeningDate: string;
  /** Whether funded by a Credit Card ('card') or Loan/Debt App ('app') */
  fundingSourceKind: BusinessLoanFundingKind;
  /** ID of the UserCard (credit) or UserApp (debt) funding this loan */
  fundingSourceId: string;
  /** Monthly add-on interest percentage charged by the credit card/app on total principal (default 0) */
  cardInterestPct: number;
  /** Monthly profit interest percentage kept by the user on total principal (default 0) */
  profitInterestPct: number;
  /** Number of monthly installment terms (default 1) */
  terms: number;
  createdAt: number;
  updatedAt?: number;
}

export type SellItemLogoId =
  | 'perfume'
  | 'phone'
  | 'accessories'
  | 'watch'
  | 'bag'
  | 'shoes'
  | 'clothing'
  | 'cosmetics'
  | 'electronics'
  | 'headphones'
  | 'food'
  | 'coffee'
  | 'home'
  | 'box';

export interface SellBusinessItem {
  id: string;
  name: string;
  /** Optional brand name (e.g., Dior, Chanel) */
  brand?: string;
  /** Optional volume in milliliters (e.g., 100, 50, 7.5) */
  volumeMl?: number;
  logoId: SellItemLogoId;
  /** Integer >= 1 */
  quantity: number;
  /** Unit retail/purchase cost in PHP (>= 0) */
  retailPrice: number;
  /** Unit selling price in PHP (>= 0) */
  sellingPrice: number;
}

export interface SellBusinessCatalogItem {
  id: string;
  name: string;
  /** Optional brand name */
  brand?: string;
  /** Optional volume in milliliters */
  volumeMl?: number;
  logoId: SellItemLogoId;
  /** Last recorded unit retail/purchase cost in PHP (>= 0) */
  retailPrice: number;
  /** Last recorded unit selling price in PHP (>= 0) */
  sellingPrice: number;
  /** Timestamp when this catalog entry was last created/updated */
  updatedAt: number;
}

export interface SellBusinessBatch {
  id: string;
  /** Sequential batch number (1, 2, 3...) within its Sell Business */
  batchNumber: number;
  /** YYYY-MM-DD purchase date used to calculate credit card billing cycle due date */
  purchaseDate: string;
  /** Credit Card UserCard ID charged for this batch */
  cardId: string;
  /** Shipping fee added to this batch's total credit card charge (>= 0) */
  shippingFee: number;
  /** One or more items bought in this single batch transaction */
  items: SellBusinessItem[];
  createdAt: number;
  updatedAt?: number;
}

export interface SellBusinessSale {
  id: string;
  /** Buyer friend ID from state.friends */
  buyerFriendId: string;
  /** Snapshot of buyer name in case friend is later deleted */
  buyerName: string;
  /** Batch ID containing the sold item */
  batchId: string;
  /** Item ID within that batch */
  itemId: string;
  /** Snapshot of item name */
  itemName: string;
  /** Optional snapshot of item brand */
  itemBrand?: string;
  /** Optional snapshot of item volume in ml */
  itemVolumeMl?: number;
  /** Snapshot of item logo */
  itemLogoId: SellItemLogoId;
  /** Integer quantity sold (>= 1) */
  quantity: number;
  /** Unit retail cost snapshot for realized profit display */
  unitRetailPrice: number;
  /** Total sale amount input/confirmed by user in PHP (>= 0) */
  amount: number;
  /** Transaction date in YYYY-MM-DD */
  date: string;
  createdAt: number;
}

export interface SellBusinessRecord {
  id: string;
  name: string;
  batches: SellBusinessBatch[];
  sales?: SellBusinessSale[];
  /** Persistent remembered catalog of previously added items (remains on record even with 0 stock) */
  catalog?: SellBusinessCatalogItem[];
  createdAt: number;
  updatedAt?: number;
}

export interface CalendarEvent {
  id: string;
  /** Event date in YYYY-MM-DD format (all valid dates 1970..2999) */
  date: string;
  /** Event title / label */
  title: string;
  /** Optional 24-hour time string (HH:MM) */
  time?: string;
  /** Optional free-text notes */
  notes?: string;
  /** When true and amount > 0, reflects as a Transaction in main Cashflow while Calendar is active */
  reflectInCashflow?: boolean;
  /** Cashflow transaction direction when reflectInCashflow is true */
  txType?: TransactionType;
  /** Positive Cashflow amount / target budget for this event */
  amount?: number;
  /** Amount saved in this event's piggy bank toward the budget (non-negative) */
  savedAmount?: number;
  /** Optional primary tag kind ('app' | 'category' | 'friend') */
  sourceKind?: TransactionSourceKind;
  /** Optional primary tag entity ID matching sourceKind */
  sourceId?: string;
  createdAt: number;
  updatedAt?: number;
}

export interface DeficitBankTransaction {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** 'inflow' = save/deposit into Deficit Bank, 'outflow' = withdraw from Deficit Bank */
  type: TransactionType;
  /** Positive Philippine Peso amount */
  amount: number;
  /** Short label or note for this piggy bank entry */
  description: string;
  createdAt: number;
}

export type TimeMachinePlanActionType =
  | 'add_tx'
  | 'edit_tx'
  | 'delete_tx'
  | 'add_loan'
  | 'card_charge'
  | 'card_payment'
  | 'deficit_bank'
  | 'calendar_event'
  | 'business_loan'
  | 'sell_business'
  | 'update_balance'
  | 'other';

export interface TimeMachinePlan {
  id: string;
  actionType: TimeMachinePlanActionType;
  /** Short action verb/category (e.g. "Added Outflow", "Card Cash Loan", "Edited Transaction") */
  actionLabel: string;
  /** Concise item title shown in plan row */
  title: string;
  /** Detailed description shown in the plan detail popup */
  description: string;
  /** Primary assigned date (YYYY-MM-DD) for real-time activation */
  date: string;
  /** Time Machine calendar date (YYYY-MM-DD) when the user logged this plan */
  timeMachineDate: string;
  /** Primary Philippine Peso amount associated with this action (>= 0) */
  amount: number;
  /** Optional cashflow direction for styling inflow vs outflow amounts */
  txType?: TransactionType;
  /** Whether this plan is currently activated on the real-time ledger */
  activated: boolean;
  /** Timestamp when activated (if activated) */
  activatedAt?: number;
  /** Serialized structured diff patch for deterministic real-time apply & revert */
  patchJson: string;
  createdAt: number;
}

export interface LedgerState {
  /** YYYY-MM of the earliest anchor month, or null when uninitialized (zero default data) */
  rootMonth: string | null;
  /** Optional full YYYY-MM-DD date of the root starting balance */
  rootDate?: string;
  /** Initial starting balance for rootMonth when no manual override is set on rootMonth */
  rootBalance: number;
  /** Explicit manual starting balances keyed by YYYY-MM */
  manualOverrides: Record<string, number>;
  /** Optional custom starting balance dates (YYYY-MM-DD) keyed by YYYY-MM */
  startingDates?: Record<string, string>;
  /** Uncombined individual transactions */
  transactions: Transaction[];
  /** Personal profile stored in the Me tab */
  profile?: UserProfile;
  /** Recurring monthly salary configs in the Me tab */
  salaries?: SalaryConfig[];
  /** Deleted single-month salary occurrences (`${salaryId}:${YYYY-MM}`) */
  suppressedSalaryMonths?: string[];
  /** User-added Savings and Debt apps configured in the Me tab */
  apps?: UserApp[];
  /** User-added categories configured in the Me tab */
  categories?: UserCategory[];
  /** User-added friends configured in the Me tab */
  friends?: UserFriend[];
  /** Admin-only manually added Credit & Debit Cards (no defaults) */
  cards?: UserCard[];
  /** Master light-switch toggle controlling whether Automations are active (defaults true) */
  automationsEnabled?: boolean;
  /** Admin-only recurring Inflow/Outflow automation rules */
  automations?: AutomationRule[];
  /** Deleted single-month automation occurrences (`${automationId}:${YYYY-MM}`) */
  suppressedAutomationSlots?: string[];
  /** Admin-only Finance hub isolated bank transactions and balance adjustments */
  financeTransactions?: FinanceBankTransaction[];
  /** Selected default savings bank UserApp ID synced with main Cashflow Current & Future Savings */
  defaultSavingsAppId?: string;
  /** Master light-switch toggle controlling whether direct Credit Card reflections sync to Cashflow (defaults true) */
  cardsCashflowSyncEnabled?: boolean;
  /** Master light-switch toggle controlling whether Business Loans reflect in Finance & Cashflow (defaults true) */
  businessLoanEnabled?: boolean;
  /** Saved Loan Business records managed in the Business workspace */
  businessLoans?: BusinessLoanRecord[];
  /** Saved Sell Business records managed in the Business workspace */
  sellBusinesses?: SellBusinessRecord[];
  /** Master light-switch toggle controlling whether Calendar events & Cashflow reflections are active (defaults true) */
  calendarEnabled?: boolean;
  /** User-created Calendar events across all dates */
  calendarEvents?: CalendarEvent[];
  /** Isolated Deficit Bank piggy-bank cashflow entries (does not affect main Cashflow) */
  deficitBankTransactions?: DeficitBankTransaction[];
  /** Planned actions logged while simulating changes inside Time Machine */
  timeMachinePlans?: TimeMachinePlan[];
}

export interface ComputedTransactionRow extends Transaction {
  monthKey: string; // YYYY-MM
  runningBalance: number;
  isNegativeBalance: boolean;
  isHidden?: boolean;
}

export interface BalancePoint {
  id: string;
  label: string;
  date: string; // YYYY-MM-DD or YYYY-MM
  monthKey: string;
  delta: number;
  type: TransactionType | 'start';
  balance: number;
  status?: TransactionStatus;
  transactionId?: string;
}

export interface LowestBalanceInfo {
  balance: number;
  date: string;
  label: string;
  transactionId?: string;
}

export interface ComputedMonthSummary {
  monthKey: string;
  startingDate: string; // YYYY-MM-DD
  startingBalance: number;
  endingBalance: number;
  totalInflows: number;
  totalOutflows: number;
  inflowCount: number;
  outflowCount: number;
  isRoot: boolean;
  isManualOverride: boolean;
  rows: ComputedTransactionRow[];
  points: BalancePoint[];
  lowestPoint: LowestBalanceInfo;
}

export interface AllTimeSummary {
  rootMonth: string;
  startingDate: string; // YYYY-MM-DD
  endMonth: string;
  startingBalance: number;
  endingBalance: number;
  totalInflows: number;
  totalOutflows: number;
  inflowCount: number;
  outflowCount: number;
  rows: ComputedTransactionRow[];
  points: BalancePoint[];
  lowestPoint: LowestBalanceInfo;
  activeMonths: ComputedMonthSummary[];
}

export const STATUS_META: Record<
  TransactionStatus,
  { emoji: string; label: string; shortLabel: string; description: string }
> = {
  confirmed: {
    emoji: '✅',
    label: 'Confirmed',
    shortLabel: 'Confirmed',
    description: 'Confirmed inflow received / outflow paid',
  },
  pending: {
    emoji: '❓',
    label: 'Pending',
    shortLabel: 'Pending',
    description: 'Pending / future scheduled date',
  },
  missed: {
    emoji: '❌',
    label: 'Missed / Alert',
    shortLabel: 'Missed',
    description: 'Missed deadline / defaulted / negative balance warning',
  },
};

export const NEXT_STATUS: Record<TransactionStatus, TransactionStatus> = {
  confirmed: 'pending',
  pending: 'missed',
  missed: 'confirmed',
};
