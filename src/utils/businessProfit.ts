import type {
  BusinessLoanRecord,
  SellBusinessRecord,
  UserApp,
  UserCard,
} from '../types/ledger';
import {
  computeBusinessLoanSchedule,
  resolveFundingSource,
} from './businessLoanSync';
import { computeSellBusinessCombinedProfit } from './sellBusinessSync';

function roundPeso(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

/**
 * Shared single-source-of-truth calculation for Total Business Profit
 * across all Loan Businesses (expected profit) and Sell Businesses (combined profit).
 * Used identically by the Business workspace butter-yellow sheet and the Deficit Bank liquid tube.
 */
export function computeTotalBusinessProfit(params: {
  businessLoans?: BusinessLoanRecord[];
  sellBusinesses?: SellBusinessRecord[];
  cards?: UserCard[];
  apps?: UserApp[];
}): number {
  const businessLoans = params.businessLoans ?? [];
  const sellBusinesses = params.sellBusinesses ?? [];
  const cards = params.cards ?? [];
  const apps = params.apps ?? [];

  let loanExpectedProfit = 0;
  for (const loan of businessLoans) {
    const source = resolveFundingSource(
      loan.fundingSourceKind,
      loan.fundingSourceId,
      cards,
      apps
    );
    const sched = computeBusinessLoanSchedule({
      principalAmount: loan.principalAmount,
      happeningDate: loan.happeningDate,
      cardInterestPct: loan.cardInterestPct,
      profitInterestPct: loan.profitInterestPct,
      terms: loan.terms,
      source,
    });
    loanExpectedProfit = roundPeso(loanExpectedProfit + sched.totalProfit);
  }

  let sellProfit = 0;
  for (const biz of sellBusinesses) {
    sellProfit = roundPeso(sellProfit + computeSellBusinessCombinedProfit(biz));
  }

  return roundPeso(loanExpectedProfit + sellProfit);
}
