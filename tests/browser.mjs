import { openPdfWithOxide } from "../src/pdf-engine.ts";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";

const server = await preview({ preview: { host: "127.0.0.1", port: 0, open: false } });
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.setDefaultTimeout(10000);
  await page.goto("http://127.0.0.1:" + server.httpServer.address().port + "/?sample=1");
  await page.waitForSelector("#tab-sheet .proposal-sheet");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector("#tab-sheet .proposal-sheet");
  console.log("Offline reload passed");
  async function printProposal() {
    await page.evaluate(() => {
      window.print = () => (document.body.dataset.printReady = "yes");
      delete document.body.dataset.printReady;
    });
    await page.locator("#btn-export-pdf").click();
    await page.waitForFunction(() => document.body.dataset.printReady === "yes");
    await page.emulateMedia({ media: "print" });
    const printSheet = page.locator("#print-root .proposal-sheet");
    assert.ok(
      await printSheet.evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1),
    );
    assert.equal(await printSheet.locator(".is-spotlight-col").count(), 0);
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: "screen" });
    const reader = await openPdfWithOxide(pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength));
    try {
      assert.equal(reader.pageCount, 1);
      assert.ok(reader.readPageItems(0).length > 10);
    } finally {
      reader.close();
    }
    return pdf;
  }
  const source = await printProposal();
  await page.locator("#pdf-input").setInputFiles({ name: "proposal.pdf", mimeType: "application/pdf", buffer: source });
  await page.waitForFunction(() => document.getElementById("decode-status").textContent.includes("Proposal unchanged"));
  const status = await page.locator("#decode-status").textContent();
  console.log(status);
  assert.match(status, /missing or invalid/i);
  assert.equal(await page.locator("#f-client-name").inputValue(), "Pei");
  await page.locator("#btn-present").click();
  const host = page.locator("#present-sheet-host");
  const first = host.locator('td[data-col-idx="0"]').first();
  await first.click();
  await page.waitForFunction(() => {
    const cells = document.querySelectorAll("#present-sheet-host td.is-spotlight-col");
    return (
      cells.length > 1 &&
      [...cells].every((cell) => {
        const style = getComputedStyle(cell);
        return (
          style.backgroundColor === "rgb(255, 241, 205)" &&
          style.borderBottomColor === style.backgroundColor &&
          style.boxShadow === "none"
        );
      })
    );
  });
  const original = await first.elementHandle();
  await host.locator('th[data-col-idx="1"]').click();
  assert.ok(await original.evaluate((e) => e.isConnected && e.classList.contains("is-dimmed-col")));
  await host.locator('th[data-col-idx="1"]').click();
  assert.equal(await host.locator(".is-spotlight-col,.is-dimmed-col").count(), 0);
  await page.locator("#btn-present-exit").click();
  await page.locator("#btn-open-quotes").click();
  await page.locator("#btn-save-quote-now").click();
  await page.locator("[data-load-quote]").first().click();
  await page.waitForFunction(() =>
    document.getElementById("decode-status").textContent.startsWith("Loaded saved quote"),
  );
  assert.ok(await page.locator('[data-upload-mode="append"]').isDisabled());
  await page.locator('[data-toggle-hide="0"]').evaluate((b) => b.click());
  assert.doesNotMatch(await page.locator("#pitch-en-pre").textContent(), /Option A - Core/);
  console.log("Presentation, quotes library and hiding a column passed");
  async function download(id) {
    const [file] = await Promise.all([page.waitForEvent("download"), page.locator(id).click()]);
    return readFile(await file.path());
  }
  const doc = unzipSync(await download("#btn-export-docx"));
  const xml = strFromU8(doc["word/document.xml"]);
  assert.match(xml, /Balanced/);
  assert.doesNotMatch(xml, /Option A - Core/);
  await page.locator('[data-tab="poster"]').click();
  await page.locator("#btn-lang-bm").click();
  for (const [orientation, width, height] of [
    ["portrait", 1080, 1350],
    ["landscape", 1600, 900],
  ]) {
    await page.locator('[data-orient="' + orientation + '"]').click();
    const image = await download("#btn-export-png");
    console.log(orientation, image.readUInt32BE(16), image.readUInt32BE(20), image.length);
    assert.equal(image.readUInt32BE(16), width);
    assert.equal(image.readUInt32BE(20), height);
    assert.match(await page.locator("#poster-preview").textContent(), /Cadangan/);
  }
  const folder = process.env.MPOS_DIR;
  if (folder) {
    const files = (await readdir(folder)).filter((f) => /^mpos.*\.pdf$/i.test(f)).sort();
    assert.ok(files.length >= 2 && files.length <= 5);
    const inputs = await Promise.all(
      files.map(async (f, i) => ({
        name: "sample-" + i + ".pdf",
        mimeType: "application/pdf",
        buffer: await readFile(folder + "/" + f),
      })),
    );
    async function upload(batch, count) {
      await page.locator("#pdf-input").setInputFiles(batch);
      await page.waitForFunction(
        (n) =>
          document
            .getElementById("decode-status")
            .textContent.startsWith(n ? "Imported " + n + " MPOS" : "Proposal unchanged"),
        count,
        { timeout: 60000 },
      );
    }
    await upload(inputs.slice(0, 1), 1);
    assert.ok(await page.locator('[data-upload-mode="append"]').isEnabled());
    const snapshot = () => page.locator("#tab-sheet").textContent();
    const before = await snapshot();
    await upload([inputs[1], { name: "proposal.pdf", mimeType: "application/pdf", buffer: source }], 0);
    assert.ok((await snapshot()) === before);
    await page.locator('[data-upload-mode="append"]').evaluate((b) => b.click());
    await upload(inputs.slice(1), inputs.length);
    assert.equal(await page.locator(".quote-options section").count(), inputs.length);
    await page.locator('[data-rec="0"]').evaluate((b) => b.click());
    assert.ok(
      await page
        .locator(".quote-options section")
        .first()
        .evaluate((e) => e.classList.contains("chosen")),
    );
    assert.ok(
      await page.locator('#tab-sheet th[data-col-idx="0"]').evaluate((e) => e.classList.contains("is-rec-col")),
    );
    assert.ok(await page.locator("#pitch-en-pre").evaluate((e) => /Option A.*\(my pick\)/.test(e.textContent)));
    for (const [orientation, width, height] of [
      ["portrait", 1080, 1350],
      ["landscape", 1600, 900],
    ]) {
      await page.locator('[data-orient="' + orientation + '"]').click();
      const png = await download("#btn-export-png");
      const metrics = await page
        .locator("#poster-preview .quote-poster")
        .evaluate((e) => [e.clientHeight, e.scrollHeight, e.clientWidth, e.scrollWidth]);
      console.log("MPOS", inputs.length, orientation, metrics, png.readUInt32BE(16), png.readUInt32BE(20));
      assert.equal(png.readUInt32BE(16), width);
      assert.equal(png.readUInt32BE(20), height);
      assert.ok(metrics[1] <= metrics[0] + 1 && metrics[3] <= metrics[2] + 1);
      await page.locator('[data-tab="sheet"]').click();
      const sheet = await page
        .locator("#tab-sheet .proposal-sheet")
        .evaluate((e) => [e.clientHeight, e.scrollHeight, e.clientWidth, e.scrollWidth]);
      await printProposal();
      console.log("Single-page PDF", orientation, sheet);
      assert.ok(sheet[1] <= sheet[0] + 1 && sheet[3] <= sheet[2] + 1);
      await page.locator('[data-tab="poster"]').click();
    }
    await page.locator('[data-tab="sheet"]').click();
    assert.ok(unzipSync(await download("#btn-export-docx"))["word/document.xml"].length > 0);
  }
  assert.equal(errors.length, 0);
  console.log("Offline exports passed");
} finally {
  await browser?.close();
  await server.close();
}
