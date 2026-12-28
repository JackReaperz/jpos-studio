# JPOS Studio - Official `[CORE]` vs. `[PRO-TRIAL]` Release Boundary

This document defines the strict boundary between **`[CORE]`** (always safe to backport to Official Free `jpos-studio`) and **`[PRO-TRIAL]`** (Beta / Plus / Pro Presentation Suite only - never merge into Free Official).

---

## 1. `[CORE]` Files & Fixes (Safe to Backport to Official Free `jpos-studio`)

All PDF parsing accuracy, product catalog definitions, error handling, localization, matrix rendering, DOCX export, PWA offline caching, and code hygiene guards belong to `[CORE]`:

| Area | Files |
| --- | --- |
| PDF & MPOS Parsing | `src/mpos-parser.ts`, `src/pdf-engine.ts`, `src/import.ts` |
| Product Catalog | `src/product-catalog.ts`, `src/data/product-catalog.json` |
| Error Catalogue | `src/error-catalog.ts`, `docs/ERROR_CATALOG.md` |
| Shared Utilities | `src/language.ts`, `src/html-utils.ts`, `src/money.ts` |
| Proposal Matrix & Export | `src/proposal-renderer.ts`, `src/docx-exporter.ts` |
| Offline PWA | `src/sw.ts` |
| Hygiene & Guardrails | `scripts/hygiene-check.mjs`, `.agents/rules/code-hygiene.md` |

---

## 2. `[PRO-TRIAL]` Modules (Beta / Plus / Pro ONLY - Never Merge into Free Official)

Interactive presentation flows, client discovery, visual timelines, spouse decision aids, zero-knowledge share links, and future agency analytics stay exclusively in `jpos-studio-beta` / Pro:

| Feature | Files / Scope |
| --- | --- |
| 60-Second iPad Needs Discovery | `src/needs-discovery.ts` |
| Interactive Storyboard & Art | `src/storyboard-model.ts`, `src/storyboard-player.ts`, `src/story-art.ts` |
| Smart 3-Mode Decision Charts | `src/chart-modes.ts`, `src/timeline-chart.ts` |
| Auto-Generated "Why We Picked This Plan" Card | `src/reason-why.ts` |
| Life Brief, Spouse Decision Sheet, Semantic Diffs & Objection Bank | `src/decision-brief.ts`, entire `src/decision-brief-ui.ts` (Life Brief, Spouse Page, Floating Diff Card, Spotlight Chips) |
| Presentation Mode & Diffs Only Controller | `src/clarity-controller.ts` |
| Zero-Knowledge Share Links & View Tracking | `src/share-crypto.ts`, `src/share-client.ts`, `worker/` |
| Future Phase 2 Agency Tools | Commission & production engine (planned) |

---

## 3. Commit Tagging & Backport Checklist

### Tagging Convention
- Tag every `CHANGELOG.md` bullet with **`[CORE]`** or **`[PRO-TRIAL]`** so backportable fixes are immediately visible.
- Keep `[CORE]` bugfixes isolated in their own commits whenever possible (avoid mixing `[CORE]` parser fixes with `[PRO-TRIAL]` UI features in a single commit).

### 3-Step Checklist for Cherry-Picking `[CORE]` Fixes into Official `jpos-studio`
1. **Verify File Scope:** Run `git show --stat <commit>` and confirm every modified file is in Section 1 (`[CORE]`) with zero imports from Section 2 (`[PRO-TRIAL]`).
2. **Cherry-Pick & Resolve Cleanly:** In the Official `jpos-studio` repo, run `git cherry-pick <commit>` (or port only the `[CORE]` hunks) and confirm no `[PRO-TRIAL]` flags or UI chrome leaked in.
3. **Run the Full Verification Gate:** Pass `npm run typecheck`, `npm test`, `npm run check:hygiene`, and `npm run build` in Official `jpos-studio` before tagging a release.
