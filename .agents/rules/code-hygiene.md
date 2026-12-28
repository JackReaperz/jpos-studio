# Code Hygiene Rules

1. **Verification Gate:** Always run `npm run check:hygiene` alongside `npm run typecheck`, `npm test`, and `npm run build` before committing.
2. **Reuse Shared Helpers:** Never copy-paste utilities across `src/*.ts`. Import from:
   - `src/html-utils.ts` (`esc`, `escAttr`)
   - `src/money.ts` (`parseMoney`, `dailyEstimate`, `monthly`, `multiply`, `combined`)
   - `src/language.ts` (`translateSectionLabel`, `translateRowLabel`, etc.)
   - `src/product-catalog.ts` (`matchPlanFromCatalog`, `matchRiderFromCatalog`)
3. **Keep New Modules Small:** Keep every new `src/*.ts` file focused and under 600 lines. Extract new features into dedicated modules instead of expanding `main.ts` or `mpos-parser.ts`.
4. **Zero Em Dashes:** Never put long em dashes in `src/data/product-catalog.json`, `CHANGELOG.md`, code, or rules; use `-` or `·`.
5. **Automated PDPA Guard:** `npm run check:hygiene` automatically blocks valid-date Malaysian NRICs across code/docs and personal phone numbers or non-`@example.com` emails in `CHANGELOG.md` and `docs/**/*.md` (use impossible-date fixtures like `000000-00-0000` and zeroed phones like `012-000 0000`).

## Patch Notes Voice (CHANGELOG.md)

- Write for non-technical Takaful agents, not developers. Lead every bullet with what changed for the agent or client in plain everyday English.
- Add a light, natural touch of dry relatable humor here and there (Steam / Dota 2 / Discord vibe) without forcing cheesy jokes.
- NEVER put internal filenames (`.ts`, `.json`, `.css`, `.mjs`, `.md`), function names, commit hashes, or code variable names in main bullets.
- Reserve backticks strictly for real on-screen buttons, tabs, or labels users actually see.
- Keep `[CORE]` and `[PRO-TRIAL]` tags for git commit messages and `docs/RELEASE_BOUNDARY.md` - do NOT clutter user-facing `CHANGELOG.md` headlines or bullets with bracketed tags.
- Optionally include ONE short, friendly `*Under the Hood:*` line at the end of a patch to share a bite-sized tech tidbit that sparks curiosity without overwhelming readers.
- Strict rule: ZERO em dashes anywhere (use `-` or `·` instead).
