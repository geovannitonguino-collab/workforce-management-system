/** Trackly prices in USD, the same ones configured in Paddle and written in the Terms (section 6). */
export const PRICE = {
  /** monthly plan: base per company per month */
  base: 79,
  /** yearly plan: base per company, shown per month (billed 780 USD once a year) */
  baseYearlyPerMonth: 65,
  /** per person per month, on both plans */
  seat: 6,
  /** free trial for new companies; must match plans.trial_days of the 'trial' plan (see supabase/migrations) */
  trialDays: 30,
};

/** What a year on the yearly plan saves against twelve monthly payments, for any team size. */
export const YEAR_SAVING = (PRICE.base - PRICE.baseYearlyPerMonth) * 12;

/** Monthly plan: what is charged each month. */
export const monthlyTotal = (people: number) => PRICE.base + PRICE.seat * Math.max(1, people);

/** Yearly plan: what is charged once a year. */
export const yearlyTotal = (people: number) => (PRICE.baseYearlyPerMonth + PRICE.seat * Math.max(1, people)) * 12;
