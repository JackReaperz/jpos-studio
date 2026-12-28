import { parse, safeParse, getDotPath } from "valibot";
import { proposalSchema, identity } from "./model";
import { parsePdfArrayBuffer, mergeParsedFiles } from "./mpos-parser";
import type { ParsedQuotation, ProposalState } from "./types";

const normalize = (s: unknown) => String(s).trim().toLowerCase().replace(/\s+/g, " ");
const normalizeClientName = (s: unknown) =>
  normalize(s).replace(/^(?:mr|mrs|ms|miss|encik|en|pn|puan|cik|dr|tn|tuan)\.?\s+/i, "");

const labels: Record<string, string> = {
  client_name: "Client Name",
  age: "Age (ANB)",
  gender: "Gender",
  smoker: "Smoker Status",
  occupation_class: "Occupation Class",
  product_line: "Product line",
  plan_name: "Plan Name",
  payment_term: "Payment Mode",
  payment_term_years: "Payment term",
  coverage_term_years: "Coverage term",
  monthly_myr: "Monthly charge",
  annual_myr: "Annual charge",
  illustration_date: "Illustration date",
};
export function validateBatch(quotes: ParsedQuotation[]): string[] {
  if (!quotes.length || quotes.length > 5) throw Error("Choose one to five quotations, including any appended PDFs.");
  const warnings: string[] = [];
  for (const q of quotes) {
    const checked = safeParse(identity, q);
    const missing = new Set(q.missing_fields);
    if (!checked.success)
      for (const issue of checked.issues) missing.add(labels[getDotPath(issue) ?? ""] ?? "quotation");
    if (q.plan_theme !== "majestik" && !(q.sum_covered_myr > 0)) missing.add("Basic coverage");
    if (missing.size) throw Error(q.filename + " - missing or invalid " + [...missing].join(", "));
    for (const key of ["client_name", "age", "gender", "smoker", "occupation_class"] as const) {
      const a = key === "client_name" ? normalizeClientName(q[key]) : normalize(q[key]);
      const b = key === "client_name" ? normalizeClientName(quotes[0][key]) : normalize(quotes[0][key]);
      if (a !== b) throw Error(q.filename + " - mismatched " + labels[key]);
    }
    if (normalize(q.product_line) !== normalize(quotes[0].product_line)) {
      const warn = `${q.filename} compares ${q.product_line} alongside ${quotes[0].product_line}.`;
      if (!warnings.includes(warn)) warnings.push(warn);
    }
  }
  return warnings;
}

export async function importBatch(files: File[], current: ProposalState, previous: ParsedQuotation[]) {
  if (!files.length || previous.length + files.length > 5) throw Error("Choose one to five quotations in total.");
  const parsed: ParsedQuotation[] = [];
  for (const file of files) {
    try {
      if (!/\.pdf$/i.test(file.name)) throw Error("Expected a PDF");
      parsed.push(await parsePdfArrayBuffer(await file.arrayBuffer(), file.name));
    } catch (error) {
      throw Error(file.name + " - " + (error instanceof Error ? error.message : String(error)));
    }
  }
  return importQuotes(parsed, current, previous);
}

/** Validates and merges quotations that were already decoded (including unlocked PDFs). */
export function importQuotes(newQuotes: ParsedQuotation[], current: ProposalState, previous: ParsedQuotation[]) {
  if (!newQuotes.length || previous.length + newQuotes.length > 5)
    throw Error("Choose one to five quotations in total.");
  const quotes = [...previous, ...newQuotes];
  const batchWarnings = validateBatch(quotes);
  const {
    orientation,
    doc_lang,
    show_branding,
    show_pillars,
    show_prepared_by,
    advisor_name,
    agency_phone,
    agency_address,
    custom_ge_logo,
    custom_il_logo,
  } = current;
  const merged = mergeParsedFiles(quotes);
  const proposal = parse(proposalSchema, {
    ...merged,
    ...(batchWarnings.length > 0
      ? { parse_warnings: [...(merged?.parse_warnings || []), ...batchWarnings] }
      : {}),
    orientation,
    doc_lang,
    show_branding,
    show_pillars,
    show_prepared_by,
    advisor_name,
    agency_phone,
    agency_address,
    custom_ge_logo,
    custom_il_logo,
  });
  return { quotes, proposal };
}
