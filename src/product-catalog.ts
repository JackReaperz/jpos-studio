import Fuse from "fuse.js";
import * as v from "valibot";
import rawCatalog from "./data/product-catalog.json";

export const RIDER_BUCKETS = [
  "death_tpd",
  "medical",
  "ci",
  "early_ci",
  "waiver",
  "accident",
  "hospital_cash",
  "cash_value",
  "other",
] as const;

export const RIDER_FLAGS = [
  "accelerating",
  "early_ci_cap",
  "juvenile_lien",
  "deductible",
  "child_term_cap",
] as const;

export const catalogRiderSchema = v.object({
  id: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  codes: v.pipe(v.array(v.pipe(v.string(), v.trim(), v.nonEmpty())), v.minLength(1)),
  aliases: v.array(v.pipe(v.string(), v.trim(), v.nonEmpty())),
  bucket: v.picklist(RIDER_BUCKETS),
  label_en: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  label_bm: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  flags: v.optional(v.array(v.picklist(RIDER_FLAGS))),
  note_en: v.optional(v.string()),
  note_bm: v.optional(v.string()),
});

export const keywordRuleSchema = v.object({
  id: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  keywords: v.pipe(v.array(v.pipe(v.string(), v.trim(), v.nonEmpty())), v.minLength(1)),
  severity: v.picklist(["warning", "info", "promo"]),
  title_en: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  title_bm: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  body_en: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  body_bm: v.pipe(v.string(), v.trim(), v.nonEmpty()),
});

export const productCatalogSchema = v.object({
  version: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  riders: v.pipe(v.array(catalogRiderSchema), v.minLength(1)),
  keyword_rules: v.pipe(v.array(keywordRuleSchema), v.minLength(1)),
});

export type CatalogRider = v.InferOutput<typeof catalogRiderSchema>;
export type KeywordRule = v.InferOutput<typeof keywordRuleSchema>;
export type ProductCatalog = v.InferOutput<typeof productCatalogSchema>;

export function validateProductCatalog(data: unknown): ProductCatalog {
  return v.parse(productCatalogSchema, data);
}

export const PRODUCT_CATALOG: ProductCatalog = validateProductCatalog(rawCatalog);

function normalizeCode(raw: string): string {
  return String(raw || "")
    .toUpperCase()
    .replace(/[-_./()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function compactCode(raw: string): string {
  return normalizeCode(raw).replace(/\s+/g, "");
}

const exactCodeMap = new Map<string, CatalogRider>();
const compactCodeMap = new Map<string, CatalogRider>();

for (const rider of PRODUCT_CATALOG.riders) {
  for (const code of rider.codes) {
    exactCodeMap.set(normalizeCode(code), rider);
    compactCodeMap.set(compactCode(code), rider);
  }
}

const riderFuse = new Fuse(PRODUCT_CATALOG.riders, {
  includeScore: true,
  threshold: 0.28,
  ignoreLocation: true,
  minMatchCharLength: 3,
  keys: [
    { name: "codes", weight: 2.2 },
    { name: "aliases", weight: 1.2 },
    { name: "label_en", weight: 0.9 },
    { name: "label_bm", weight: 0.7 },
  ],
});

export interface CatalogMatchResult {
  matched: boolean;
  entry?: CatalogRider;
  confidence: number;
  matchType: "exact_code" | "fuzzy" | "unmapped";
}

export function matchRiderFromCatalog(rawCodeOrName: string): CatalogMatchResult {
  const cleaned = String(rawCodeOrName || "").trim();
  if (!cleaned) return { matched: false, confidence: 0, matchType: "unmapped" };

  const norm = normalizeCode(cleaned);
  const comp = compactCode(cleaned);

  // 1. Exact code match on full string or leading token before " - "
  const leadSegment = cleaned.split(/\s+-\s+/)[0] || cleaned;
  const leadNorm = normalizeCode(leadSegment);
  const leadComp = compactCode(leadSegment);

  const exact =
    exactCodeMap.get(norm) ||
    compactCodeMap.get(comp) ||
    exactCodeMap.get(leadNorm) ||
    compactCodeMap.get(leadComp);
  if (exact) {
    return { matched: true, entry: exact, confidence: 1, matchType: "exact_code" };
  }

  // Also check if any known multi-char code appears as a standalone token
  for (const [codeNorm, entry] of exactCodeMap.entries()) {
    if (codeNorm.length < 3) continue;
    const escaped = codeNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(norm)) {
      return { matched: true, entry, confidence: 0.96, matchType: "exact_code" };
    }
  }

  // 2. Fuse.js fuzzy match
  const results = riderFuse.search(cleaned);
  if (results.length > 0 && typeof results[0].score === "number" && results[0].score <= 0.28) {
    const best = results[0];
    const confidence = Math.max(0, Math.min(1, Math.round((1 - (best.score ?? 0)) * 100) / 100));
    return {
      matched: true,
      entry: best.item,
      confidence,
      matchType: "fuzzy",
    };
  }

  return { matched: false, confidence: 0, matchType: "unmapped" };
}
