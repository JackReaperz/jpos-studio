# JPOS Studio Error Catalogue

Quick-reference guide for structured error codes defined in `src/error-catalog.ts`. Use `formatCatalogError(code, detail?)` for consistent `[CODE] Clear message - What to do` UI messages.

| Code | Trigger | User Message | Developer Fix Checklist |
| :--- | :--- | :--- | :--- |
| `JPOS-PDF-001` | PDF is password-protected or encrypted (`openPdfWithOxide` rejects without password) | This PDF is encrypted and requires a password to unlock. | Verify unlock modal prompts for NRIC/DOB password and retries `parseFilesWithUnlock()`. |
| `JPOS-PDF-002` | Scanned image PDF or flattened print with empty text layer | No selectable text layer was found in this PDF. | Confirm `readPageItems()` returned 0 text items; advise re-export directly from MPOS. |
| `JPOS-PDF-003` | 0-page PDF, truncated download, or invalid PDF header buffer | This PDF file has 0 pages or could not be read. | Check `reader.pageCount === 0` and buffer integrity in `src/pdf-engine.ts`. |
| `JPOS-PARSE-001` | Base plan code/name not found by `matchPlanFromCatalog()` | The base plan code or name was not matched in the product catalog. | Open with `?debug=1`, capture redacted plan header, and add code/aliases to `src/data/product-catalog.json`. |
| `JPOS-PARSE-002` | Medical rider detected, but deductible wording not found on PDS pages 4..end | Medical deductible wording could not be extracted from the PDS pages. | Inspect PDS column layout via `?debug=1` and update `formatDeductibleClean()` or `normalizeSignatureDeductible()` in `src/mpos-parser.ts`. |
| `JPOS-PARSE-003` | Cash value projection headers not matched (e.g. new traditional layout like Inspirasi/Yaqeen) | Projected cash value table columns were not recognized for this layout. | Inspect `cashValueHeaders` in `?debug=1` JSON and add header mapping in `src/mpos-parser.ts`. |
| `JPOS-PARSE-004` | Rider row not matched by `matchRiderFromCatalog()` (preserved via zero-drop pass-through) | An unrecognized rider was kept via zero-drop pass-through. | Add the rider's internal `J`/`A` code, aliases, bucket, and EN/BM labels to `src/data/product-catalog.json`. |
| `JPOS-EXP-001` | Snapshot/DOCX/PDF export throws or returns an empty blob | Could not finish generating the PDF, PNG, or Word export. | Check console for SnapDOM/DOCX error, verify offline SVG/font assets, and test browser Print to PDF fallback. |
