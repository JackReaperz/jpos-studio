import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_STATE } from "../src/sample";
import type { ParsedQuotation } from "../src/types";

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

vi.mock("../src/mpos-parser", () => ({
  parsePdfArrayBuffer: idbMocks.parseImpl,
}));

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
