import { buildComparisonMatrix, cleanNumber, fmtRmSimple } from "./mpos-parser";
import type { MatrixRow, ProposalState } from "./types";

export const isCoverRow = (row: MatrixRow) => /^Death (or|\/) (Total|TPD)/i.test(row.label);

type AmountKey = "monthly_myr" | "annual_myr" | "sum_covered_myr";

// MPOS prints both amounts. Editing one must never silently replace the other.
export function editAmounts(state: ProposalState, column: number, changes: Partial<Record<AmountKey, number | "">>) {
  const option = state.options[column];
  const derive = () =>
    buildComparisonMatrix(state.options, state.product_line, state.coverage_term, false, null, state.plan_name);
  const prior = derive();
  Object.assign(option, changes);
  const updated = derive();
  for (const row of state.matrix_rows) {
    if ("sum_covered_myr" in changes && isCoverRow(row) && option.plan_theme !== "majestik") {
      row.values[column] = fmtRmSimple(option.sum_covered_myr) || "N/A";
      continue;
    }
    const pos = prior.findIndex((r) => r.label === row.label && r.section === row.section);
    if (pos >= 0 && row.values[column] === prior[pos].values[column] && updated[pos]?.label === row.label)
      row.values[column] = updated[pos].values[column];
  }
}

export function editCell(state: ProposalState, row: MatrixRow, column: number, text: string) {
  const option = state.options[column];
  if (isCoverRow(row) && option.plan_theme !== "majestik") {
    editAmounts(state, column, { sum_covered_myr: cleanNumber(text) ?? "" });
  }
  row.values[column] = text;
}
