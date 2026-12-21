import { test } from "vitest";
import assert from "node:assert/strict";
import { parse, safeParse } from "valibot";
import { SAMPLE_STATE } from "../src/sample";
import { proposalSchema } from "../src/model";
import { multiply, monthly } from "../src/money";
import { buildCashValueRowsForYears } from "../src/mpos-parser";
import { buildSummarySheetHtml, buildWhatsAppPitches } from "../src/proposal-renderer";
import { wordBlob } from "../src/docx-exporter";

test("existing three-option sample round-trips as a draft", () => {
  const saved = JSON.parse(JSON.stringify({ ...SAMPLE_STATE, doc_lang: "en" }));
  assert.deepEqual(parse(proposalSchema, saved), saved);
  saved.options.pop();
  assert.equal(safeParse(proposalSchema, saved).success, false);
});

test("monthly, annual and projected figures agree with the shipped quotation", () => {
  const { options, matrix_rows } = SAMPLE_STATE;
  for (const option of options) {
    assert.equal(multiply(option.monthly_myr, 12), option.annual_myr);
    assert.equal(monthly(Number(option.annual_myr)), option.monthly_myr);
  }
  assert.deepEqual(buildCashValueRowsForYears(options, [10, 20, 30]), matrix_rows.slice(-3));
});

test("English and Malay summaries and messages agree on the sample recommendation", () => {
  const pitches = buildWhatsAppPitches(SAMPLE_STATE);
  assert.match(pitches.en, /Option B - Balanced \(my pick\)/);
  assert.match(pitches.bm, /Pilihan B - Balanced \(cadangan saya\)/);
  assert.match(buildSummarySheetHtml(SAMPLE_STATE), /Protection &amp; Benefits/);
  assert.match(buildSummarySheetHtml({ ...SAMPLE_STATE, doc_lang: "bm" }), /PERLINDUNGAN &amp; MANFAAT/);
});

test("Word exporter produces a document for both sample layouts", async () => {
  for (const orientation of ["portrait", "landscape"] as const) {
    const blob = await wordBlob({ ...SAMPLE_STATE, orientation });
    assert.equal(blob.type, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    const bytes = Buffer.from(await blob.arrayBuffer());
    assert.ok(bytes.includes("word/document.xml"));
    assert.ok(bytes.includes("word/media/"));
  }
});
