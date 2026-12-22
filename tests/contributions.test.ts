import { describe, expect, it } from "vitest";
import { parseBenefitTable } from "../src/mpos-parser";
import type { PdfTextItem } from "../src/pdf-engine";

// Page 2 Benefit Table spans from the MPOS sample, with no identifying fields.
const table: PdfTextItem[] = [
  { x: 20, y: 342.1, text: "BENEFIT TABLE:" },
  { x: 396.9, y: 328.1, text: "Annualised" },
  { x: 483.9, y: 323.1, text: "Extra Loading on" },
  { x: 583.9, y: 323.1, text: "Extra Loading on" },
  { x: 672.9, y: 323.1, text: "Monthly Contribution^" },
  { x: 300, y: 305.1, text: "Benefit Amount" },
  { x: 375, y: 281.1, text: "Tax", width: 14.64 },
  { x: 674.9, y: 281.1, text: "Tax", width: 14.64 },
  { x: 23, y: 258.1, text: "4005 - Basic Plan*" },
  { x: 387.9, y: 230.1, text: "0" },
  { x: 433.9, y: 230.1, text: "9,864.00" },
  { x: 687.9, y: 230.1, text: "0" },
  { x: 741.9, y: 230.1, text: "822.00" },
  { x: 23, y: 130.2, text: "Total (RM)" },
  { x: 429.9, y: 130.2, text: "12,978.60" },
];

// PDF Oxide output when the gap after the comma increases by 1.28 points.
function monthly(left: string, right: string, x = 742.3) {
  return parseBenefitTable(
    [...table, { x: 733.9, y: 130.2, width: 7.09, height: 8.5, text: left }, { x, y: 130.2, text: right }],
    {},
    "",
  );
}

describe("MPOS contribution amounts", () => {
  it.each([
    ["1,", "000.00", 1000],
    ["1,", "001.55", 1001.55],
    ["1,", "081.55", 1081.55],
    ["1", ",234.56", 1234.56],
    ["1,", "081.55***", 1081.55],
  ] as const)("reads %s and %s as one monthly charge", (left, right, expected) => {
    expect(monthly(left, right)).toMatchObject({
      issues: [],
      totalMonthly: expected,
      totalAnnual: 12978.6,
      basicAnnual: 9864,
    });
  });

  it("keeps annual fragments separate from tax, loadings and the monthly charge", () => {
    const items = table.filter((item) => item.text !== "12,978.60");
    items.push(
      { x: 429.9, y: 130.2, text: "12,", width: 11.8, height: 8.5 },
      { x: 443, y: 130.2, text: "978.60" },
      { x: 650.9, y: 130.2, text: "0.00" },
      { x: 733.9, y: 130.2, text: "1,081.55" },
    );
    expect(parseBenefitTable(items, {}, "")).toMatchObject({ issues: [], totalAnnual: 12978.6, totalMonthly: 1081.55 });
  });

  it.each([
    ["1,", "81.55"],
    ["1,", "081.555"],
    ["1", "081.55"],
    ["1,", "081.55.00"],
  ])("rejects ambiguous fragments %s and %s instead of using the suffix", (left, right) => {
    expect(monthly(left, right)).toMatchObject({
      totalMonthly: null,
      issues: [expect.stringMatching(/unclear monthly contribution/i)],
    });
  });

  it("rejects separated cells even if their concatenation looks valid", () => {
    expect(monthly("1,", "081.55", 770)).toMatchObject({
      totalMonthly: null,
      issues: [expect.stringMatching(/unclear monthly contribution/i)],
    });
  });

  it("rejects a prefix straddling the tax boundary", () => {
    const result = parseBenefitTable(
      [...table, { x: 689, y: 130.2, text: "1,", width: 7.09, height: 8.5 }, { x: 697.4, y: 130.2, text: "081.55" }],
      {},
      "",
    );
    expect(result.totalMonthly).toBeNull();
    expect(result.issues).toEqual([expect.stringMatching(/unclear monthly contribution/i)]);
  });

  it("flags an invalid annual basic charge even when the total is valid", () => {
    const items = table.map((i) => (i.text === "9,864.00" ? { ...i, text: "9,64.00" } : i));
    const result = parseBenefitTable(items, {}, "");
    expect(result.totalAnnual).toBe(12978.6);
    expect(result.issues).toEqual([expect.stringMatching(/unclear annual contribution/i)]);
  });
});
