export type ErrorCategory = "pdf" | "parse" | "export";

export type ErrorCode =
  | "JPOS-PDF-001"
  | "JPOS-PDF-002"
  | "JPOS-PDF-003"
  | "JPOS-PARSE-001"
  | "JPOS-PARSE-002"
  | "JPOS-PARSE-003"
  | "JPOS-PARSE-004"
  | "JPOS-EXP-001";

export interface CatalogErrorEntry {
  code: ErrorCode;
  category: ErrorCategory;
  title: string;
  userMessage: string;
  nextStep: string;
}

export const ERROR_CATALOG: Record<ErrorCode, CatalogErrorEntry> = {
  "JPOS-PDF-001": {
    code: "JPOS-PDF-001",
    category: "pdf",
    title: "Password-Protected PDF",
    userMessage: "This PDF is encrypted and requires a password to unlock.",
    nextStep: "Enter the client's NRIC or DOB password (e.g. DDMMYYYY) and try again.",
  },
  "JPOS-PDF-002": {
    code: "JPOS-PDF-002",
    category: "pdf",
    title: "Scanned or Image-Only PDF",
    userMessage: "No selectable text layer was found in this PDF.",
    nextStep: "Re-export the quotation directly from MPOS instead of scanning or screenshotting it.",
  },
  "JPOS-PDF-003": {
    code: "JPOS-PDF-003",
    category: "pdf",
    title: "Empty or Corrupted PDF",
    userMessage: "This PDF file has 0 pages or could not be read.",
    nextStep: "Re-download the quotation PDF from MPOS and verify it opens in a PDF viewer.",
  },
  "JPOS-PARSE-001": {
    code: "JPOS-PARSE-001",
    category: "parse",
    title: "Unrecognized Base Plan",
    userMessage: "The base plan code or name was not matched in the product catalog.",
    nextStep: "Check src/data/product-catalog.json or open with ?debug=1 to inspect the raw plan header.",
  },
  "JPOS-PARSE-002": {
    code: "JPOS-PARSE-002",
    category: "parse",
    title: "Medical Deductible Not Found",
    userMessage: "Medical deductible wording could not be extracted from the PDS pages.",
    nextStep: "Review and enter the deductible manually in Quick Edit, or inspect the PDS wording via ?debug=1.",
  },
  "JPOS-PARSE-003": {
    code: "JPOS-PARSE-003",
    category: "parse",
    title: "Cash Value Headers Not Recognized",
    userMessage: "Projected cash value table columns were not recognized for this layout.",
    nextStep: "Verify cash value figures against the PDS or test with a dummy quote on ?debug=1.",
  },
  "JPOS-PARSE-004": {
    code: "JPOS-PARSE-004",
    category: "parse",
    title: "Unmapped Rider Detected",
    userMessage: "An unrecognized rider was kept via zero-drop pass-through.",
    nextStep: "Add the rider's J/A code and aliases to src/data/product-catalog.json.",
  },
  "JPOS-EXP-001": {
    code: "JPOS-EXP-001",
    category: "export",
    title: "Export Generation Failed",
    userMessage: "Could not finish generating the PDF, PNG, or Word export.",
    nextStep: "Retry the export, or use Print to PDF (Ctrl+P / Cmd+P) as a reliable fallback.",
  },
};

export function getCatalogError(code: ErrorCode): CatalogErrorEntry {
  return ERROR_CATALOG[code];
}

export function formatCatalogError(code: ErrorCode, detail?: string): string {
  const entry = ERROR_CATALOG[code];
  const extra = detail && detail.trim() ? ` (${detail.trim()})` : "";
  return `[${entry.code}] ${entry.userMessage}${extra} - ${entry.nextStep}`;
}
