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
