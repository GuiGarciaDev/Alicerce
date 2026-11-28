import type { Plan } from "./types";

/** Currencies the budget can be shown in. Material prices are plain numbers in the plan's currency. */
export type Currency = "BRL" | "USD";
export const CURRENCIES: Currency[] = ["BRL", "USD"];

/**
 * Reais per US dollar, used to convert the built-in prices when a plan starts in dollars and as the
 * suggested rate when a user converts a plan. Not a live quote: the user can type the day's rate.
 */
export const DEFAULT_BRL_PER_USD = 5.5;

/** Factor that turns a price in `from` into a price in `to` (1 for unknown currencies). */
export function rateBetween(from: string, to: string, brlPerUsd = DEFAULT_BRL_PER_USD): number {
  if (from === to) return 1;
  if (from === "BRL" && to === "USD") return 1 / brlPerUsd;
  if (from === "USD" && to === "BRL") return brlPerUsd;
  return 1;
}

/** Multiply every material price by `factor`, rounded to cents. */
export function convertPrices(plan: Plan, factor: number) {
  if (factor === 1) return;
  for (const m of plan.materials) m.price = Math.round(m.price * factor * 100) / 100;
}

/** Switch a plan to another currency, converting its prices at the default rate. Mutates and returns it. */
export function withCurrency(plan: Plan, to: string): Plan {
  if (plan.settings.currency === to) return plan;
  convertPrices(plan, rateBetween(plan.settings.currency, to));
  plan.settings.currency = to;
  return plan;
}
