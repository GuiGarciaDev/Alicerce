import { useStore } from "../store/store";
import { translate, type MsgKey } from "./messages";

export * from "./messages";

export function useT() {
  const locale = useStore((s) => s.locale);
  return (key: MsgKey) => translate(locale, key);
}

export function useFormat() {
  const locale = useStore((s) => s.locale);
  const currency = useStore((s) => s.plan.settings.currency);
  const money = new Intl.NumberFormat(locale, { style: "currency", currency });
  const num2 = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return {
    money: (x: number) => money.format(x),
    /** Money in a given currency (e.g. another project's), falling back to a plain number. */
    moneyIn: (x: number, cur: string) => {
      try { return new Intl.NumberFormat(locale, { style: "currency", currency: cur }).format(x); }
      catch { return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(x); }
    },
    m: (x: number) => `${num2.format(x)} m`,
    m2: (x: number) => `${num2.format(x)} m²`,
    num: (x: number, digits = 2) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(x),
  };
}
