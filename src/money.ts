import { Decimal } from "decimal.js";
export function multiply(amount: number | string, factor: number, places = 2) {
  return new Decimal(amount).times(factor).toDecimalPlaces(places).toNumber();
}
export function monthly(annual: number) {
  return new Decimal(annual).dividedBy(12).toDecimalPlaces(2).toNumber();
}
export function combined(a: number, b: number) {
  return new Decimal(a).plus(b).round().toNumber();
}

export function dailyEstimate(annual: number | "") {
  return annual && annual > 0 ? new Decimal(annual).dividedBy(365).toFixed(2) : "";
}

export function parseMoney(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string") return 0;
  const s = v.trim();
  if (!s || s === "-" || s === "\u2014" || s === "\u2013") return 0;
  const million = s.match(/([\d,.]+)\s*(?:mil|million|m\b|juta)/i);
  if (million) {
    const n = Number(million[1].replace(/,/g, ""));
    return Number.isFinite(n) ? Math.round(n * 1_000_000) : 0;
  }
  const rmMatch = s.match(/(?:RM\s*)?([\d,]+(?:\.\d+)?)/i);
  if (!rmMatch) return 0;
  const n = Number(rmMatch[1].replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}
