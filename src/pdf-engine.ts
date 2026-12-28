import { formatCatalogError } from "./error-catalog";

export interface PdfTextItem {
  x: number;
  y: number;
  width?: number;
  height?: number;
  text: string;
}

export interface PdfDocumentReader {
  pageCount: number;
  readPageItems(pageIdx: number): PdfTextItem[];
  close(): void;
}

interface OxideSpan {
  text?: string;
  bbox?: { x: number; y: number; width: number; height: number };
}

interface OxideDocInstance {
  authenticate(password: string): boolean;
  pageCount(): number;
  extractSpans(pageIdx: number): OxideSpan[];
  free(): void;
}

interface OxideModule {
  default?: (input?: unknown) => Promise<unknown>;
  WasmPdfDocument: new (bytes: Uint8Array, password?: string | null) => OxideDocInstance;
}

let oxideModulePromise: Promise<OxideModule> | null = null;

export function redactNric(text: string): string {
  return String(text || "").replace(/(?<!\d)\d{6}[\s\u00A0/-]{0,2}\d{2}[\s\u00A0/-]{0,2}\d{4}(?!\d)/g, "[NRIC-REDACTED-PDPA]");
}

function normalizeSpanText(raw: string): string {
  return redactNric(
    String(raw || "")
      .replace(/\u00a0/g, " ")
      .replace(/\u00ad/g, "-")
      .replace(/\s+/g, " ")
      .trim()
  );
}

async function getOxideModule(): Promise<OxideModule> {
  if (!oxideModulePromise) {
    oxideModulePromise = (async () => {
      const mod = (await import("pdf-oxide-wasm")) as unknown as OxideModule;
      if (typeof mod.default === "function") {
        await mod.default();
      }
      return mod;
    })().catch((err) => {
      oxideModulePromise = null;
      throw err;
    });
  }
  return oxideModulePromise;
}

/** Thrown when a PDF needs an open password that was missing or wrong. */
export class PdfPasswordError extends Error {
  constructor(public readonly wrongPassword: boolean) {
    super(
      formatCatalogError(
        "JPOS-PDF-001",
        wrongPassword ? "Wrong PDF password" : "Password required",
      ),
    );
    this.name = "PdfPasswordError";
  }
}

export async function openPdfWithOxide(
  arrayBuffer: ArrayBuffer,
  password: string | null = null,
): Promise<PdfDocumentReader> {
  const { WasmPdfDocument } = await getOxideModule();
  const pdfBytes = new Uint8Array(arrayBuffer);
  const doc = new WasmPdfDocument(pdfBytes, password);
  if (!doc.authenticate(password ?? "")) {
    try {
      doc.free();
    } catch {
      // Ignore double-free
    }
    throw new PdfPasswordError(password !== null && password !== "");
  }
  const pageCount = doc.pageCount();
  const pageCache = new Map<number, PdfTextItem[]>();

  return {
    pageCount,
    readPageItems(pageIdx: number): PdfTextItem[] {
      if (pageIdx < 0 || pageIdx >= pageCount) return [];
      const cached = pageCache.get(pageIdx);
      if (cached) return cached;

      const spans = doc.extractSpans(pageIdx) || [];
      const items: PdfTextItem[] = [];
      for (const sp of spans) {
        const text = normalizeSpanText(sp.text || "");
        if (!text || !sp.bbox) continue;
        items.push({
          x: Math.round(sp.bbox.x * 10) / 10,
          y: Math.round(sp.bbox.y * 10) / 10,
          width: sp.bbox.width,
          height: sp.bbox.height,
          text,
        });
      }
      items.sort((a, b) => (b.y !== a.y ? b.y - a.y : a.x - b.x));
      pageCache.set(pageIdx, items);
      return items;
    },
    close(): void {
      try {
        doc.free();
      } catch {
        // Ignore double-free
      }
    },
  };
}
