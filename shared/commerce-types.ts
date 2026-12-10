export type CustomerPeriod = {
  customer: string;
  currency: string;
  received: number;
  refunded: number;
  transactions: number;
  model: number;
  api: number;
  missing: number;
  net: number;
  profit: number | null;
  margin: number | null;
  reason: string;
};
export type CommerceReport = {
  customers: CustomerPeriod[];
  cash: { customer: string; currency: string; day: string; received: number; refunded: number; n: number }[];
  subscriptions: {
    source: string;
    id: string;
    customer: string;
    currency: string;
    due: number;
    renewed: number;
    lastRenew: string | null;
    nextDue: string | null;
    status: string;
  }[];
  sources: { source: string; records: number; latest: string }[];
  currencies: string[];
};
