import { redactNric } from "./pdf-engine";
import { PRODUCT_CATALOG, matchRiderFromCatalog } from "./product-catalog";
import type { ParsedQuotation } from "./types";

export interface DebugLayoutHeader {
  label: string;
  x: number;
  y: number;
}

export interface ParsedDebugMeta {
  pageCount: number;
  benefitHeaders: DebugLayoutHeader[];
  cashValueHeaders: DebugLayoutHeader[];
}

export interface RedactedDebugReport {
  appVersion: string;
  catalogVersion: string;
  exportedAt: string;
  files: Array<{
    fileIndex: number;
    pageCount: number;
    productLine: string;
    planTheme: string;
    benefitHeaders: DebugLayoutHeader[];
    cashValueHeaders: DebugLayoutHeader[];
    riders: Array<{
      codeOrLabel: string;
      matchType: "exact_code" | "fuzzy" | "unmapped";
      catalogId: string | null;
      confidence: number;
      coverageTermYears: number | null;
    }>;
    triggeredRuleIds: string[];
  }>;
}

export function isDebugMode(search = typeof window !== "undefined" ? window.location.search : ""): boolean {
  const params = new URLSearchParams(search);
  return params.get("debug") === "1";
}

/**
 * Strictly scrubs PII (client names, Malaysian NRIC/IC, DOB, phone numbers,
 * email addresses, policy/proposal numbers, and street addresses) before debug export.
 */
export function scrubPiiText(raw: string, knownNames: ReadonlyArray<string> = []): string {
  let out = redactNric(String(raw || ""));
  // Emails
  out = out.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[REDACTED-EMAIL]");
  // Malaysian / international phone numbers
  out = out.replace(/(?:\+?60|0)1\d[\s-]?\d{3,4}[\s-]?\d{3,4}/g, "[REDACTED-PHONE]");
  out = out.replace(/(?:\+?60|0)[2-9]\d?[\s-]?\d{3,4}[\s-]?\d{3,4}/g, "[REDACTED-PHONE]");
  // Dates of birth / dates in DD/MM/YYYY or YYYY-MM-DD
  out = out.replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{4}\b/g, "[REDACTED-DATE]");
  out = out.replace(/\b\d{4}-\d{2}-\d{2}\b/g, "[REDACTED-DATE]");
  // Policy / certificate / proposal numbers (e.g. 8-14 digit IDs or prefixed codes)
  out = out.replace(/\b(?:pol(?:icy)?|cert(?:ificate)?|proposal|ref(?:erence)?)[\s#:.-]*[A-Z0-9-]{6,}\b/gi, "[REDACTED-ID]");
  out = out.replace(/\b\d{8,14}\b/g, "[REDACTED-ID]");
  // Street address patterns
  out = out.replace(
    /\b(?:no\.?\s*\d+[a-z]?|lot\s*\d+|jalan|jln|lorong|taman|persiaran|lebuh|tingkat|level)\b[^\n|;]*/gi,
    "[REDACTED-ADDR]",
  );
  // Explicit known client names (full string + individual tokens >= 4 chars)
  const NAME_STOPWORDS = new Set([
    "bin",
    "binti",
    "plan",
    "basic",
    "total",
    "rider",
    "term",
    "cover",
    "year",
    "years",
    "month",
    "life",
    "takaful",
    "great",
    "eastern",
    "option",
    "benefit",
  ]);
  for (const name of knownNames) {
    const trimmed = String(name || "").trim();
    if (trimmed.length < 2) continue;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(escaped, "gi"), "[REDACTED-NAME]");
    for (const token of trimmed.split(/\s+/)) {
      const cleanToken = token.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
      if (cleanToken.length < 4 || NAME_STOPWORDS.has(cleanToken.toLowerCase())) continue;
      const escTok = cleanToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(`\\b${escTok}\\b`, "gi"), "[REDACTED-NAME]");
    }
  }
  return out.replace(/\u2014/g, " - ");
}

export function buildRedactedDebugPayload(
  quotes: ReadonlyArray<ParsedQuotation>,
  appVersion: string,
): RedactedDebugReport {
  const knownNames = quotes.map((q) => q.client_name).filter(Boolean);

  return {
    appVersion,
    catalogVersion: PRODUCT_CATALOG.version,
    exportedAt: new Date().toISOString(),
    files: quotes.map((q, idx) => ({
      fileIndex: idx + 1,
      pageCount: q.debug_meta?.pageCount ?? 0,
      productLine: q.product_line,
      planTheme: q.plan_theme,
      benefitHeaders: (q.debug_meta?.benefitHeaders || []).map((h) => ({
        label: scrubPiiText(h.label, knownNames),
        x: Math.round(h.x * 10) / 10,
        y: Math.round(h.y * 10) / 10,
      })),
      cashValueHeaders: (q.debug_meta?.cashValueHeaders || []).map((h) => ({
        label: scrubPiiText(h.label, knownNames),
        x: Math.round(h.x * 10) / 10,
        y: Math.round(h.y * 10) / 10,
      })),
      riders: (q.riders || [])
        .filter((r) => !/^Total\b/i.test(r.name))
        .map((r) => {
          const m = matchRiderFromCatalog(r.name);
          return {
            codeOrLabel: scrubPiiText(r.name, knownNames),
            matchType: m.matchType,
            catalogId: m.entry?.id ?? null,
            confidence: m.confidence,
            coverageTermYears: r.coverage_term_years ?? null,
          };
        }),
      triggeredRuleIds: Array.from(new Set((q.detected_rules || []).map((r) => r.ruleId))),
    })),
  };
}

export function downloadRedactedDebugJson(quotes: ReadonlyArray<ParsedQuotation>, appVersion: string): void {
  const report = buildRedactedDebugPayload(quotes, appVersion);
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "jpos-layout-debug-redacted.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
