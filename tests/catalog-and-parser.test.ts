import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import rawCatalog from "../src/data/product-catalog.json";
import {
  PRODUCT_CATALOG,
  matchPlanFromCatalog,
  matchRiderFromCatalog,
  validateProductCatalog,
} from "../src/product-catalog";
import { KeywordScanner, defaultKeywordScanner } from "../src/keyword-scanner";
import {
  buildComparisonMatrix,
  buildProductOptionLabels,
  formatClientName,
  formatDeductibleClean,
  mergeParsedFiles,
  parsePdfArrayBuffer,
  resolveOptionDisplayLabels,
} from "../src/mpos-parser";
import { formatCatalogError } from "../src/error-catalog";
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

describe("v4.3.0 Product Catalog & Fuse.js Fuzzy Plan/Rider Matching", () => {
  it("validates src/data/product-catalog.json with Valibot and rejects malformed catalog entries", () => {
    const parsed = validateProductCatalog(rawCatalog);
    expect(parsed.version).toBe("4.3.0");
    expect(parsed.plans.length).toBeGreaterThanOrEqual(7);
    expect(parsed.riders.length).toBeGreaterThanOrEqual(16);
    expect(parsed.keyword_rules.length).toBeGreaterThanOrEqual(5);

    expect(() => validateProductCatalog({ version: "4.3.0", plans: [], riders: [], keyword_rules: [] })).toThrow();
    expect(() =>
      validateProductCatalog({
        version: "4.3.0",
        plans: [],
        riders: [{ id: "", codes: [], aliases: [], bucket: "invalid_bucket", label_en: "", label_bm: "" }],
        keyword_rules: [],
      }),
    ).toThrow();
  });

  it("matches all 7 GETB plan codes and fuzzy plan names via matchPlanFromCatalog", () => {
    const planChecks: Array<[string, string]> = [
      ["0738", "evo"],
      ["0754", "inspirasi"],
      ["0758", "nova"],
      ["0764", "mega_plus"],
      ["4001", "yaqeen"],
      ["4004", "majestik"],
      ["4005", "chinta"],
    ];

    for (const [code, expectedId] of planChecks) {
      const result = matchPlanFromCatalog(code);
      expect(result.matched).toBe(true);
      expect(result.matchType).toBe("exact_code");
      expect(result.entry?.id).toBe(expectedId);
    }

    const inspirasi = matchPlanFromCatalog("Inspirasi");
    expect(inspirasi.matched).toBe(true);
    expect(inspirasi.entry?.id).toBe("inspirasi");

    const yaqeen = matchPlanFromCatalog("Yaqeen");
    expect(yaqeen.matched).toBe(true);
    expect(yaqeen.entry?.id).toBe("yaqeen");

    const majestik = matchPlanFromCatalog("i-Great Majestik");
    expect(majestik.matched).toBe(true);
    expect(majestik.entry?.id).toBe("majestik");

    const unknownPlan = matchPlanFromCatalog("9999 UNKNOWN PLAN");
    expect(unknownPlan.matched).toBe(false);
    expect(unknownPlan.matchType).toBe("unmapped");
  });

  it("resolves internal GETB J/A rider codes, commission profiles, and flags", () => {
    const j190 = matchRiderFromCatalog("J190");
    expect(j190.matched).toBe(true);
    expect(j190.entry?.id).toBe("medical_shield_step_up");
    expect(j190.entry?.commission_profile).toBe("step_up_medical");

    const j184 = matchRiderFromCatalog("J184");
    expect(j184.matched).toBe(true);
    expect(j184.entry?.id).toBe("medical_evolusi");
    expect(j184.entry?.commission_profile).toBe("medical_card");

    const j201 = matchRiderFromCatalog("J201");
    expect(j201.matched).toBe(true);
    expect(j201.entry?.id).toBe("medical_signature");
    expect(j201.entry?.commission_profile).toBe("medical_card");

    const j169 = matchRiderFromCatalog("J169");
    expect(j169.matched).toBe(true);
    expect(j169.entry?.id).toBe("saver_investment");
    expect(j169.entry?.commission_profile).toBe("saver");

    const j72 = matchRiderFromCatalog("J72");
    expect(j72.matched).toBe(true);
    expect(j72.entry?.id).toBe("saver_investment");
    expect(j72.entry?.commission_profile).toBe("saver");

    const j79 = matchRiderFromCatalog("J79");
    expect(j79.matched).toBe(true);
    expect(j79.entry?.id).toBe("ci_unit_deducting");
    expect(j79.entry?.commission_profile).toBe("unit_deducting");
    expect(j79.entry?.flags).toContain("unit_deducting");

    const j98 = matchRiderFromCatalog("J98");
    expect(j98.matched).toBe(true);
    expect(j98.entry?.id).toBe("contributor_payer");
    expect(j98.entry?.flags).toContain("requires_payer");

    const a402 = matchRiderFromCatalog("A402");
    expect(a402.matched).toBe(true);
    expect(a402.entry?.id).toBe("contributor_payer");
    expect(a402.entry?.flags).toContain("requires_payer");

    const j107 = matchRiderFromCatalog("J107");
    expect(j107.matched).toBe(true);
    expect(j107.entry?.id).toBe("early_lci");
    expect(j107.entry?.requires_codes).toContain("J89");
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

  it("prevents base plan codes from hijacking rider strings and prioritizes longest code match", () => {
    const evoMedi = matchRiderFromCatalog("0738 - J184 Medi Evolusi 200");
    expect(evoMedi.matched).toBe(true);
    expect(evoMedi.entry?.id).toBe("medical_evolusi");
    expect(evoMedi.entry?.id).not.toBe("basic_death_tpd");

    const earlyElci = matchRiderFromCatalog("J89 T ELCI");
    expect(earlyElci.matched).toBe(true);
    expect(earlyElci.entry?.id).toBe("early_lci");
    expect(earlyElci.entry?.id).not.toBe("ci_accelerating");

    const inspirasi = matchPlanFromCatalog("0754");
    expect(inspirasi.matched).toBe(true);
    expect(inspirasi.entry?.name).toBe("i-Great Inspirasi");

    const yaqeen = matchPlanFromCatalog("4001");
    expect(yaqeen.matched).toBe(true);
    expect(yaqeen.entry?.name).toBe("i-Great Yaqeen");
  });

  it("formats Evo Signature dual TGJ/Non-TGJ deductibles, R&B 20% escalator, No Lifetime Limit & Outpatient Benefits", () => {
    // Wide spacing TGJ / Non-TGJ extraction
    const wideTgj = formatDeductibleClean(
      "Deductible: RM500 per certificate year at any approved TGJ Panel Hospital; RM1,000 per certificate year at Non-TGJ Hospital",
    );
    expect(wideTgj).toBe("RM500 @ TGJ Hospital\nRM1,000 @ Non-TGJ Hospital");

    const rows = buildComparisonMatrix(
      [
        {
          label: "Evo 1",
          plan_name: "i-Great Evo (i-Medi Signature)",
          plan_theme: "signature",
          sum_covered_myr: 200000,
          monthly_myr: 320,
          annual_myr: 3840,
          coverage_term: "48 Years (Up to Age 80)",
          coverage_term_years: 48,
          medical_annual_limit: "RM2,500,000",
          medical_deductible: "RM500 / Certificate Year",
          recommended: true,
          riders: [
            {
              name: "T MESI250 - i-Medi Signature",
              sum_covered_myr: 250,
              monthly_myr: 180,
              annual_myr: 2160,
              coverage_term_years: 48,
            },
          ],
        },
        {
          label: "Evo 2",
          plan_name: "i-Great Evo (i-Medi Evolusi)",
          plan_theme: "evolusi",
          sum_covered_myr: 200000,
          monthly_myr: 240,
          annual_myr: 2880,
          coverage_term: "48 Years (Up to Age 80)",
          coverage_term_years: 48,
          medical_annual_limit: "RM2,000,000",
          medical_deductible: "RM500 / Certificate Year",
          recommended: false,
          riders: [
            {
              name: "T MEEV200 - i-Medi Evolusi",
              sum_covered_myr: 200,
              monthly_myr: 120,
              annual_myr: 1440,
              coverage_term_years: 48,
            },
          ],
        },
        {
          label: "Evo 3",
          plan_name: "i-Great Evo (i-Medi Signature)",
          plan_theme: "signature",
          sum_covered_myr: 200000,
          monthly_myr: 360,
          annual_myr: 4320,
          coverage_term: "48 Years (Up to Age 80)",
          coverage_term_years: 48,
          medical_annual_limit: "RM2,500,000",
          medical_deductible: "Zero Deductible",
          recommended: false,
          riders: [
            {
              name: "T MESI400 - i-Medi Signature",
              sum_covered_myr: 400,
              monthly_myr: 220,
              annual_myr: 2640,
              coverage_term_years: 48,
            },
          ],
        },
      ],
      "takaful",
      "48 Years (Up to Age 80)",
      false,
    );

    const maturityRow = rows.find((r) => r.label === "Plan Maturity Age");
    expect(maturityRow?.values[0]).toContain("(Auto Extension Until Age 100)");
    expect(maturityRow?.values[1]).toContain("(Auto Extension Until Age 100)");

    const rbRow = rows.find((r) => r.label === "Room & Board");
    expect(rbRow?.values[0]).toContain("(Increases by 20% every 5 yrs subject to no claims)");
    expect(rbRow?.values[0]).toContain("Max R&B = RM500/Day");
    expect(rbRow?.values[1]).toContain("(Increases by 20% every 5 yrs subject to no claims)");
    expect(rbRow?.values[1]).toContain("Max R&B = RM400/Day");
    expect(rbRow?.values[2]).toContain("Max R&B = RM800/Day");

    const dedRow = rows.find((r) => r.label === "Deductible");
    expect(dedRow?.values[0]).toBe("RM500 @ TGJ Hospital\nRM1,000 @ Non-TGJ Hospital");
    expect(dedRow?.values[1]).toBe("RM500 / Certificate Year");
    expect(dedRow?.values[2]).toBe("Zero Deductible");

    const outRow = rows.find((r) => r.label === "Outpatient Benefits");
    expect(outRow).toBeDefined();
    expect(outRow?.values[0]).toContain("5% co-takaful");
    expect(outRow?.values[1]).toContain("12 Specified Illnesses");

    const alRow = rows.find((r) => r.label === "Annual Limit");
    expect(alRow?.values[0]).toBe("RM2,500,000\nNo Lifetime Limit");
    expect(alRow?.values[1]).toBe("RM2,000,000\nNo Lifetime Limit");
  });

  it("formats centralized Error Catalogue messages cleanly without em dashes", async () => {
    const msg = formatCatalogError("JPOS-PDF-002");
    expect(msg).toContain("[JPOS-PDF-002]");
    expect(msg).toContain("MPOS");
    expect(msg).not.toContain("\u2014");

    // Minimal valid 1-page PDF with empty text layer triggers [JPOS-PDF-002]
    const blankPdfStr = [
      "%PDF-1.4",
      "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
      "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
      "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >> endobj",
      "xref",
      "0 4",
      "0000000000 65535 f ",
      "0000000009 00000 n ",
      "0000000058 00000 n ",
      "0000000115 00000 n ",
      "trailer << /Size 4 /Root 1 0 R >>",
      "startxref",
      "189",
      "%%EOF",
    ].join("\n");
    const blankBuf = new TextEncoder().encode(blankPdfStr).buffer;
    await expect(parsePdfArrayBuffer(blankBuf, "scanned.pdf")).rejects.toThrow(/\[JPOS-PDF-002\]/);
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
      "Page 1: Client NRIC 000000-00-0000. Accelerating Critical Illness benefits are deducted from basic sum covered. Severity 25% up to RM50,000 and Early Stage coverage.",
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
      expect(d.snippet).not.toContain("000000-00-0000");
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
          name: "J89 T LCI - Ahmad Razak 000000-00-0000 012-3456789 ahmad.razak@example.com",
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
    expect(serialized).not.toContain("000000-00-0000");
    expect(serialized).not.toContain("012-3456789");
    expect(serialized).not.toContain("ahmad.razak@example.com");
    expect(serialized).not.toContain("1234567890");
    expect(serialized).not.toContain("Jalan Ampang");
    expect(serialized).not.toContain("1988-01-01");
    expect(serialized).not.toContain("\u2014");

    const scrubbed = scrubPiiText(
      "Client: Siti Aminah | NRIC 000000-00-0000 | Jammed NRIC000000000000 | Slash 000000/00/0000 | Tel 012-3456789 | siti@mail.com",
      ["Siti Aminah"],
    );
    expect(scrubbed).not.toContain("Siti Aminah");
    expect(scrubbed).not.toContain("000000-00-0000");
    expect(scrubbed).not.toContain("000000000000");
    expect(scrubbed).not.toContain("000000/00/0000");
    expect(scrubbed).not.toContain("012-3456789");
    expect(scrubbed).not.toContain("siti@mail.com");

    // Partial client name token (>= 4 chars) is masked without scrubbing insurance stopwords
    const partialScrubbed = scrubPiiText(
      "Basic Plan for Razak with Total Benefit Rider",
      ["Ahmad bin Razak"],
    );
    expect(partialScrubbed).not.toContain("Razak");
    expect(partialScrubbed).toContain("Basic Plan");
    expect(partialScrubbed).toContain("Total Benefit Rider");
  });

  it("auto-capitalizes PDF client names and normalizes ALL-CAPS honorifics", () => {
    expect(formatClientName("MR AHMAD BIN RAZAK")).toBe("Mr Ahmad bin Razak");
    expect(formatClientName("MRS. SITI NUR-AZIZAH BINTI ALI")).toBe("Mrs. Siti Nur-Azizah binti Ali");
    expect(formatClientName("ENCIK muhammad faiz")).toBe("Encik Muhammad Faiz");
    expect(formatClientName("ahmad razak")).toBe("Ahmad Razak");
    expect(formatClientName("SURESH A/L KUMAR")).toBe("Suresh a/l Kumar");
    expect(formatClientName("Miss Pei")).toBe("Miss Pei");
  });

  it("names columns with concise product labels (Evo 1, Evo 2, Nova 1, Nova 2, Chinta)", () => {
    expect(
      buildProductOptionLabels([
        { plan_name: "i-Great Evo (i-Medi Evolusi)" },
        { plan_name: "i-Great Evo (i-Medi Signature)" },
        { plan_name: "i-Great Nova" },
        { plan_name: "i-Great Nova" },
        { plan_name: "i-Great Chinta" },
      ]),
    ).toEqual(["Evo 1", "Evo 2", "Nova 1", "Nova 2", "Chinta"]);

    const single = mergeParsedFiles([makeSampleQuote({ plan_name: "i-Great Chinta" })])!;
    expect(single.options[0].label).toBe("Chinta");

    // Existing saved drafts with legacy "Option A/B/C/D" labels resolve to concise product names
    expect(
      resolveOptionDisplayLabels(
        [
          { label: "Option A - i-Great Evo (i-Medi Evolusi)", plan_name: "i-Great Evo (i-Medi Evolusi)" },
          { label: "Option B - i-Great Evo (i-Medi Signature)", plan_name: "i-Great Evo (i-Medi Signature)" },
          { label: "Option C - i-Great Nova", plan_name: "i-Great Nova" },
          { label: "Option D - i-Great Chinta", plan_name: "i-Great Chinta" },
        ],
        "Multi-Plan Takaful Comparison",
      ),
    ).toEqual(["Evo 1", "Evo 2", "Nova", "Chinta"]);
  });

  it("ensures zero em dashes in product-catalog.json and CHANGELOG.md (including v4.2.0)", () => {
    const catalogRawText = readFileSync(resolve(process.cwd(), "src/data/product-catalog.json"), "utf-8");
    const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf-8");
    expect(catalogRawText).not.toContain("\u2014");
    expect(changelog).toContain("v4.2.0");
    expect(changelog).not.toContain("\u2014");
  });
});
