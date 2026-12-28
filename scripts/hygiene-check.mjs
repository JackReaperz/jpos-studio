import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const SRC_DIR = join(ROOT, "src");

const LEGACY_LARGE_FILES = new Set([
  "main.ts",
  "mpos-parser.ts",
  "proposal-renderer.ts",
  "docx-exporter.ts",
]);

const MAX_NEW_FILE_LINES = 600;
const TOP_LEVEL_FN_RE = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*[<(]/gm;

const errors = [];
const warnings = [];

// 1. Check duplicate top-level function names & mega-file growth across src/*.ts
const fnLocations = new Map();
const tsFiles = readdirSync(SRC_DIR)
  .filter((name) => name.endsWith(".ts"))
  .sort();

for (const file of tsFiles) {
  const text = readFileSync(join(SRC_DIR, file), "utf-8");

  for (const match of text.matchAll(TOP_LEVEL_FN_RE)) {
    const fnName = match[1];
    if (!fnLocations.has(fnName)) fnLocations.set(fnName, []);
    fnLocations.get(fnName).push(file);
  }

  if (!LEGACY_LARGE_FILES.has(file)) {
    const lineCount = text.split(/\r?\n/).length;
    if (lineCount > MAX_NEW_FILE_LINES) {
      warnings.push(`WARN: src/${file} has ${lineCount} lines (limit ${MAX_NEW_FILE_LINES})`);
    }
  }
}

for (const [fnName, files] of fnLocations.entries()) {
  if (files.length > 1) {
    errors.push(`DUPLICATE FN: ${fnName}() in ${files.join(", ")}`);
  }
}

// 2. Check zero em dashes (\u2014) in product-catalog.json and CHANGELOG.md
for (const relPath of ["src/data/product-catalog.json", "CHANGELOG.md"]) {
  const content = readFileSync(join(ROOT, relPath), "utf-8");
  if (content.includes("\u2014")) {
    errors.push(`EM DASH FOUND: ${relPath}`);
  }
}

for (const warn of warnings) {
  console.warn(warn);
}

if (errors.length > 0) {
  for (const err of errors) {
    console.error(`FAIL: ${err}`);
  }
  process.exit(1);
}

console.log("HYGIENE OK");
