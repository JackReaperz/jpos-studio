# JPOS Studio - Patch Notes

## Patch v4.1.2 (2026-12-24) - "Themes, Kids & Full BM"

### New & Improved
- **Advisor Name on Exports**: Your name now shows up right next to your phone number on the A4 PDF, PNG Poster, and Word (.docx) sheet.
- **Optional "Prepared by:" Toggle**: Prefer just `Jayhan Aidi · 011-16941993` instead of `Prepared by: Jayhan Aidi · 011-16941993`? Toggle it on or off in Step 2 (switches to `Disediakan oleh:` in BM).
- **Full Bahasa Malaysia (BM) Translation**: Flipping to BM now translates benefit row labels, gender, occupation class, payment mode, option headers, cash value rows, standard note labels, and active Concept Frame advice (with optional custom BM advice).
- **Smart Cash Value Year Feedback**: Typing custom years now tells you right away if a year is invalid or does not exist in the uploaded PDF (and shows which years are available).

### Bug Fixes
- **Fixed Template Color Themes snapping back**: You can now freely switch color palettes on both single-plan and multi-plan comparisons without the app overriding your choice (including on iPadOS/Safari and the WhatsApp PNG poster).
  - *Dev Note*: `visiblePlan()` was hardcoding the theme back to `"multi"` on every redraw and `<select>` bindings only listened to `"input"` instead of `"change"`.
- **Fixed Child Medical Plans assuming Age 80 instead of Age 25**: Juvenile MPOS PDFs (like 19-year child plans) now read the child's actual coverage term, store per-rider terms, and note shorter medical rider maturity ages in the matrix.
  - *Dev Note*: Multi-line Basic Plan labels and merged `"Coverage Term"` headers caused `parseBenefitTable()` to miss `19` and fall back to the full certificate term, and Page 2 could grab the parent's details instead of the Person Covered block.
- **Fixed Cash Value Year Presets wiping edits or dropping rows**: Applying custom years now keeps your manual edits, deduplicates and sorts numbers, replaces old/BM/Majestik cash value rows cleanly, and keeps missing year rows visible as `"-"`.

### Known Issues / Coming Next
- **i-Great Majestik Layout**: Still uses the standard comparison table; a dedicated Wealth & Cashflow Storyboard is planned for `v4.2+`.
- **New / Unlisted Plans**: Universal parser + `product-catalog.json` (with automatic warning strips like Accelerated CI and Juvenile Lien) is queued for `v4.2`.

## Patch v4.1.1 (2026-12-23) - "Stability & Offline Polish"

### New & Improved
- **Safer Quote Saving**: Saving a quote with an existing title now auto-names it `(2)` instead of silently overwriting your older client quote.
- **Storage & Guest Mode Notices**: Added clear inline warnings if browser storage is full or if you try to save while in Guest Mode.
- **Bilingual A4 Overflow Dialog**: Replaced the harsh browser popup with a clean in-app EN/BM modal when a table is too tall for one A4 page.
- **Faster Offline Updates**: New app updates now activate cleanly in the background and show a reload notice.

### Bug Fixes
- **Fixed Locked PDF Batch Skip**: Clicking **Skip** on a locked PDF no longer traps you when unlocked PDFs were uploaded in the same batch. Non-password file errors now show a proper `"Failed to open"` badge instead of `"Wrong password"`.
- **Fixed Stuck PDF Engine After Offline Hiccup**: If the PDF engine fails to load once, retrying now works without refreshing the whole tab.
  - *Dev Note*: The failed WASM loader was being cached in memory, and passwords were stored in a shared variable instead of passed per file.
- **Lighter App Download**: Removed ~168 KB of unused duplicate logo files and locked all 12 package versions so future builds stay predictable.
