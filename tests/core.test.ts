import { validateBatch } from "../src/import";
import { describe, expect, it } from "vitest";
import { buildCashValueRowsForYears, detectPlanTheme, formatDeductibleClean, mergeParsedFiles } from "../src/mpos-parser";
import { buildWhatsAppPitches, buildSummarySheetHtml, PLAN_THEMES } from "../src/proposal-renderer";
import { unzipSync, strFromU8 } from "fflate";
import { wordBlob } from "../src/docx-exporter";
import type { ParsedQuotation, ProposalState } from "../src/types";

function makeMockQuote(overrides: Partial<ParsedQuotation>): ParsedQuotation {
  return {
    filename: "mock.pdf",
    client_name: "Alya",
    age: 40,
    gender: "Female",
    smoker: "No",
    occupation_class: "Class 1",
    product_line: "takaful",
    plan_name: "i-Great Evo",
    plan_theme: "shield",
    plan_type_label: "Term Takaful PIA",
    payment_term: "Regular Monthly",
    payment_term_years: 40,
    coverage_term: "40 Years (Up to Age 80)",
    coverage_term_years: 40,
    illustration_date: "2026-12-21",
    sum_covered_myr: 30000,
    monthly_myr: 300,
    annual_myr: 3600,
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

describe("JPOS Studio Core Regression Suite", () => {
  it("rejects mixed client profiles and incomplete quotations before merging", () => {
    const quote = makeMockQuote({});
    expect(() => validateBatch([quote, makeMockQuote({ age: 41 })])).toThrow(/mismatched Age/);
    expect(() => validateBatch([quote, makeMockQuote({ client_name: "" })])).toThrow(/Client Name/);
    expect(() => validateBatch([quote, makeMockQuote({ missing_fields: ["Medical Deductible"] })])).toThrow(
      /Medical Deductible/,
    );
  });
  it("keeps different payment periods on individual plans", () => {
    const combined = mergeParsedFiles([
      makeMockQuote({}),
      makeMockQuote({ payment_term: "20-Year Pay (Monthly)", payment_term_years: 20 }),
    ])!;
    expect(combined.payment_term).toBe("");
    expect(combined.matrix_rows.find((r) => r.label === "Term of Contribution")?.values).toEqual([
      "40 Years",
      "20 Years",
    ]);
  });
  it("recognizes T MESI250 as i-Medi Signature and T MEEV200 as i-Medi Evolusi", () => {
    expect(
      detectPlanTheme("i-Great Evo", [{ name: "T MESI250", sum_covered_myr: 250, monthly_myr: 180, annual_myr: 2160 }]),
    ).toBe("signature");
    expect(
      detectPlanTheme("i-Great Evo", [{ name: "T MEEV200", sum_covered_myr: 200, monthly_myr: 120, annual_myr: 1440 }]),
    ).toBe("evolusi");
  });

  it("triggers multi-plan comparison with distinct themes when Evo Evolusi + Evo Signature are merged", () => {
    const evolusi = makeMockQuote({
      filename: "evo_evolusi.pdf",
      plan_name: "i-Great Evo (i-Medi Evolusi)",
      plan_theme: "evolusi",
      monthly_myr: 333.15,
      annual_myr: 3997.8,
      riders: [{ name: "T MEEV200", sum_covered_myr: 200, monthly_myr: 120, annual_myr: 1440 }],
    });
    const sig = makeMockQuote({
      filename: "evo_sig.pdf",
      plan_name: "i-Great Evo (i-Medi Signature)",
      plan_theme: "signature",
      monthly_myr: 500,
      annual_myr: 6000,
      medical_deductible: "RM500 @ TGJ Hospital\nRM1,000 @ Non-TGJ Hospital",
      riders: [{ name: "T MESI250", sum_covered_myr: 250, monthly_myr: 180, annual_myr: 2160 }],
    });
    const merged = mergeParsedFiles([evolusi, sig])!;
    expect(merged.is_multi_plan).toBe(true);
    expect(merged.plan_theme).toBe("multi");
    expect(merged.options[0].label).toBe("Evo 1");
    expect(merged.options[1].label).toBe("Evo 2");
    expect(merged.options[0].plan_name).toContain("i-Medi Evolusi");
    expect(merged.options[1].plan_name).toContain("i-Medi Signature");

    const html = buildSummarySheetHtml(merged);
    expect(html).toContain(PLAN_THEMES.evolusi.bannerBg);
    expect(html).toContain(PLAN_THEMES.signature.bannerBg);
  });

  it("splits Mega Plus Accidental Death into 3 separate rows and keeps Nova/Chinta clean", () => {
    const nova = makeMockQuote({
      plan_name: "i-Great Nova",
      plan_theme: "nova",
      sum_covered_myr: 250000,
      monthly_myr: 360.2,
      annual_myr: 4322.4,
    });
    const mega = makeMockQuote({
      plan_name: "i-Great Mega Plus",
      plan_theme: "megaplus",
      sum_covered_myr: 300000,
      monthly_myr: 250,
      annual_myr: 3000,
    });
    const merged = mergeParsedFiles([nova, mega])!;
    const accMy = merged.matrix_rows.find((r) => r.label === "Accidental Death - Malaysia");
    const accPub = merged.matrix_rows.find((r) => r.label === "Accidental Death - Public Conveyance");
    const accOut = merged.matrix_rows.find((r) => r.label === "Accidental Death - Outside Malaysia");
    const hajj = merged.matrix_rows.find((r) => /Hajj/i.test(r.label));

    expect(accMy?.values).toEqual(["", "RM300,000 (100%)"]);
    expect(accPub?.values).toEqual(["", "RM600,000 (200%)"]);
    expect(accOut?.values).toEqual(["", "RM900,000 (300%)"]);
    expect(hajj?.values).toEqual(["RM500,000", ""]);
  });

  it("keeps additional and standard lifetime CI separate even at equal amounts", () => {
    const riders = ["T ALCI", "T LCI"].map((name) => ({
      name,
      monthly_myr: 20,
      annual_myr: 240,
      sum_covered_myr: 100000,
    }));
    const proposal = mergeParsedFiles([makeMockQuote({ riders })])!;
    expect(proposal.matrix_rows.filter((r) => /Critical Illness/.test(r.label))).toHaveLength(2);
  });
  it("uses conditional Majestik coverage in WhatsApp", () => {
    const proposal = mergeParsedFiles([makeMockQuote({ plan_theme: "majestik", sum_covered_myr: 0 })])!;
    expect(buildWhatsAppPitches(proposal).en).toContain("Full Refund");
    expect(buildWhatsAppPitches(proposal).bm).not.toContain("RM0");
  });
  it("displays printed Majestik figures without reconstructing totals or merging the accounts", () => {
    const q = makeMockQuote({
      plan_theme: "majestik",
      plan_name: "i-Great Majestik",
      majestik_meta: {
        basic_annual_myr: 6000,
        basic_total_myr: 55000,
        maturity_booster_myr: 18000,
        maturity_total_low_myr: 67045,
        maturity_total_high_myr: 91464.25,
        surrender: [{ year: 10, piaX: 1200, piaY: 2500, puaX: 750, puaY: 0 }],
        ib_bands: [{ start: 1, end: 5, amount: 300 }],
        eeb_bands: [
          { year: 1, amount: 300 },
          { year: 2, amount: 300 },
        ],
      },
    });
    const state = mergeParsedFiles([q])!;
    const cell = (label: string) => state.matrix_rows.find((r) => r.label === label)?.values[0];
    expect(cell("Total Basic Contribution")).toBe("RM55,000");
    expect(cell("Yearly Cash Payouts (Investment Booster)")).toBe("Yr 1 - 5: RM300/yr");
    expect(cell("Early Enhancer Bonus (Yr 1 - 2)")).toBe("Yr 1: RM300\nYr 2: RM300");
    expect(cell("Year 10 Surrender Value (PIA)")).toBe("RM2,500");
    expect(cell("Year 10 Surrender Value (PUA)")).toBe("RM0");
    expect(cell("Year 10 Cash Value")).toBeUndefined();
    expect(buildCashValueRowsForYears(state.options, [10]).at(-1)?.values).toEqual(["RM91,464.25"]);
  });

  it("never falls back to Non-Smoker when smoker is blank and generates valid DOCX", async () => {
    const state: ProposalState = {
      orientation: "portrait",
      client_name: "Test Client",
      age: 35,
      gender: "Male",
      smoker: "",
      occupation_class: "",
      product_line: "takaful",
      plan_name: "i-Great Evo",
      plan_theme: "signature",
      payment_term: "Regular Monthly",
      coverage_term: "40 Years",
      illustration_date: "2026-12-21",
      meeting_slot_en: "tomorrow",
      meeting_slot_bm: "esok",
      advisor_note: "",
      campaign_banner: "",
      campaign_banner_bm: "",
      custom_fields: [],
      options: [
        { label: "Option A", sum_covered_myr: 100000, monthly_myr: 200, annual_myr: 2400, recommended: true },
        {
          label: "Option B (Hidden)",
          sum_covered_myr: 200000,
          monthly_myr: 400,
          annual_myr: 4800,
          recommended: false,
          hidden: true,
        },
      ],
      matrix_rows: [{ section: "Protection & Benefits", label: "Death / TPD", values: ["RM100,000", "RM200,000"] }],
    };
    const html = buildSummarySheetHtml(state);
    expect(html).toContain("Smoker: N/A");
    expect(html).not.toContain("Non-Smoker");
    expect(html).toContain("Option A");
    expect(html).not.toContain("Option B (Hidden)");

    const blob = await wordBlob(state);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const xml = strFromU8(files["word/document.xml"]);
    expect(files["word/styles.xml"]).toBeDefined();
    expect(xml).toContain("Option A");
    expect(xml).toContain("RM100,000");
    expect(xml).not.toContain("Option B (Hidden)");
    expect(xml).not.toContain("RM200,000");
  });
});

describe("Medical deductible wording variants", () => {
  it("reads plain RM amounts", () => {
    expect(formatDeductibleClean("RM500 deductible per certificate year")).toBe("RM500 / Certificate Year");
    expect(formatDeductibleClean("RM3,000 deductible per certificate year")).toBe("RM3,000 / Certificate Year");
  });
  it("reads the RM20,000 retirement option wording", () => {
    expect(
      formatDeductibleClean("RM20,000 with retirement option deductible per certificate year. Outpatient Treatment: 5% co-takaful up to RM500"),
    ).toBe("RM20,000 / Certificate Year (Retirement Option)");
  });
  it("keeps TGJ and Non-TGJ deductibles together", () => {
    expect(formatDeductibleClean("RM500 @ TGJ Hospital RM1,000 @ Non-TGJ Hospital")).toBe(
      "RM500 @ TGJ Hospital\nRM1,000 @ Non-TGJ Hospital",
    );
  });
  it("reads label-first wording and co-takaful only plans", () => {
    expect(formatDeductibleClean("Deductible RM500 per certificate year")).toBe("RM500 / Certificate Year");
    expect(formatDeductibleClean("Deductible of RM1,000")).toBe("RM1,000");
    expect(formatDeductibleClean("5% co-takaful up to RM500 per certificate year")).toBe("5% Co-Takaful (up to RM500)");
  });
  it("stays blank when nothing is stated", () => {
    expect(formatDeductibleClean("Hospital Room & Board RM200")).toBe("");
  });
});