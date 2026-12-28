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
  "requires_payer",
  "unit_deducting",
] as const;

export const COMMISSION_PROFILES = [
  "basic",
  "medical_card",
  "step_up_medical",
  "saver",
  "unit_deducting",
] as const;

export const catalogPlanSchema = v.object({
  id: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  code: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  name: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  aliases: v.array(v.pipe(v.string(), v.trim(), v.nonEmpty())),
  entry_age_min: v.pipe(v.number(), v.integer(), v.minValue(0)),
  entry_age_max: v.pipe(v.number(), v.integer(), v.minValue(1)),
  pay_terms: v.pipe(v.array(v.pipe(v.string(), v.trim(), v.nonEmpty())), v.minLength(1)),
  has_riders: v.boolean(),
  product_type: v.pipe(v.string(), v.trim(), v.nonEmpty()),
});

export const catalogRiderSchema = v.object({
  id: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  codes: v.pipe(v.array(v.pipe(v.string(), v.trim(), v.nonEmpty())), v.minLength(1)),
  aliases: v.array(v.pipe(v.string(), v.trim(), v.nonEmpty())),
  bucket: v.picklist(RIDER_BUCKETS),
  label_en: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  label_bm: v.pipe(v.string(), v.trim(), v.nonEmpty()),
  flags: v.optional(v.array(v.picklist(RIDER_FLAGS))),
  requires_codes: v.optional(v.array(v.pipe(v.string(), v.trim(), v.nonEmpty()))),
  replaces_codes: v.optional(v.array(v.pipe(v.string(), v.trim(), v.nonEmpty()))),
  commission_profile: v.optional(v.picklist(COMMISSION_PROFILES)),
  note_en: v.optional(v.string()),
  note_bm: v.optional(v.string()),
  rb_escalator_en: v.optional(v.string()),
  rb_escalator_bm: v.optional(v.string()),
  rb_max_multiplier: v.optional(v.pipe(v.number(), v.minValue(1))),
  no_lifetime_limit: v.optional(v.boolean()),
  outpatient_note_en: v.optional(v.string()),
  outpatient_note_bm: v.optional(v.string()),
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
  plans: v.pipe(v.array(catalogPlanSchema), v.minLength(1)),
  riders: v.pipe(v.array(catalogRiderSchema), v.minLength(1)),
  keyword_rules: v.pipe(v.array(keywordRuleSchema), v.minLength(1)),
});

export type CatalogPlan = v.InferOutput<typeof catalogPlanSchema>;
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

const sortedRiderCodes = [...exactCodeMap.entries()].sort((a, b) => b[0].length - a[0].length);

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

const exactPlanCodeMap = new Map<string, CatalogPlan>();
const compactPlanCodeMap = new Map<string, CatalogPlan>();

for (const plan of PRODUCT_CATALOG.plans) {
  exactPlanCodeMap.set(normalizeCode(plan.code), plan);
  compactPlanCodeMap.set(compactCode(plan.code), plan);
}

const sortedPlanCodes = [...exactPlanCodeMap.entries()].sort((a, b) => b[0].length - a[0].length);

const planFuse = new Fuse(PRODUCT_CATALOG.plans, {
  includeScore: true,
  threshold: 0.3,
  ignoreLocation: true,
  minMatchCharLength: 2,
  keys: [
    { name: "code", weight: 2.2 },
    { name: "name", weight: 1.5 },
    { name: "aliases", weight: 1.2 },
  ],
});

export interface CatalogItemMatchResult<T> {
  matched: boolean;
  entry?: T;
  confidence: number;
  matchType: "exact_code" | "fuzzy" | "unmapped";
}

export type CatalogMatchResult = CatalogItemMatchResult<CatalogRider>;
export type PlanMatchResult = CatalogItemMatchResult<CatalogPlan>;

function matchCatalogItem<T>(
  rawCodeOrName: string,
  exactMap: Map<string, T>,
  compactMap: Map<string, T>,
  sortedCodes: Array<[string, T]>,
  fuse: Fuse<T>,
  fuzzyThreshold: number,
): CatalogItemMatchResult<T> {
  const cleaned = String(rawCodeOrName || "").trim();
  if (!cleaned) return { matched: false, confidence: 0, matchType: "unmapped" };

  const norm = normalizeCode(cleaned);
  const comp = compactCode(cleaned);

  // 1. Exact code match on full string or leading token before " - "
  const leadSegment = cleaned.split(/\s+-\s+/)[0] || cleaned;
  const leadNorm = normalizeCode(leadSegment);
  const leadComp = compactCode(leadSegment);

  const exact =
    exactMap.get(norm) ||
    compactMap.get(comp) ||
    exactMap.get(leadNorm) ||
    compactMap.get(leadComp);
  if (exact) {
    return { matched: true, entry: exact, confidence: 1, matchType: "exact_code" };
  }

  // 2. Standalone token match, longest normalized code first
  for (const [codeNorm, entry] of sortedCodes) {
    if (codeNorm.length < 3) continue;
    const escaped = codeNorm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (new RegExp(`(?:^|\\s)${escaped}(?:\\s|$)`).test(norm)) {
      return { matched: true, entry, confidence: 0.96, matchType: "exact_code" };
    }
  }

  // 3. Fuse.js fuzzy match
  const results = fuse.search(cleaned);
  if (results.length > 0 && typeof results[0].score === "number" && results[0].score <= fuzzyThreshold) {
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

export function getCatalogRiderById(id: string): CatalogRider | undefined {
  return PRODUCT_CATALOG.riders.find((r) => r.id === id);
}

export function matchPlanFromCatalog(rawCodeOrName: string): PlanMatchResult {
  return matchCatalogItem(rawCodeOrName, exactPlanCodeMap, compactPlanCodeMap, sortedPlanCodes, planFuse, 0.3);
}

export function matchRiderFromCatalog(rawCodeOrName: string): CatalogMatchResult {
  return matchCatalogItem(rawCodeOrName, exactCodeMap, compactCodeMap, sortedRiderCodes, riderFuse, 0.28);
}
