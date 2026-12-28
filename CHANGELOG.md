# JPOS Studio - Patch Notes

## Patch v4.3.1 (2026-12-29) - "PDPA Lockdown Hotfix"

### Fixed
- **Tighter NRIC Masking Everywhere:** Upgraded local IC scrubbing to catch jammed prefixes (like `NRIC000000000000`), slash separators (`000000/00/0000`), and non-breaking spaces that PDFs sometimes tuck between digits.
- **Partial Client Names Masked in Debug Reports:** Exporting a redacted layout report now masks individual name words (like a surname appearing alone in a PDF header) without touching normal Takaful terms like `Basic`, `Plan`, or `Rider`.

### Quality of Life
- **Scrubbed Realistic Examples from Patch Notes:** Replaced realistic-looking IC and phone examples in older patch notes with clearly fake placeholders (`YYMMDD XX XXXX` and `Alex Tan · 012-000 0000`) and softened old technical notes into plain English.

*Under the Hood:* Added an automated PDPA guard to our pre-release hygiene check that refuses to pass if a valid-date Malaysian NRIC, personal mobile number, or real email address ever sneaks into code or documentation.

---

## Patch v4.3.0 (2026-12-29) - "Smarter Great Eastern Decoding & Complete Medical Tables"

### New & Improved
- **All 7 Great Eastern Takaful Plans & Rider Codes Recognized:** Now automatically identifies i-Great Evo, i-Great Inspirasi, i-Great Nova, i-Great Mega Plus, i-Great Yaqeen, i-Great Majestik, and i-Great Chinta - along with 25+ internal Great Eastern rider codes. Shorthand codes like `0754` or `4001` resolve cleanly to full official plan names, and multi-word rider codes match accurately so medical or early-stage CI riders never get mixed up with basic cover.
- **Complete Evo Signature & Evolusi Medical Details:** Comparison tables now display everything clients ask for out of the box - both `RM500 @ TGJ Hospital` and `RM1,000 @ Non-TGJ Hospital` deductibles (while keeping `Zero Deductible` intact), the 20% every-5-years Room & Board escalator with 2x `Max R&B` cap, `No Lifetime Limit` under `Annual Limit`, a dedicated `Outpatient Benefits` row (`5% co-takaful up to RM500/cert yr @ GE Panel Clinics for 12 Specified Illnesses`), and `(Auto Extension Until Age 100)` when coverage matures at Age 80.
- **Instant Product-Name Column Headers:** Replaced generic `Option A / B / C` auto-labels with crisp product names (`Evo 1`, `Evo 2`, `Chinta`, `Majestik`) so you and your client can tell plans apart at a glance.
- **Polite Client Names & Honorific-Safe Batch Imports:** Extracted PDF names now auto-capitalize cleanly (`AHMAD BIN RAZAK` -> `Ahmad bin Razak`), honorifics like `MR`, `PUAN`, or `DR` no longer break multi-PDF name matching, and comparing a Takaful quote against a Conventional quote shows a gentle warning instead of blocking your import.
- **Stronger NRIC Privacy Scrubbing & Clearer PDF Errors:** Expanded local NRIC masking to catch space-separated ICs (`YYMMDD XX XXXX`) alongside hyphenated and compact formats, and added clear, actionable error messages when a PDF is password-locked, scanned as an image with no selectable text, or unreadable.

### Fixed
- **0-Rider Traditional Plans (`i-Great Inspirasi` & `i-Great Yaqeen`):** Fixed a parsing gap so standalone 0-rider illustrations reliably capture their basic sum covered instead of coming up blank.
- **Present Mode Daily Cost Popup:** Tapping any plan column in Present Mode once again floats the daily cost estimate cleanly above the bottom toolbar instead of getting clipped inside the scroll bar.

*Under the Hood:* Added a centralized catalogue of searchable error codes and a sub-second local code-health guard that catches duplicate helpers and formatting slips before every release.

---

## Patch v4.2.1 (2026-12-24) - "iPad Home Screen PWA Hotfix"

### New & Improved
- **1-Tap "Force Refresh / Check Update"**: Added a dedicated refresh option inside the `...` menu so iPad Home Screen PWA users (without a browser refresh bar) can check for updates anytime while preserving their autosaved draft.
- **Auto-Update on iPad Resume**: Waking the Home Screen app from the background now quietly checks for new releases and reloads cleanly when idle (or shows a `Tap to Update` banner if you have active edits).

### Bug Fixes
- **Fixed Unstyled HTML / Broken CSS on iPad Home Screen PWAs**: Navigations now fetch the freshest app page over the network first (with offline cache fallback), and a loop-guarded stylesheet recovery script self-heals any stale cache automatically.
  - *Dev Note*: Serving the cached startup page first while clearing older stylesheet caches during updates previously caused standalone iPad PWAs to request retired styles.
- **Fixed iPad Status Bar Overlapping Top `JPOS` Logo**: Added `env(safe-area-inset-top)` padding to `.topbar-wrap` so the floating header sits cleanly below the clock and status bar in standalone mode.

---

## Patch v4.2.0 (2026-12-24) - "Universal MPOS Parser, Product Catalog & Trap Detection"

### New & Improved
- **Universal MPOS Parser with Zero-Drop Rider Pass-Through**: New or unlisted riders are never silently dropped. Any unrecognized rider code flows straight into the comparison matrix with its raw name, term, sum covered, and contribution, flagged with a subtle `Unmapped` pill in Step 4 so you can review or rename it on the spot (never shown on exported PDF, Word, or PNG).
- **Declarative Product Catalog + Fuzzy Rider Matching**: Powered by local schema validation and fuzzy matching to recognize messy rider code variants (like `J89 T LCI`, `T-LCI`, or `Early Lifetime CI`) offline across Great Eastern Takaful and Conventional plans.
- **Automatic Keyword & Trap Detection**: Single-pass scanner inspects every page of your uploaded MPOS PDFs for **Accelerated CI**, **Early CI Cap**, **Juvenile Lien**, **Deductible / Co-Takaful**, and **Promo / Campaign** clauses, auto-populating bilingual Step 5 warning notes, an `"Auto-Detected from PDF"` chip summary, and feeding detected promo/product signals into the Poster and Nano Banana brief.
- **PDPA-Safe `?debug=1` Layout Inspector**: Appending `?debug=1` to the URL unlocks a local `Debug: Export Redacted Layout JSON` button in Step 1 that exports table header coordinates, rider match confidence scores, and triggered rule IDs with strict PII scrubbing (client names, NRIC, DOB, phones, emails, policy numbers, and addresses stripped).

### Technical / Dev Notes
- Built a 3-layer offline parsing architecture: dynamic Benefit Table extraction with zero-drop pass-through, a validated local product catalog with fuzzy matching, and a single-pass keyword scanner.

### Coming Next
- **v5.0 Free/Plus Modes & Dedicated Wealth Storyboard**: Purpose-built cashflow storyboard layout for `i-Great Majestik` and savings plans, plus streamlined advisor tiers.

---

## Patch v4.1.5 (2026-12-24) - "Word Match, Larger Poster & 2-Date WhatsApp Close"

### New & Improved
- **Enlarged Offline WhatsApp PNG Preview + Lightbox**: Stacked the WhatsApp PNG tab vertically so the poster renders large and crisp at ~700px-960px wide, with an `Expand Preview` / click-to-zoom lightbox right above the Nano Banana brief.
- **Editable WhatsApp Pitches + 2-Date Appointment Close Builder**: Replaced the old EN/BM slot text inputs with a compact 2-option date/time/location builder (`DD/MM/YYYY`, quick-fill chips for `Zoom`, `Google Meet`, `Coffee`, `Office`, and 3 localized EN/BM closing styles). Both EN and BM pitch boxes are now directly editable textareas with `Reset` buttons.
- **Stacked Step 5 Custom Notes Cards**: Custom notes (`Early CI Cap`, `Accelerated CI Note`, and `+ Add Note`) now stack cleanly into a full-width title bar on top and a 3-row resizable textarea below so long notes never clip.
- **Full EN / BM Sync in Step 4 Editor & Suffixes**: Toggling `EN | BM` now translates Step 4 section headers, benefit labels, option column names (`PILIHAN A`, `PILIHAN B`), and `/mo` -> `/bln`, `/yr` -> `/thn` suffixes (including `Balancer` rows) across the editor, preview, PDF, Word, Poster, and WhatsApp pitches.

### Bug Fixes
- **Matched Word (`.docx`) Letterhead, Header Prices & Included Cells to Live Preview**: Preserved exact PNG logo aspect ratios, cleaned up option header `/mo` and `/bln` spacing, and rendered `✓ Included` / `✓ Termasuk` on a clean cell background instead of flooding the whole cell green.
  - *Dev Note*: Hardcoded logo dimensions stretched the PNG aspect ratio, tight paragraph spacing cramped `/mo` runs, and green cell shading on `Included` diverged from the clean badge style in the live preview.
- **Translated BM Option Tier Names in WhatsApp Pitches**: `Core`, `Balanced`, `Enhanced`, and `Max Shield` now translate cleanly to `Teras`, `Seimbang`, `Dipertingkat`, and `Perlindungan Maksimum` in BM WhatsApp messages.

### Coming Next
- **v4.2 Universal Parser & Keyword Detection**: Automatic detection for new and unlisted Great Eastern plans, plus smart warning strips (such as Accelerated CI and Juvenile Lien).

---

## Patch v4.1.4 (2026-12-24) - "Word Grid Lock, Draft Recovery & Storytelling"

### New & Improved
- **Clean Refresh with Non-Intrusive Draft Recovery**: Refreshing the page now opens a clean workspace instead of auto-loading your previous client table, while silently saving drafts in IndexedDB and offering a dismissible `Restore Draft` / `Dismiss` banner at the top of Step 1.
- **Hero Story Card WhatsApp PNG Poster**: Redesigned the offline PNG poster into a clean editorial story card with a Plan + Life-Application headline, optional promo ribbon, 3 Life-Impact Highlight Cards, and a horizontal price-chip strip that handles 1 to 5 options cleanly in both Portrait and Landscape.
- **Dynamic Life-Application Nano Banana Brief**: The 1-click image prompt now detects Plan Archetype (Medical Shield, Wealth & Legacy, Income & CI, Child Milestone, or Universal Life), active Concept Frame, and promo keywords to write an editorial visual brief instead of duplicating the comparison table.
- **5 WhatsApp Pitch Templates (EN & BM)**: Switch between **Warm Follow-Up**, **Cold Blast**, **Hot Closer**, **Warm Reconnect**, and **Mini-Table** right inside the WhatsApp Pitches tab, all populated with live RM figures, detected promos, and your advisor contact.

### Bug Fixes
- **Fixed Word (`.docx`) Table Columns Collapsing to 1-Character Slivers**: All exported Word tables now lock balanced widths across 1 to 5 options in both Portrait and Landscape A4.
  - *Dev Note*: `docx/html` omitted `<w:tblLayout w:type="fixed"/>` and balanced `<w:tblGrid>` / `<w:tcW>` widths, causing Microsoft Word to auto-shrink Option A and Option C; Word exports now build native OOXML fixed-layout tables directly.

### Coming Next
- **v4.2 Universal Parser & Keyword Detection**: Automatic detection for new and unlisted Great Eastern plans, plus smart warning strips (such as Accelerated CI and Juvenile Lien).

---

## Patch v4.1.3 (2026-12-24) - "Word Polish, Patch Notes & Faster Workflow"

### New & Improved
- **In-App "What's New" Patch Notes**: Open full Steam-style patch notes anytime from the `...` More menu or by clicking the `JPOS Studio · v4.1.3` version label.
- **Live PDF Parsing Progress Bar**: Step 1 now shows a sleek progress bar while the local PDF engine loads, decodes each file (`Decoding PDF X of Y`), and builds your comparison matrix.
- **Tidier Stacked Step 4 Matrix Cards**: Benefit rows now stack into two clean lines (drag handle, section pill, and delete button on top; full-width bold Benefit Name below) so long labels like `Term of Contribution` never get clipped on desktop or iPad Split View.
- **Single Taller Best Advice Box with EN/BM Switch & Clear**: Step 5 now uses one taller, resizable textarea with a compact `EN | BM` pill toggle and a one-tap `Clear` button instead of two stacked boxes.
- **1-Tap Early CI Cap & Accelerated CI Notes**: Added `+ Early CI Cap` and `+ Accelerated CI Note` quick-insert buttons in Step 5 with duplicate protection and full Bahasa Malaysia translation for both labels and standard wording.

### Bug Fixes
- **Fixed Unreadable Dark Text & Stacked Layout in Word (`.docx`) Exports**: Feature column labels now stay crisp white on dark teal/theme cells, and the top branding strip, client metadata bar, full-width shaded plan banner, and 6-pillar footer all render side by side instead of stacking vertically.
  - *Dev Note*: `docx/html` ignores CSS Flexbox and Grid and did not inherit the feature-column text color, so Word exports now use borderless HTML table layouts and explicit `color` rules on `.feat-col` and `.sheet-plan-banner`.

---

## Patch v4.1.2 (2026-12-24) - "Themes, Kids & Full BM"

### New & Improved
- **Advisor Name on Exports**: Your name now shows up right next to your phone number on the A4 PDF, PNG Poster, and Word (.docx) sheet.
- **Optional "Prepared by:" Toggle**: Prefer just `Alex Tan · 012-000 0000` instead of `Prepared by: Alex Tan · 012-000 0000`? Toggle it on or off in Step 2 (switches to `Disediakan oleh:` in BM).
- **Full Bahasa Malaysia (BM) Translation**: Flipping to BM now translates benefit row labels, gender, occupation class, payment mode, option headers, cash value rows, standard note labels, and active Concept Frame advice (with optional custom BM advice).
- **Smart Cash Value Year Feedback**: Typing custom years now tells you right away if a year is invalid or does not exist in the uploaded PDF (and shows which years are available).

### Bug Fixes
- **Fixed Template Color Themes snapping back**: You can now freely switch color palettes on both single-plan and multi-plan comparisons without the app overriding your choice (including on iPadOS/Safari and the WhatsApp PNG poster).
  - *Dev Note*: Multi-plan rendering previously reset the selected palette on every redraw, and dropdown listeners only watched typing events instead of change events.
- **Fixed Child Medical Plans assuming Age 80 instead of Age 25**: Juvenile MPOS PDFs (like 19-year child plans) now read the child's actual coverage term, store per-rider terms, and note shorter medical rider maturity ages in the matrix.
  - *Dev Note*: Multi-line Basic Plan labels and merged `"Coverage Term"` headers previously caused the benefit table decoder to miss `19` and fall back to the full certificate term, and Page 2 could grab the parent's details instead of the Person Covered block.
- **Fixed Cash Value Year Presets wiping edits or dropping rows**: Applying custom years now keeps your manual edits, deduplicates and sorts numbers, replaces old/BM/Majestik cash value rows cleanly, and keeps missing year rows visible as `"-"`.

---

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

---

## Patch v4.1.0 (2026-12-22) - "Profiles, Quick Edit & Precision Parsing"

### New & Improved
- **Agent Profiles & Shared PC Mode**: Switch between multiple advisors (each with their own Name, Phone, Address, Logos, and Quotes Library) or launch a clean Guest session on shared agency computers.
- **Batch Password Unlock**: Drop multiple password-protected MPOS PDFs at once and unlock them together in one dialog without storing passwords on disk.
- **Quick Edit & Resizable Split Pane**: Tap cells directly on the live preview to edit them in place, and drag the center divider to resize the editor and preview panes on desktop or iPad.
- **Interactive Help & Quick Tour**: Added a 4-tab onboarding guide with a one-click sample quote loader for new advisors.
- **A4 Print Overflow Protection**: Dense 4-plan and 5-plan comparisons automatically compact spacing first and warn you before exporting an incomplete PDF page.

### Bug Fixes
- **Fixed Split MPOS Contributions & Wrapped Majestik Totals**: Contribution rows split across lines or columns now parse as complete amounts and cross-check against printed totals.
  - *Dev Note*: Ambiguous Benefit Table cells and wrapped Majestik Basic Plan totals previously let partial figures slip through without validation.
- **Fixed Deductible Parser & Consistent Manual Edits**: Deductible strings now extract cleanly from MPOS riders, editing amounts keeps matrix rows in sync, and recommendations stay explicit instead of auto-guessing.

---

## Patch v4.0.1 (2026-12-21) - "Presenter Spotlight & Offline Exports"

### New & Improved
- **Offline WhatsApp PNG Poster & Word (.docx) Export**: Generate shareable 4:5 / 16:9 PNG posters and editable Word documents directly in the browser with zero cloud uploads.
- **Presenter Spotlight & Daily Cost Pill**: Tap any option column in Present Mode to highlight it in place and show its `RM/day` estimate to clients.
- **Printed Majestik Account Reading & Live Headings**: Reads actual printed Majestik surrender accounts and refreshes comparison headings live as columns change.

### Bug Fixes
- **Aligned Preview & Print Gridlines**: Softened matrix gridlines and matched screen preview spacing to A4 print output.
- **Validated MPOS Imports**: Added schema validation on imported quotes so malformed PDF data never corrupts the active proposal.

---

## Patch v4.0.0 (2026-12-21) - "TypeScript + PDF Oxide WASM & iPad Present Mode"

### New & Improved
- **Next-Gen Offline Engine**: Migrated the studio to TypeScript, Vite, and local PDF Oxide WASM for fast, private MPOS PDF decoding with zero hidden fallbacks.
- **iPad Present Mode & Pinch-to-Zoom**: Fullscreen client presentation overlay with Panzoom, live EN/BM and Portrait/Landscape toggles, and a slim top toolbar.
- **Multi-Plan Comparison & Luxury Themes**: Compare up to 5 different plans side by side with per-column colors, Evo Signature vs Evolusi auto-detection, Hide Column, and Append PDF (`+ Add Col`).
- **Drag-and-Drop Reordering & Offline Quotes Library**: Reorder option columns and matrix rows via SortableJS and store client quotes offline in IndexedDB.

### Bug Fixes
- **Fixed Signature R&B/Deductible & Plan Name Leak**: Restored `MESI250` Room & Board and Deductible parsing, stopped plan names from leaking across columns, and split Accidental Death rows cleanly.

---

## Patch v3.0.0 (2026-12-21) - "Takaful Parser & Visual Overhaul"

### New & Improved
- **7 Plan Themes & B&W Printability**: Added dedicated color palettes for Great Eastern Takaful plans with crisp contrast even on monochrome office printers.
- **6-Pillar Advisory Footer & Viewport-Locked Split**: Added the Icon Legacy 6-pillar advisory strip and locked the desktop workspace into independent scrollable editor and preview panes.

---

## Patch v1.0.0 (2026-12-18) - "Initial Launch"

### New & Improved
- **JPOS Quotation Studio PWA**: Launched the offline-first Great Eastern MPOS PDF decoder and side-by-side client proposal generator with zero API cost and PDPA-safe local processing.
