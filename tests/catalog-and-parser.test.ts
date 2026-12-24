import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import rawCatalog from "../src/data/product-catalog.json";
import {
  PRODUCT_CATALOG,
  matchRiderFromCatalog,
  validateProductCatalog,
} from "../src/product-catalog";
import { KeywordScanner, defaultKeywordScanner } from "../src/keyword-scanner";
import { buildComparisonMatrix, mergeParsedFiles } from "../src/mpos-parser";
import { buildRedactedDebugPayload, isDebugMode, scrubPiiText } from "../src/debug-inspector";
import { buildNanoBananaPrompt, buildSummarySheetHtml } from "../src/proposal-renderer";
import type { ParsedQuotation } from "../src/types";

function makeSampleQuote(overrides: Partial<ParsedQuotation> = {}): ParsedQuotation {
  return {
    filename: "evo-test.pdf",
    client_name: "Ahmad Razak",
    age: 32,
    gender: "Male",
    smoker: "No",
    occupation_class: "Class 1",
    product_line: "takaful",
    plan_name: "i-Great Evo",
    plan_theme: "shield",
    plan_type_label: "Term Takaful PIA",
    payment_term: "Regular Monthly",
    payment_term_years: 48,
    coverage_term: "48 Years (Up to Age 80)",
    coverage_term_years: 48,
    illustration_date: "2026-12-24",
    sum_covered_myr: 200000,
    monthly_myr: 250,
    annual_myr: 3000,
    medical_annual_limit: "RM2,000,000",
    medical_deductible: "RM500 / Certificate Year",
    majestik_meta: null,
    highlights: [],
    riders: [],
    cash_value_projection: [],
    all_cash_values: [],
    missing_fields: [],
    raw_preview: "",
    ...overrides,
  };
}

describe("v4.2.0 Product Catalog & Fuse.js Fuzzy Rider Matching", () => {
  it("validates src/data/product-catalog.json with Valibot and rejects malformed catalog entries", () => {
    const parsed = validateProductCatalog(rawCatalog);
    expect(parsed.version).toBe("4.2.0");
    expect(parsed.riders.length).toBeGreaterThanOrEqual(10);
    expect(parsed.keyword_rules.length).toBeGreaterThanOrEqual(5);

    expect(() => validateProductCatalog({ version: "4.2.0", riders: [], keyword_rules: [] })).toThrow();
    expect(() =>
      validateProductCatalog({
        version: "4.2.0",
        riders: [{ id: "", codes: [], aliases: [], bucket: "invalid_bucket", label_en: "", label_bm: "" }],
        keyword_rules: [],
      }),
    ).toThrow();
  });

  it("matches exact and messy fuzzy rider variants to catalog entries with EN & BM labels", () => {
    const j89 = matchRiderFromCatalog("J89 T LCI");
    expect(j89.matched).toBe(true);
    expect(j89.matchType).toBe("exact_code");
    expect(j89.entry?.id).toBe("ci_accelerating");
    expect(j89.entry?.label_en).toContain("Critical Illness");
    expect(j89.entry?.label_bm).toContain("Penyakit Kritikal");

    const hyphenLci = matchRiderFromCatalog("T-LCI");
    expect(hyphenLci.matched).toBe(true);
    expect(hyphenLci.entry?.id).toBe("ci_accelerating");

    const earlyFuzzy = matchRiderFromCatalog("Early Lifetime CI");
    expect(earlyFuzzy.matched).toBe(true);
    expect(earlyFuzzy.entry?.id).toBe("early_lci");
    expect(earlyFuzzy.entry?.label_bm).toContain("Penyakit Kritikal Awal");

    const unknown = matchRiderFromCatalog("Z999 SUPER NEW RIDER");
    expect(unknown.matched).toBe(false);
    expect(unknown.matchType).toBe("unmapped");
  });

  it("preserves unmapped riders via zero-drop pass-through in buildComparisonMatrix", () => {
    const rows = buildComparisonMatrix(
      [
        {
          label: "Option A",
          plan_name: "i-Great Evo",
          plan_theme: "shield",
          sum_covered_myr: 200000,
          monthly_myr: 250,
          annual_myr: 3000,
          recommended: true,
          riders: [
            {
              name: "Z999 SUPER NEW RIDER",
              sum_covered_myr: 75000,
              monthly_myr: 35,
              annual_myr: 420,
              coverage_term_years: 20,
              unmapped: true,
            },
          ],
        },
      ],
      "takaful",
      "48 Years",
      false,
    );

    const unmappedRow = rows.find((r) => /Z999 SUPER NEW/i.test(r.label));
    expect(unmappedRow).toBeDefined();
    expect(unmappedRow?.unmapped).toBe(true);
    expect(unmappedRow?.values[0]).toContain("RM75,000");
    expect(unmappedRow?.values[0]).toContain("RM35/mo");
    expect(unmappedRow?.values[0]).toContain("20 Years");
  });
});

describe("v4.2.0 Aho-Corasick KeywordScanner & Auto-Detected Step 5 Notes", () => {
  it("detects overlapping multi-keyword rules in a single pass with NRIC redaction and no duplicates", () => {
    const scanner = new KeywordScanner();
    const pages = [
      "Page 1: Client NRIC 880101-14-5566. Accelerating Critical Illness benefits are deducted from basic sum covered. Severity 25% up to RM50,000 and Early Stage coverage.",
      "Page 2: Juvenile Lien applies for children below age 5. Deductible RM500 per certificate year with Co-Takaful option. Enjoy Cashback Promosi for new signups!",
      "Page 3: Repeated deductible and accelerating mention should not duplicate rules.",
    ];

    const detections = scanner.scanPages(pages);
    const ids = detections.map((d) => d.ruleId);
    expect(ids).toEqual(
      expect.arrayContaining([
        "accelerated_ci",
        "early_ci_cap",
        "juvenile_lien",
        "deductible_cotakaful",
        "promo_campaign",
      ]),
    );
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of detections) {
      expect(d.snippet).not.toContain("880101-14-5566");
      expect(d.title_en).not.toContain("\u2014");
      expect(d.title_bm).not.toContain("\u2014");
      expect(d.body_en).not.toContain("\u2014");
      expect(d.body_bm).not.toContain("\u2014");
    }
  });

  it("populates deduplicated bilingual warning notes in mergeParsedFiles and feeds promo into Nano Banana brief", () => {
    const detections = defaultKeywordScanner.scanText(
      "Accelerating CI rider, Early Stage severity 25%, Juvenile Lien below age 5, Cashback promo campaign.",
    );
    const q1 = makeSampleQuote({ filename: "a.pdf", monthly_myr: 200, annual_myr: 2400, detected_rules: detections });
    const q2 = makeSampleQuote({ filename: "b.pdf", monthly_myr: 300, annual_myr: 3600, detected_rules: detections });

    const merged = mergeParsedFiles([q1, q2])!;
    expect(merged.detected_rules?.length).toBeGreaterThanOrEqual(4);

    const labels = merged.custom_fields.map((f) => f.label);
    expect(labels).toContain("Accelerated CI Notice");
    expect(labels).toContain("Early CI Cap");
    expect(labels).toContain("Juvenile Lien Notice");
    expect(new Set(labels).size).toBe(labels.length);

    const bmHtml = buildSummarySheetHtml({ ...merged, doc_lang: "bm" });
    expect(bmHtml).toContain("Nota Penyakit Kritikal Dipercepat");
    expect(bmHtml).toContain("Had Penyakit Kritikal Awal");
    expect(bmHtml).toContain("Nota Lien Juvana");
    expect(bmHtml).not.toContain("\u2014");

    const nbPrompt = buildNanoBananaPrompt(merged);
    expect(nbPrompt).toContain("Promotional Badge Callout");
    expect(nbPrompt).toContain("Detected Product Notes to Respect");
    expect(nbPrompt).not.toContain("\u2014");
  });
});

describe("v4.2.0 PDPA-Safe ?debug=1 Layout Inspector", () => {
  it("activates only when ?debug=1 is present and scrubs all PII from exported layout JSON", () => {
    expect(isDebugMode("")).toBe(false);
    expect(isDebugMode("?sample=1")).toBe(false);
    expect(isDebugMode("?debug=1")).toBe(true);
    expect(isDebugMode("?sample=1&debug=1")).toBe(true);

    const dirtyQuote = makeSampleQuote({
      client_name: "Ahmad Razak",
      riders: [
        {
          name: "J89 T LCI - Ahmad Razak 880101-14-5566 012-3456789 ahmad.razak@example.com",
          sum_covered_myr: 100000,
          monthly_myr: 50,
          annual_myr: 600,
          coverage_term_years: 30,
        },
      ],
      debug_meta: {
        pageCount: 12,
        benefitHeaders: [
          { label: "Basic Plan (Policy #1234567890) Jalan Ampang", x: 36, y: 475 },
          { label: "Coverage Term", x: 145, y: 475 },
        ],
        cashValueHeaders: [{ label: "Scenario Y 1988-01-01", x: 420, y: 520 }],
      },
      detected_rules: defaultKeywordScanner.scanText("Accelerating CI"),
    });

    const report = buildRedactedDebugPayload([dirtyQuote], "4.2.0");
    const serialized = JSON.stringify(report);

    expect(report.appVersion).toBe("4.2.0");
    expect(report.catalogVersion).toBe(PRODUCT_CATALOG.version);
    expect(report.files[0].pageCount).toBe(12);
    expect(report.files[0].riders[0].matchType).toBe("exact_code");
    expect(report.files[0].triggeredRuleIds).toContain("accelerated_ci");

    expect(serialized).not.toContain("Ahmad Razak");
    expect(serialized).not.toContain("880101-14-5566");
    expect(serialized).not.toContain("012-3456789");
    expect(serialized).not.toContain("ahmad.razak@example.com");
    expect(serialized).not.toContain("1234567890");
    expect(serialized).not.toContain("Jalan Ampang");
    expect(serialized).not.toContain("1988-01-01");
    expect(serialized).not.toContain("\u2014");

    const scrubbed = scrubPiiText(
      "Client: Siti Aminah | NRIC 880101-14-5566 | Tel 012-3456789 | siti@mail.com",
      ["Siti Aminah"],
    );
    expect(scrubbed).not.toContain("Siti Aminah");
    expect(scrubbed).not.toContain("880101-14-5566");
    expect(scrubbed).not.toContain("012-3456789");
    expect(scrubbed).not.toContain("siti@mail.com");
  });

  it("ensures zero em dashes in product-catalog.json and CHANGELOG.md (including v4.2.0)", () => {
    const catalogRawText = readFileSync(resolve(process.cwd(), "src/data/product-catalog.json"), "utf-8");
    const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf-8");
    expect(catalogRawText).not.toContain("\u2014");
    expect(changelog).toContain("v4.2.0");
    expect(changelog).not.toContain("\u2014");
  });
});
