import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { parse } from "valibot";
import { proposalSchema } from "../src/model";
import { SAMPLE_STATE } from "../src/sample";
import {
  applyCashValueYearsToMatrix,
  buildCashValueRowsForYears,
  buildComparisonMatrix,
  extractClientProfile,
  parseBenefitTable,
  parseYearList,
  validateCashValueYearsInput,
} from "../src/mpos-parser";
import {
  buildAppointmentClose,
  buildNanoBananaPrompt,
  buildSummarySheetHtml,
  buildWhatsAppPitches,
  detectPlanArchetype,
  detectPromotion,
  formatAdvisorContact,
  PLAN_THEMES,
  resolveAdvisorNote,
  resolvePlanTheme,
  visiblePlan,
  WHATSAPP_PITCH_TEMPLATES,
} from "../src/proposal-renderer";
import {
  CONCEPT_FRAMES,
  translateCommonPhrase,
  translateCustomLabel,
  translateCustomValue,
  translateMatrixValue,
  translateMetaValue,
  translateOptionLabel,
  translateRowLabel,
  translateSectionLabel,
} from "../src/language";
import { buildDocxHtml, buildDocxStylesheet, wordBlob } from "../src/docx-exporter";
import type { PdfTextItem } from "../src/pdf-engine";
import type { ParsedQuotation, ProposalState } from "../src/types";

const idbStore = new Map<string, unknown>();
const idbMocks = vi.hoisted(() => ({
  failSet: false,
  parseImpl: vi.fn(),
}));

vi.mock("idb-keyval", () => ({
  get: vi.fn(async (key: string) => idbStore.get(key)),
  set: vi.fn(async (key: string, value: unknown) => {
    if (idbMocks.failSet) throw new DOMException("Quota exceeded", "QuotaExceededError");
    idbStore.set(key, value);
  }),
  del: vi.fn(async (key: string) => {
    idbStore.delete(key);
  }),
}));

vi.mock("../src/mpos-parser", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/mpos-parser")>();
  return {
    ...actual,
    parsePdfArrayBuffer: idbMocks.parseImpl,
  };
});

function makeQuote(filename: string): ParsedQuotation {
  return {
    filename,
    client_name: "Alya",
    age: 30,
    gender: "Female",
    smoker: "No",
    occupation_class: "Class 1",
    product_line: "takaful",
    plan_name: "i-Great Evo",
    plan_theme: "shield",
    plan_type_label: "Term Takaful PIA",
    payment_term: "Regular Monthly",
    payment_term_years: 30,
    coverage_term: "30 Years",
    coverage_term_years: 30,
    illustration_date: "2026-12-23",
    sum_covered_myr: 100000,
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
  };
}

function makePdfFile(name: string): File {
  return {
    name,
    arrayBuffer: async () => new ArrayBuffer(8),
  } as unknown as File;
}

describe("v4.1.1 bugfix regressions", () => {
  const originalLocalStorage = globalThis.localStorage;
  let lsData: Map<string, string>;
  let lsFailSet = false;

  beforeEach(() => {
    idbStore.clear();
    idbMocks.failSet = false;
    idbMocks.parseImpl.mockReset();
    lsData = new Map<string, string>();
    lsFailSet = false;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => lsData.get(k) ?? null,
        setItem: (k: string, v: string) => {
          if (lsFailSet) throw new DOMException("Quota exceeded", "QuotaExceededError");
          lsData.set(k, v);
        },
        removeItem: (k: string) => {
          lsData.delete(k);
        },
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: originalLocalStorage,
    });
  });

  it("passes hasOpenQuotes=true when open and locked PDFs are imported together", async () => {
    const { PdfPasswordError } = await import("../src/pdf-engine");
    const { parseFilesWithUnlock, sessionPasswords } = await import("../src/unlock");
    sessionPasswords.clear();

    const openQuote = makeQuote("open.pdf");
    idbMocks.parseImpl.mockImplementation(async (_buf: ArrayBuffer, name: string, password: string | null) => {
      if (name === "open.pdf") return openQuote;
      if (name === "locked.pdf" && !password) throw new PdfPasswordError(false);
      throw new PdfPasswordError(true);
    });

    let seenHasOpen: boolean | undefined;
    const result = await parseFilesWithUnlock([makePdfFile("open.pdf"), makePdfFile("locked.pdf")], async (items, hasOpen) => {
      seenHasOpen = hasOpen;
      items[0].status = "skipped";
      return true;
    });

    expect(seenHasOpen).toBe(true);
    expect(result).toEqual([openQuote]);
  });

  it("passes hasOpenQuotes=false when only locked PDFs are imported and rejects if all skipped", async () => {
    const { PdfPasswordError } = await import("../src/pdf-engine");
    const { parseFilesWithUnlock, sessionPasswords } = await import("../src/unlock");
    sessionPasswords.clear();

    idbMocks.parseImpl.mockImplementation(async () => {
      throw new PdfPasswordError(false);
    });

    let seenHasOpen: boolean | undefined;
    await expect(
      parseFilesWithUnlock([makePdfFile("locked.pdf")], async (items, hasOpen) => {
        seenHasOpen = hasOpen;
        items[0].status = "skipped";
        return true;
      }),
    ).rejects.toThrow(/No PDFs were unlocked/);
    expect(seenHasOpen).toBe(false);
  });

  it("throws non-password errors from tryUnlock instead of marking wrong password", async () => {
    const { tryUnlock, sessionPasswords } = await import("../src/unlock");
    sessionPasswords.clear();

    idbMocks.parseImpl.mockRejectedValueOnce(new Error("Corrupt PDF header"));
    const item: import("../src/unlock").LockedItem = {
      index: 0,
      name: "bad.pdf",
      buf: new ArrayBuffer(4),
      status: "locked",
    };
    await expect(tryUnlock(item, "secret")).rejects.toThrow(/Corrupt PDF header/);
    expect(item.status).toBe("locked");
  });

  it("auto-renames duplicate saved quote titles unless overwrite=true", async () => {
    const { saveQuoteToLibrary, listSavedQuotes } = await import("../src/storage");
    const state = { ...structuredClone(SAMPLE_STATE), client_name: "Alya", plan_name: "i-Great Evo" };

    const first = await saveQuoteToLibrary(state, "Alya - i-Great Evo", "p1");
    expect(first.saved).toBe(true);
    expect(first.entry?.title).toBe("Alya - i-Great Evo");
    expect(first.renamedFrom).toBeUndefined();

    const second = await saveQuoteToLibrary(state, "alya - i-great evo", "p1");
    expect(second.saved).toBe(true);
    expect(second.entry?.title).toBe("alya - i-great evo (2)");
    expect(second.renamedFrom).toBe("alya - i-great evo");

    const all = await listSavedQuotes("p1");
    expect(all).toHaveLength(2);

    const overwritten = await saveQuoteToLibrary(state, "Alya - i-Great Evo", "p1", { overwrite: true });
    expect(overwritten.saved).toBe(true);
    expect(overwritten.entry?.id).toBe(first.entry?.id);
    expect(await listSavedQuotes("p1")).toHaveLength(2);
  });

  it("reports guest mode and storage quota failures honestly", async () => {
    const { GUEST_PROFILE_ID, saveActiveState, saveQuoteToLibrary } = await import("../src/storage");
    const state = structuredClone(SAMPLE_STATE);

    const guestRes = await saveQuoteToLibrary(state, "Test", GUEST_PROFILE_ID);
    expect(guestRes).toEqual({ entry: null, saved: false, reason: "guest" });
    expect(idbStore.size).toBe(0);

    idbMocks.failSet = true;
    lsFailSet = true;
    expect(await saveActiveState(state, "p1")).toBe(false);

    const quotaRes = await saveQuoteToLibrary(state, "Quota Test", "p1");
    expect(quotaRes.saved).toBe(false);
    expect(quotaRes.reason).toBe("quota");
  });

  it("passes password directly to openPdfWithOxide without withPdfPassword", async () => {
    const pdfEngine = await import("../src/pdf-engine");
    expect("withPdfPassword" in pdfEngine).toBe(false);
    expect(typeof pdfEngine.openPdfWithOxide).toBe("function");
    expect(pdfEngine.openPdfWithOxide.length).toBe(1); // second param has default value
  });
});

function makeBaseState(overrides: Partial<ProposalState> = {}): ProposalState {
  return {
    ...structuredClone(SAMPLE_STATE),
    ...overrides,
  };
}

describe("v4.1.2 Fix 1: Template Color Theme Overrides", () => {
  const multiPlanOptions = [
    {
      label: "Option A - i-Medi Evolusi",
      plan_name: "i-Great Evo (i-Medi Evolusi)",
      plan_theme: "evolusi" as const,
      sum_covered_myr: 100000,
      monthly_myr: 250,
      annual_myr: 3000,
      recommended: false,
    },
    {
      label: "Option B - i-Medi Signature",
      plan_name: "i-Great Evo (i-Medi Signature)",
      plan_theme: "signature" as const,
      sum_covered_myr: 150000,
      monthly_myr: 350,
      annual_myr: 4200,
      recommended: true,
    },
  ];

  it("defaults multi-plan quotes to 'multi' only when plan_theme is 'auto'", () => {
    const state = makeBaseState({
      plan_theme: "auto",
      options: multiPlanOptions,
      matrix_rows: [{ section: "Protection & Benefits", label: "Death / TPD", values: ["RM100,000", "RM150,000"] }],
    });
    expect(visiblePlan(state).plan_theme).toBe("multi");
    expect(resolvePlanTheme(state).id).toBe("multi");
  });

  it("respects an explicit single palette chosen on a multi-plan comparison", () => {
    const state = makeBaseState({
      plan_theme: "chinta",
      is_multi_plan: true,
      options: multiPlanOptions,
      matrix_rows: [{ section: "Protection & Benefits", label: "Death / TPD", values: ["RM100,000", "RM150,000"] }],
    });
    expect(visiblePlan(state).plan_theme).toBe("chinta");
    expect(resolvePlanTheme(state).id).toBe("chinta");
    const html = buildSummarySheetHtml(state);
    expect(html).toContain("theme-chinta");
    expect(html).toContain(PLAN_THEMES.chinta.bannerBg);
    expect(html).not.toContain(PLAN_THEMES.evolusi.bannerBg);
  });

  it("respects picking 'multi' on a single-plan quote without snapping back to 'auto'", () => {
    const state = makeBaseState({
      plan_theme: "multi",
      is_multi_plan: false,
    });
    expect(visiblePlan(state).plan_theme).toBe("multi");
    expect(resolvePlanTheme(state).id).toBe("multi");
    const html = buildSummarySheetHtml(state);
    expect(html).toContain("theme-multi");
  });
});

describe("v4.1.2 Fix 2: Child Medical Plan Coverage Term & Per-Rider Terms + Person Covered Priority", () => {
  it("recognizes merged 'Coverage Term' header and 3-line wrapped Death/TPD row for juvenile Age 25 term", () => {
    const items: PdfTextItem[] = [
      { text: "BENEFIT TABLE", x: 36, y: 500 },
      { text: "Basic Plan and Rider(s)", x: 36, y: 475 },
      { text: "Coverage Term", x: 145, y: 475 },
      { text: "Benefit Amount", x: 205, y: 475 },
      { text: "Annualised", x: 270, y: 475 },
      { text: "Monthly", x: 500, y: 475 },
      { text: "0123 - Basic Plan", x: 36, y: 450 },
      { text: "Death/TPD Benefit", x: 36, y: 436 },
      { text: "(Basic Sum", x: 36, y: 424 },
      { text: "Covered)", x: 36, y: 414 },
      { text: "19", x: 150, y: 414 },
      { text: "50,000", x: 220, y: 414 },
      { text: "1,200.00", x: 275, y: 414 },
      { text: "100.00", x: 505, y: 414 },
      { text: "Rider(s)", x: 36, y: 392 },
      { text: "T MEEV200", x: 36, y: 376 },
      { text: "19", x: 150, y: 376 },
      { text: "200", x: 220, y: 376 },
      { text: "960.00", x: 275, y: 376 },
      { text: "80.00", x: 505, y: 376 },
      { text: "Total (RM)", x: 36, y: 350 },
      { text: "2,160.00", x: 275, y: 350 },
      { text: "180.00", x: 505, y: 350 },
    ];

    const parsed = parseBenefitTable(items, {}, "i-Great Evo");
    expect(parsed.coverageTermYears).toBe(19);
    expect(parsed.basicSumCovered).toBe(50000);
    expect(parsed.riders.find((r) => r.name.includes("T MEEV200"))?.coverage_term_years).toBe(19);
  });

  it("notes medical rider maturity age in the matrix when shorter than Basic Plan term", () => {
    const rows = buildComparisonMatrix(
      [
        {
          label: "Option A",
          plan_name: "i-Great Evo (i-Medi Evolusi)",
          plan_theme: "evolusi",
          sum_covered_myr: 50000,
          monthly_myr: 180,
          annual_myr: 2160,
          coverage_term: "74 Years (Up to Age 80)",
          coverage_term_years: 74,
          medical_annual_limit: "RM2,000,000",
          medical_deductible: "RM500 / Certificate Year",
          recommended: true,
          riders: [
            {
              name: "T MEEV200 - i-Medi Evolusi",
              sum_covered_myr: 200,
              monthly_myr: 80,
              annual_myr: 960,
              coverage_term_years: 19,
            },
          ],
        },
      ],
      "takaful",
      "74 Years (Up to Age 80)",
      false,
    );
    const rbRow = rows.find((r) => r.label === "Room & Board");
    expect(rbRow?.values[0]).toContain("RM200 R&B/Day");
    expect(rbRow?.values[0]).toContain("Up to Age 25");
  });

  it("prioritizes Person Covered (Child) over Participant (Parent) in both left/right and top/bottom layouts", () => {
    const sideBySideItems: PdfTextItem[] = [
      { text: "Participant", x: 36, y: 740 },
      { text: "Person Covered", x: 310, y: 740 },
      { text: "Name", x: 36, y: 720 },
      { text: "Ahmad Parent", x: 120, y: 720 },
      { text: "Name", x: 310, y: 720 },
      { text: "Aiman Child", x: 400, y: 720 },
      { text: "Age Next Birthday", x: 36, y: 700 },
      { text: "38", x: 140, y: 700 },
      { text: "Age Next Birthday", x: 310, y: 700 },
      { text: "6", x: 420, y: 700 },
      { text: "Gender", x: 36, y: 680 },
      { text: "Male", x: 120, y: 680 },
      { text: "Gender", x: 310, y: 680 },
      { text: "Female", x: 400, y: 680 },
      { text: "Smoker", x: 36, y: 660 },
      { text: "Yes", x: 120, y: 660 },
      { text: "Smoker", x: 310, y: 660 },
      { text: "No", x: 400, y: 660 },
      { text: "BENEFIT TABLE", x: 36, y: 500 },
    ];
    const sideProfile = extractClientProfile(sideBySideItems);
    expect(sideProfile.clientName).toBe("Aiman Child");
    expect(sideProfile.ageNum).toBe(6);
    expect(sideProfile.gender).toBe("Female");
    expect(sideProfile.smoker).toBe("No");

    const stackedItems: PdfTextItem[] = [
      { text: "Participant", x: 36, y: 740 },
      { text: "Name", x: 36, y: 720 },
      { text: "Parent Name", x: 120, y: 720 },
      { text: "Age Next Birthday", x: 36, y: 700 },
      { text: "40", x: 140, y: 700 },
      { text: "Person Covered", x: 36, y: 650 },
      { text: "Name", x: 36, y: 630 },
      { text: "Child Name", x: 120, y: 630 },
      { text: "Age Next Birthday", x: 36, y: 610 },
      { text: "5", x: 140, y: 610 },
      { text: "Gender", x: 36, y: 590 },
      { text: "Male", x: 120, y: 590 },
      { text: "Smoker", x: 36, y: 570 },
      { text: "No", x: 120, y: 570 },
      { text: "BENEFIT TABLE", x: 36, y: 500 },
    ];
    const stackedProfile = extractClientProfile(stackedItems);
    expect(stackedProfile.clientName).toBe("Child Name");
    expect(stackedProfile.ageNum).toBe(5);
    expect(stackedProfile.gender).toBe("Male");
    expect(stackedProfile.smoker).toBe("No");
  });
});

describe("v4.1.2 Fix 3: Custom Cash Value Years, Validation Feedback & Cell Preservation", () => {
  it("deduplicates and sorts valid integer years 1-100 and validates missing/invalid input", () => {
    expect(parseYearList("20, 5, 10, 5, 101, 0, abc, 10")).toEqual([5, 10, 20]);

    const bad = validateCashValueYearsInput("abc, 0, 150", SAMPLE_STATE.options, "en");
    expect(bad.isError).toBe(true);
    expect(bad.validYears).toEqual([]);
    expect(bad.message).toMatch(/1 and 100/i);

    const missingEn = validateCashValueYearsInput("5, 12, 20", SAMPLE_STATE.options, "en");
    expect(missingEn.isError).toBe(false);
    expect(missingEn.missingYears).toEqual([12]);
    expect(missingEn.message).toContain("12");
    expect(missingEn.message).toContain("5, 10, 15, 20, 25, 30");

    const missingBm = validateCashValueYearsInput("12", SAMPLE_STATE.options, "bm");
    expect(missingBm.message).toContain("tiada dalam PDF");
  });

  it("keeps rows for missing requested years with '-', cleans old/BM/Majestik CV rows, and preserves manual edits", () => {
    const rows = buildCashValueRowsForYears(SAMPLE_STATE.options, [5, 12]);
    expect(rows.map((r) => r.label)).toEqual(["Year 5 Cash Value", "Year 12 Cash Value"]);
    expect(rows[1].values).toEqual(["-", "-", "-"]);

    const existing = [
      { section: "Protection & Benefits", label: "Death / TPD", values: ["RM250,000", "RM350,000", "RM500,000"] },
      { section: "Nilai Tunai Dijangka", label: "Tahun 10 Nilai Tunai", values: ["RM99,999", "RM33,333", "RM47,624"] },
      { section: "Projected Cash Value (Scenario Y) (Non-Guaranteed)", label: "Year 10 Surrender Value (PIA)", values: ["RM1,000", "-", "-"] },
      { section: "Projected Cash Value (Scenario Y) (Non-Guaranteed)", label: "Total Maturity Benefit (incl. Maturity Booster)", values: ["RM50,000", "-", "-"] },
    ];
    const updated = applyCashValueYearsToMatrix(existing, SAMPLE_STATE.options, [5, 10]);
    expect(updated.map((r) => r.label)).toEqual(["Death / TPD", "Year 5 Cash Value", "Year 10 Cash Value"]);
    expect(updated[2].values[0]).toBe("RM99,999");
  });
});

describe("v4.1.2 Fix 4: Advisor Name Next to Phone + Optional Prepared by Prefix", () => {
  it("formats advisor contact in EN, BM, without prefix, and with empty advisor name", async () => {
    const base = makeBaseState({ advisor_name: "Ali", agency_phone: "012-3456789", show_prepared_by: true });
    expect(formatAdvisorContact(base, "en")).toBe("Prepared by: Ali · 012-3456789");
    expect(formatAdvisorContact(base, "bm")).toBe("Disediakan oleh: Ali · 012-3456789");

    const htmlWithPrefix = buildSummarySheetHtml(base);
    expect(htmlWithPrefix).toContain("Prepared by: Ali · 012-3456789");

    const noPrefix = { ...base, show_prepared_by: false };
    expect(formatAdvisorContact(noPrefix, "en")).toBe("Ali · 012-3456789");
    expect(buildSummarySheetHtml(noPrefix)).toContain(">Ali · 012-3456789<");

    const noName = { ...base, advisor_name: "" };
    expect(formatAdvisorContact(noName, "en")).toBe("Tel: 012-3456789");
    expect(buildSummarySheetHtml(noName)).toContain("Tel: 012-3456789");

    const blob = await wordBlob(base);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const xml = strFromU8(files["word/document.xml"]);
    expect(xml).toContain("Prepared by: Ali · 012-3456789");
  });
});

describe("v4.1.2 Fix 5: Complete EN / BM Translation & Best Advice Switching", () => {
  it("translates matrix labels, header metadata, preset option labels, and custom note labels in BM", () => {
    expect(translateRowLabel("Plan Maturity Age", "bm")).toBe("Umur Matang Pelan");
    expect(translateRowLabel("Term of Contribution", "bm")).toBe("Tempoh Sumbangan");
    expect(translateRowLabel("Year 20 Cash Value", "bm")).toBe("Nilai Tunai Tahun 20");
    expect(translateRowLabel("Year 10 Surrender Value (PIA)", "bm")).toBe("Nilai Serahan Tahun 10 (PIA)");
    expect(translateRowLabel("Total Maturity Benefit", "bm")).toBe("Jumlah Manfaat Matang");

    expect(translateMetaValue("Female", "bm")).toBe("Perempuan");
    expect(translateMetaValue("Class 1", "bm")).toBe("Kelas 1");
    expect(translateMetaValue("Regular Monthly", "bm")).toBe("Bulanan Tetap");
    expect(translateMetaValue("19 Years (Up to Age 25)", "bm")).toBe("19 Tahun (Sehingga Umur 25)");

    expect(translateOptionLabel("Option A - Core", "bm")).toBe("Pilihan A - Teras");
    expect(translateOptionLabel("Option B - Balanced", "bm")).toBe("Pilihan B - Seimbang");
    expect(translateOptionLabel("Option C - Max Shield", "bm")).toBe("Pilihan C - Perlindungan Maksimum");
    expect(translateCustomLabel("Early CI Cap", "bm")).toBe("Had Penyakit Kritikal Awal");

    const bmHtml = buildSummarySheetHtml(makeBaseState({ doc_lang: "bm" }));
    expect(bmHtml).toContain("Perempuan");
    expect(bmHtml).toContain("Kelas 1");
    expect(bmHtml).toContain("Bulanan Tetap");
    expect(bmHtml).toContain("Pilihan A - Teras");
    expect(bmHtml).toContain("Tempoh / Matang Pelan");
    expect(bmHtml).toContain("Umur 80 (Lanjutan Auto 100)");
    expect(bmHtml).toContain("Nilai Tunai Tahun 10");
    expect(bmHtml).toContain("Had Penyakit Kritikal Awal");
    expect(bmHtml).not.toContain("\u2014");
  });

  it("switches concept frame advice between EN and BM and supports custom advisor_note_bm fallback", () => {
    const framed = makeBaseState({
      concept_frame_key: "med_protect",
      advisor_note: CONCEPT_FRAMES.med_protect.en,
    });
    expect(resolveAdvisorNote(framed, "en")).toBe(CONCEPT_FRAMES.med_protect.en);
    expect(resolveAdvisorNote(framed, "bm")).toBe(CONCEPT_FRAMES.med_protect.bm);
    expect(buildSummarySheetHtml({ ...framed, doc_lang: "bm" })).toContain("Perlindungan Perubatan:");

    const customBm = makeBaseState({
      concept_frame_key: "",
      advisor_note: "Custom EN advice",
      advisor_note_bm: "Nasihat BM khas",
    });
    expect(resolveAdvisorNote(customBm, "bm")).toBe("Nasihat BM khas");

    const fallbackBm = makeBaseState({
      concept_frame_key: "",
      advisor_note: "Custom EN advice",
      advisor_note_bm: "",
    });
    expect(resolveAdvisorNote(fallbackBm, "bm")).toBe("Custom EN advice");

    const validated = parse(proposalSchema, {
      ...customBm,
      show_prepared_by: false,
      doc_lang: "bm",
    });
    expect(validated.show_prepared_by).toBe(false);
    expect(validated.advisor_note_bm).toBe("Nasihat BM khas");
  });
});

describe("v4.1.3 Regressions: Word Export, CI Note BM Translation & Changelog", () => {
  it("gives .feat-col explicit light text color and uses table layout for header, client bar, banner, and pillars in Word export", async () => {
    const state = makeBaseState({ plan_theme: "shield", orientation: "portrait" });
    const theme = resolvePlanTheme(state);
    const css = buildDocxStylesheet(state);
    const html = buildDocxHtml(state);

    expect(css).toContain(`.feat-col {text-align:left;font-weight:bold;background-color:${theme.featBg};color:${theme.featText}}`);
    expect(css).toContain(`.sheet-plan-banner {background-color:${theme.bannerBg};color:${theme.bannerText}`);
    expect(html).toContain('<table class="docx-brand-table">');
    expect(html).toContain('<table class="docx-client-table">');
    expect(html).toContain('<table class="docx-banner-table">');
    expect(html).toContain('<table class="docx-pillars-table">');

    const blob = await wordBlob(state);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const xml = strFromU8(files["word/document.xml"]);
    expect(xml).toContain("Wealth Distribution Hibah");
    expect(xml).toContain("Child Education");
    expect(xml).not.toContain("\u2014");
  });

  it("translates Early CI Cap and Accelerated CI Notice labels and standard values cleanly in BM", () => {
    expect(translateCustomLabel("Early CI Cap", "bm")).toBe("Had Penyakit Kritikal Awal");
    expect(
      translateCustomValue("Severity 25% up to RM50,000 | Severity 50% up to RM100,000", "bm"),
    ).toBe("Tahap 25% sehingga RM50,000 | Tahap 50% sehingga RM100,000");

    expect(translateCustomLabel("Accelerated CI Notice", "bm")).toBe("Nota Penyakit Kritikal Dipercepat");
    expect(
      translateCustomValue("Claims under an accelerating CI rider reduce the Basic Death/TPD Sum Covered.", "bm"),
    ).toBe("Tuntutan di bawah rider CI dipercepat akan mengurangkan Jumlah Perlindungan Asas Kematian/HUPK.");

    const bmHtml = buildSummarySheetHtml(
      makeBaseState({
        doc_lang: "bm",
        custom_fields: [
          {
            label: "Early CI Cap",
            value: "Severity 25% up to RM50,000 | Severity 50% up to RM100,000",
          },
          {
            label: "Accelerated CI Notice",
            value: "Claims under an accelerating CI rider reduce the Basic Death/TPD Sum Covered.",
          },
        ],
      }),
    );
    expect(bmHtml).toContain("Had Penyakit Kritikal Awal");
    expect(bmHtml).toContain("Tahap 25% sehingga RM50,000 | Tahap 50% sehingga RM100,000");
    expect(bmHtml).toContain("Nota Penyakit Kritikal Dipercepat");
    expect(bmHtml).toContain(
      "Tuntutan di bawah rider CI dipercepat akan mengurangkan Jumlah Perlindungan Asas Kematian/HUPK.",
    );
    expect(bmHtml).not.toContain("\u2014");
  });

  it("includes v4.1.3 and full historical patch notes in CHANGELOG.md with zero em dashes", () => {
    const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf-8");
    expect(changelog).toContain("v4.1.5");
    expect(changelog).toContain("v4.1.4");
    expect(changelog).toContain("v4.1.3");
    expect(changelog).toContain("v4.1.2");
    expect(changelog).toContain("v4.1.1");
    expect(changelog).toContain("v4.1.0");
    expect(changelog).toContain("v4.0.0");
    expect(changelog).toContain("v1.0.0");
    expect(changelog).not.toContain("\u2014");
  });
});

describe("v4.1.4 Regressions: DOCX Fixed Grid, Draft Recovery, Nano Banana & 5 WhatsApp Templates", () => {
  const originalLocalStorage = globalThis.localStorage;
  let lsData: Map<string, string>;

  beforeEach(() => {
    idbStore.clear();
    idbMocks.failSet = false;
    lsData = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => lsData.get(k) ?? null,
        setItem: (k: string, v: string) => lsData.set(k, v),
        removeItem: (k: string) => lsData.delete(k),
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: originalLocalStorage,
    });
  });

  it("writes fixed tblLayout, tblGrid, and >= 1200 dxa gridCol widths for 1, 3, and 5 options in portrait and landscape", async () => {
    for (const optionCount of [1, 3, 5] as const) {
      const options = Array.from({ length: optionCount }, (_, i) => ({
        label: `Option ${String.fromCharCode(65 + i)}`,
        plan_name: "i-Great Evo",
        plan_theme: "shield" as const,
        sum_covered_myr: 100000 + i * 50000,
        monthly_myr: 200 + i * 60,
        annual_myr: (200 + i * 60) * 12,
        recommended: i === Math.min(1, optionCount - 1),
      }));
      const matrix_rows = [
        {
          section: "Protection & Benefits",
          label: "Death / TPD",
          values: options.map((o) => `RM${Number(o.sum_covered_myr).toLocaleString("en-MY")}`),
        },
        {
          section: "Medical & Hospitalization",
          label: "Annual Limit",
          values: options.map(() => "RM2,000,000"),
        },
      ];
      for (const orientation of ["portrait", "landscape"] as const) {
        const state = makeBaseState({ orientation, options, matrix_rows });
        const blob = await wordBlob(state);
        const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
        const xml = strFromU8(files["word/document.xml"]);

        expect(xml).toMatch(/<w:tblLayout[^>]*w:type="fixed"/);
        expect(xml).toContain("<w:tblGrid>");
        const widths = Array.from(xml.matchAll(/<w:gridCol[^>]*w:w="(\d+)"/g), (m) => Number(m[1]));
        expect(widths.length).toBeGreaterThanOrEqual(optionCount + 1);
        for (const w of widths) {
          expect(w).toBeGreaterThanOrEqual(1200);
        }
        expect(xml).not.toContain("\u2014");
      }
    }
  });

  it("saves, loads, and dismisses autosave drafts under draft:<profileId> without overwriting active state", async () => {
    const { saveDraft, loadDraft, clearDraft, loadActiveState } = await import("../src/storage");
    const draftState = makeBaseState({ client_name: "Farah", plan_name: "i-Great Evo" });

    expect(await saveDraft(draftState, "prof_a")).toBe(true);
    expect(idbStore.has("draft:prof_a")).toBe(true);
    // Clean boot does not rely on active state auto-hydration
    expect(await loadActiveState("prof_a")).toBeNull();

    const loaded = await loadDraft("prof_a");
    expect(loaded).not.toBeNull();
    expect(loaded?.clientLabel).toBe("Farah");
    expect(loaded?.planLabel).toBe("i-Great Evo");
    expect(loaded?.state.client_name).toBe("Farah");

    await clearDraft("prof_a");
    expect(await loadDraft("prof_a")).toBeNull();
  });

  it("detects plan archetypes and promo keywords in Nano Banana editorial brief without table duplication", () => {
    const medState = makeBaseState({
      plan_name: "i-Great Evo (i-Medi Signature)",
      plan_theme: "signature",
      campaign_banner: "Free 1 Month Cashback Promo",
    });
    expect(detectPlanArchetype(medState)).toBe("medical_shield");
    expect(detectPromotion(medState)).toContain("Free 1 Month Cashback Promo");

    const prompt = buildNanoBananaPrompt(medState);
    expect(prompt).toContain("Plan Archetype: Medical Shield");
    expect(prompt).toContain("Promotional Badge Callout");
    expect(prompt).toContain("3 Benefit-in-Action Callouts");
    expect(prompt).not.toMatch(/Side-by-Side Comparison Columns/i);
    expect(prompt).not.toContain("\u2014");

    const wealthState = makeBaseState({
      plan_name: "i-Great Majestik",
      plan_theme: "majestik",
      age: 35,
      matrix_rows: [{ section: "Plan Overview", label: "Total Maturity Benefit", values: ["RM91,000"] }],
    });
    expect(detectPlanArchetype(wealthState)).toBe("wealth_legacy");

    const childState = makeBaseState({
      plan_name: "i-Great Evo Junior",
      age: 6,
      matrix_rows: [{ section: "Medical & Hospitalization", label: "Room & Board", values: ["RM200 (Up to Age 25)"] }],
    });
    expect(detectPlanArchetype(childState)).toBe("child_milestone");

    const promoFromCustomField = makeBaseState({
      campaign_banner: "",
      campaign_banner_bm: "",
      custom_fields: [{ label: "Special Offer", value: "Percuma 2 bulan sumbangan" }],
    });
    expect(detectPromotion(promoFromCustomField)).toContain("Percuma 2 bulan");
  });

  it("generates all 5 WhatsApp pitch templates in EN and BM with non-empty copy and zero em dashes", () => {
    const state = makeBaseState({
      campaign_banner: "Cashback Promo ends this month",
      advisor_name: "Ali",
      agency_phone: "012-3456789",
    });
    expect(WHATSAPP_PITCH_TEMPLATES).toHaveLength(5);
    for (const tpl of WHATSAPP_PITCH_TEMPLATES) {
      const res = buildWhatsAppPitches(state, tpl.id);
      expect(res.en.trim().length).toBeGreaterThan(40);
      expect(res.bm.trim().length).toBeGreaterThan(40);
      expect(res.en).not.toContain("\u2014");
      expect(res.bm).not.toContain("\u2014");
    }

    // Cold blast works cleanly even without a client name
    const nameless = buildWhatsAppPitches(makeBaseState({ client_name: "" }), "cold_blast");
    expect(nameless.en).toContain("Hi there,");
    expect(nameless.bm).toContain("Salam sejahtera,");
    expect(nameless.en).not.toContain("\u2014");
    expect(nameless.bm).not.toContain("\u2014");
  });
});

describe("v4.1.5 Regressions: DOCX Polish, 2-Date Appointment Close & Full BM Sync", () => {
  it("keeps fixed tblLayout, >=1200 gridCol widths, clean /mo and /bln price runs, and clean Included cell shading in DOCX", async () => {
    for (const doc_lang of ["en", "bm"] as const) {
      const state = makeBaseState({ doc_lang });
      const blob = await wordBlob(state);
      const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
      const xml = strFromU8(files["word/document.xml"]);

      expect(xml).toMatch(/<w:tblLayout[^>]*w:type="fixed"/);
      const widths = Array.from(xml.matchAll(/<w:gridCol[^>]*w:w="(\d+)"/g), (m) => Number(m[1]));
      expect(widths.length).toBeGreaterThan(0);
      for (const w of widths) expect(w).toBeGreaterThanOrEqual(1200);

      // No duplicate/malformed /mo or /bln runs
      expect(xml).not.toMatch(/\/mo\s*\/mo|\/bln\s*\/bln/i);
      expect(xml).toContain(doc_lang === "bm" ? "/bln" : "/mo");
      expect(xml).toContain(doc_lang === "bm" ? "✓ Termasuk" : "✓ Included");
      expect(xml).not.toContain("\u2014");
    }
  });

  it("generates accurate EN & BM appointment closes for 2 dates + location, 1 date only, and 0 dates fallback", () => {
    const twoDates = {
      date1: "2026-12-28",
      time1: "15:00",
      date2: "2026-12-29",
      time2: "10:30",
      location: "Starbucks Wangsa Walk",
      closingStyle: "direct" as const,
    };
    const en2 = buildAppointmentClose(twoDates, "en");
    const bm2 = buildAppointmentClose(twoDates, "bm");
    expect(en2).toContain("28/12/2026 at 3:00 PM");
    expect(en2).toContain("29/12/2026 at 10:30 AM");
    expect(en2).toContain("at Starbucks Wangsa Walk");
    expect(bm2).toContain("28/12/2026 jam 3:00 PTG");
    expect(bm2).toContain("29/12/2026 jam 10:30 PG");
    expect(bm2).toContain("di Starbucks Wangsa Walk");
    expect(en2).not.toContain("\u2014");
    expect(bm2).not.toContain("\u2014");

    const oneDateNoLoc = { date1: "2026-12-28", time1: "15:00", closingStyle: "walkthrough" as const };
    const en1 = buildAppointmentClose(oneDateNoLoc, "en");
    const bm1 = buildAppointmentClose(oneDateNoLoc, "bm");
    expect(en1).toContain("28/12/2026 at 3:00 PM");
    expect(en1).not.toContain("()");
    expect(en1).not.toContain(", at ");
    expect(bm1).toContain("28/12/2026 jam 3:00 PTG");
    expect(bm1).not.toContain("()");
    expect(en1).not.toContain("\u2014");
    expect(bm1).not.toContain("\u2014");

    const zeroDates = { closingStyle: "catchup" as const };
    const en0 = buildAppointmentClose(zeroDates, "en");
    const bm0 = buildAppointmentClose(zeroDates, "bm");
    expect(en0.length).toBeGreaterThan(20);
    expect(bm0.length).toBeGreaterThan(20);
    expect(en0).not.toContain("\u2014");
    expect(bm0).not.toContain("\u2014");
  });

  it("translates /mo, /yr, Included, Years, Step 4 section/row labels, and BM WhatsApp option tiers", () => {
    expect(translateCommonPhrase("RM265.05/mo", "bm")).toBe("RM265.05/bln");
    expect(translateCommonPhrase("RM3,000/yr", "bm")).toBe("RM3,000/thn");
    expect(translateCommonPhrase("Included", "bm")).toBe("Termasuk");
    expect(translateCommonPhrase("20 Years (Up to Age 25)", "bm")).toBe("20 Tahun (Sehingga Umur 25)");
    expect(translateMatrixValue("RM265.05/mo\nIncluded", "bm")).toBe("RM265.05/bln\nTermasuk");
    expect(translateSectionLabel("Protection & Benefits", "bm")).toBe("PERLINDUNGAN & MANFAAT");
    expect(translateRowLabel("Accidental Death - Malaysia", "bm")).toBe("Kematian Akibat Kemalangan - Malaysia");

    const bmPitch = buildWhatsAppPitches(makeBaseState(), "followup").bm;
    expect(bmPitch).toContain("Pilihan A - Teras");
    expect(bmPitch).toContain("Pilihan B - Seimbang");
    expect(bmPitch).toContain("Pilihan C - Perlindungan Maksimum");
    expect(bmPitch).not.toContain("\u2014");
  });
});

describe("v4.2.1 Hotfix: iPad PWA Network-First HTML, CSS Self-Heal & Safe-Area", () => {
  it("uses Network-First with cache: no-cache for navigation requests and retains offline index.html fallback in src/sw.ts", () => {
    const swSrc = readFileSync(resolve(process.cwd(), "src/sw.ts"), "utf-8");
    expect(swSrc).toContain('request.mode === "navigate"');
    expect(swSrc).toContain('cache: "no-cache"');
    expect(swSrc).toContain("cache.match(indexHref)");
    expect(swSrc).toContain("worker.clients.claim()");
  });

  it("registers ./sw.js with updateViaCache: none and loop-guarded reload handler in src/main.ts", () => {
    const mainSrc = readFileSync(resolve(process.cwd(), "src/main.ts"), "utf-8");
    expect(mainSrc).toContain('register("./sw.js", { updateViaCache: "none" })');
    expect(mainSrc).toContain("jpos_sw_reloaded");
    expect(mainSrc).toContain("visibilitychange");
    expect(mainSrc).toContain("btn-force-refresh");
  });

  it("includes loop-guarded stylesheet recovery script in index.html and safe-area-inset-top in src/styles.css", () => {
    const indexSrc = readFileSync(resolve(process.cwd(), "index.html"), "utf-8");
    const cssSrc = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf-8");
    const changelog = readFileSync(resolve(process.cwd(), "CHANGELOG.md"), "utf-8");
    expect(indexSrc).toContain("jpos_css_healed");
    expect(indexSrc).toContain("healStaleStylesheet");
    expect(cssSrc).toContain("env(safe-area-inset-top)");
    expect(changelog).toContain("v4.2.1");
    expect(changelog).not.toContain("\u2014");
  });
});
