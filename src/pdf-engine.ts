export interface PdfTextItem {
  x: number;
  y: number;
  text: string;
}

export interface PdfDocumentReader {
  pageCount: number;
  readPageItems(pageIdx: number): PdfTextItem[];
  close(): void;
}

interface OxideSpan {
  text?: string;
  bbox?: { x: number; y: number };
}

interface OxideDocInstance {
  pageCount(): number;
  extractSpans(pageIdx: number): OxideSpan[];
  free(): void;
}

interface OxideModule {
  default?: (input?: unknown) => Promise<unknown>;
  WasmPdfDocument: new (bytes: Uint8Array) => OxideDocInstance;
}

let oxideModulePromise: Promise<OxideModule> | null = null;

export function redactNric(text: string): string {
  return String(text || "").replace(/\b\d{6}-?\d{2}-?\d{4}\b/g, "[NRIC-REDACTED-PDPA]");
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
    })();
  }
  return oxideModulePromise;
}

export async function openPdfWithOxide(arrayBuffer: ArrayBuffer): Promise<PdfDocumentReader> {
  const { WasmPdfDocument } = await getOxideModule();
  const pdfBytes = new Uint8Array(arrayBuffer);
  const doc = new WasmPdfDocument(pdfBytes);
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
