import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const SRC_DIR = join(ROOT, "src");
const DOCS_DIR = join(ROOT, "docs");

const LEGACY_LARGE_FILES = new Set([
  "main.ts",
  "mpos-parser.ts",
  "proposal-renderer.ts",
  "docx-exporter.ts",
]);

const MAX_NEW_FILE_LINES = 600;
const TOP_LEVEL_FN_RE = /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*[<(]/gm;
const VALID_DATE_NRIC_RE = /(?<!\d)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])[\s/-]?\d{2}[\s/-]?\d{4}(?!\d)/g;
const MY_MOBILE_RE = /(?:\+?60|0)1[0-9][\s-]?\d{3,4}[\s-]?\d{4}/g;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

function walkFiles(dir, ext) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, ext));
    } else if (entry.name.endsWith(ext)) {
      out.push(full);
    }
  }
  return out.sort();
}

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

// 3. Automated PDPA PII Guard across CHANGELOG.md, docs/**/*.md, and src/**/*.ts
const docMdFiles = [join(ROOT, "CHANGELOG.md"), ...walkFiles(DOCS_DIR, ".md")];
const allSrcTsFiles = walkFiles(SRC_DIR, ".ts");

for (const absPath of [...docMdFiles, ...allSrcTsFiles]) {
  const rel = absPath.slice(ROOT.length + 1).replace(/\\/g, "/");
  const content = readFileSync(absPath, "utf-8");
  const nricMatches = content.match(VALID_DATE_NRIC_RE);
  if (nricMatches) {
    errors.push(`PDPA NRIC FOUND in ${rel}: ${nricMatches[0]}`);
  }
}

for (const absPath of docMdFiles) {
  const rel = absPath.slice(ROOT.length + 1).replace(/\\/g, "/");
  const content = readFileSync(absPath, "utf-8");
  for (const m of content.matchAll(MY_MOBILE_RE)) {
    const num = m[0].trim();
    if (num === "012-000 0000" || num === "012-0000000") continue;
    errors.push(`PDPA MOBILE FOUND in ${rel}: ${num}`);
  }
  for (const m of content.matchAll(EMAIL_RE)) {
    const email = m[0].trim();
    if (email.toLowerCase().endsWith("@example.com")) continue;
    errors.push(`PDPA EMAIL FOUND in ${rel}: ${email}`);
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
