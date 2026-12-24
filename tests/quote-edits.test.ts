import { expect, it } from "vitest";
import { SAMPLE_STATE } from "../src/sample";
import { editAmounts, editCell, isCoverRow } from "../src/quote-edits";
import {
  buildNanoBananaPrompt,
  buildSummarySheetHtml,
  buildWhatsAppPitches,
  coverageText,
} from "../src/proposal-renderer";
import { buildComparisonMatrix } from "../src/mpos-parser";

it("keeps a missing cover and an undecided recommendation neutral", () => {
  const state = structuredClone(SAMPLE_STATE);
  state.options.forEach((o) => (o.recommended = false));
  const row = state.matrix_rows.find(isCoverRow)!;
  editCell(state, row, 0, "");
  expect(coverageText(state, 0)).toBe("-");
  expect(buildNanoBananaPrompt(state)).toContain("Not specified");
  expect(buildNanoBananaPrompt(state)).not.toContain("highlight badge on the recommended column");
  expect(buildWhatsAppPitches(state).en).not.toContain("my pick");
  expect(buildSummarySheetHtml(state)).not.toContain("Not Included");
});

it("uses the same visible cover in the sheet, poster and both pitches", () => {
  const state = structuredClone(SAMPLE_STATE);
  const row = state.matrix_rows.find(isCoverRow)!;
  editCell(state, row, 0, "RM800,000");
  expect(state.options[0].sum_covered_myr).toBe(800000);
  editAmounts(state, 0, { sum_covered_myr: 425000 });
  expect(coverageText(state, 0)).toBe("RM425,000");
  for (const text of [buildSummarySheetHtml(state), buildWhatsAppPitches(state).en, buildWhatsAppPitches(state).bm]) {
    expect(text).toContain("RM425,000");
  }
});

it("updates matching totals and preserves independent billing amounts and custom cells", () => {
  const state = structuredClone(SAMPLE_STATE);
  Object.assign(state.options[0], { payment_term_years: 20, coverage_term_years: 49 });
  state.matrix_rows = buildComparisonMatrix(state.options);
  const total = state.matrix_rows.find((r) => r.label === "Total Contribution")!;
  const annual = state.options[0].annual_myr;
  editAmounts(state, 0, { monthly_myr: 900 });
  expect(state.options[0].annual_myr).toBe(annual);
  editAmounts(state, 0, { annual_myr: 10800 });
  expect(total.values[0]).toBe("RM216,000");
  total.values[0] = "Check illustration";
  editAmounts(state, 0, { annual_myr: 12000 });
  expect(total.values[0]).toBe("Check illustration");
});

it("does not claim N/A, unverified or projected values as confirmed protection", () => {
  const state = structuredClone(SAMPLE_STATE);
  const row = state.matrix_rows.find((r) => /Waiver/.test(r.label))!;
  row.values[0] = "Not Included";
  for (const val of ["N/A", "-", "", "RM0"]) {
    row.values[1] = val;
    expect(buildWhatsAppPitches(state).en).not.toContain("already covers");
    expect(buildWhatsAppPitches(state).bm).not.toContain("sudah lengkap");
  }
  row.values[1] = "Included";
  expect(buildWhatsAppPitches(state).en).toContain("already covers");
  row.section = "Projected Cash Value";
  expect(buildWhatsAppPitches(state).en).not.toContain("already covers");
});
