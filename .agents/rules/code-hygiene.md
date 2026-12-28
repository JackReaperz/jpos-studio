# Code Hygiene Rules

1. **Verification Gate:** Always run `npm run check:hygiene` alongside `npm run typecheck`, `npm test`, and `npm run build` before committing.
2. **Reuse Shared Helpers:** Never copy-paste utilities across `src/*.ts`. Import from:
   - `src/html-utils.ts` (`esc`, `escAttr`)
   - `src/money.ts` (`parseMoney`, `dailyEstimate`, `monthly`, `multiply`, `combined`)
   - `src/language.ts` (`translateSectionLabel`, `translateRowLabel`, etc.)
   - `src/product-catalog.ts` (`matchPlanFromCatalog`, `matchRiderFromCatalog`)
3. **Keep New Modules Small:** Keep every new `src/*.ts` file focused and under 600 lines. Extract new features into dedicated modules instead of expanding `main.ts` or `mpos-parser.ts`.
4. **Zero Em Dashes:** Never put long em dashes in `src/data/product-catalog.json`, `CHANGELOG.md`, code, or rules; use `-` or `·`.
