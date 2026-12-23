import { verifyWorkspace } from "./workspace.mjs";
import { parsePdfArrayBuffer, readMajestikIllustration } from "../src/mpos-parser.ts";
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
  await verifyWorkspace(browser, "http://127.0.0.1:" + server.httpServer.address().port + "/");
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.setDefaultTimeout(10000);
  await page.goto("http://127.0.0.1:" + server.httpServer.address().port + "/?sample=1&notour=1");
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
      const content = reader
        .readPageItems(0)
        .map((item) => item.text)
        .join("")
        .replace(/\s/g, "");
      assert.match(content, /underwriting|pengunderaitan/i);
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
  const popup = page.locator("#present-daily");
  assert.match(await popup.textContent(), /Est\. RM10\.38\/day/);
  await page.waitForFunction(() => {
    const cells = document.querySelectorAll("#present-sheet-host td.is-spotlight-col");
    return (
      cells.length > 1 &&
      [...cells].every((cell) => {
        const style = getComputedStyle(cell);
        return (
          style.backgroundColor !== "rgba(0, 0, 0, 0)" &&
          style.borderBottomColor !== style.backgroundColor &&
          style.borderBottomStyle === "solid"
        );
      })
    );
  });
  const tint = await first.evaluate((e) => getComputedStyle(e).getPropertyValue("--focus"));
  const original = await first.elementHandle();
  await host.locator('th[data-col-idx="1"]').click();
  assert.match(await popup.textContent(), /Est\. RM14\.54\/day/);
  assert.notEqual(await popup.evaluate((e) => getComputedStyle(e).getPropertyValue("--focus")), tint);
  assert.ok(await original.evaluate((e) => e.isConnected && e.classList.contains("is-dimmed-col")));
  await host.locator('th[data-col-idx="1"]').click();
  assert.ok(await popup.isHidden());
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
    assert.ok(files.length >= 2);
    const samples = await Promise.all(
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
    const inputs = [];
    let majestik;
    for (const file of samples) {
      const data = file.buffer.buffer.slice(file.buffer.byteOffset, file.buffer.byteOffset + file.buffer.byteLength);
      const q = await parsePdfArrayBuffer(data, file.name);
      if (q.plan_theme !== "majestik") {
        inputs.push(file);
        continue;
      }
      majestik ??= file;
      const reader = await openPdfWithOxide(data);
      try {
        const pages = Array.from({ length: reader.pageCount }, (_, i) => reader.readPageItems(i));
        const start = pages.findIndex((page) =>
          page.some((t) => /ILLUSTRATION TABLE OF BASIC PLAN AND RIDERS/i.test(t.text)),
        );
        assert.ok(start >= 0);
        const printed = pages
          .slice(start)
          .flatMap((items) =>
            items
              .filter((t) => t.x < 50 && /^\d+ *\/ *\d+$/.test(t.text))
              .map((t) => {
                const row = items
                  .filter((c) => Math.abs(c.y - t.y) < 3 && c.x > 480 && c.x < 820)
                  .sort((a, b) => a.x - b.x);
                return [
                  Number(t.text.split("/")[0]),
                  ...row.slice(0, 4).map((c) => Number(c.text.replaceAll(",", ""))),
                ];
              }),
          )
          .slice(0, q.coverage_term_years);
        const meta = q.majestik_meta;
        assert.ok(printed.length === q.coverage_term_years && meta.surrender.length === printed.length);
        assert.ok(
          printed.every(([year, px, py, ux, uy], i) => {
            const row = meta.surrender[i];
            return year === row.year && px === row.piaX && py === row.piaY && ux === row.puaX && uy === row.puaY;
          }),
        );
        const last = meta.surrender.at(-1);
        assert.ok(last.piaY + last.puaY + meta.maturity_booster_myr === meta.maturity_total_high_myr);
        assert.ok(meta.basic_annual_myr * q.payment_term_years === meta.basic_total_myr);
        const first = pages[start].find((t) => /^1 *\//.test(t.text));
        const missing = [];
        readMajestikIllustration(
          {
            pageCount: reader.pageCount,
            readPageItems: (i) =>
              pages[i].filter((t) => i !== start || Math.abs(t.y - first.y) > 3 || t.x < 530 || t.x > 570),
          },
          start,
          missing,
        );
        assert.ok(missing.length > 0);
        const skipped = [];
        readMajestikIllustration(
          {
            pageCount: reader.pageCount,
            readPageItems: (i) => pages[i].filter((t) => i !== start || !/^5 *\//.test(t.text)),
          },
          start,
          skipped,
        );
        assert.ok(skipped.includes("Majestik illustration year sequence"));

        await upload([file], 1);
        const matrix = async () => page.locator("#tab-sheet .matrix-table").textContent();
        const rm = (n) => "RM" + n.toLocaleString("en-MY");
        for (const key of ["piaY", "puaY"]) assert.ok((await matrix()).includes(rm(last[key])));
        await page.locator('[data-cv-preset="10, 15, 20"]').evaluate((b) => b.click());
        assert.ok((await matrix()).includes(rm(meta.maturity_total_high_myr)));
        await printProposal();
        console.log(
          "Majestik printed PIA/PUA pairs, missing Scenario Y, changed years and maturity passed",
          printed.length,
        );
      } finally {
        reader.close();
      }
    }
    assert.ok(inputs.length >= 2 && inputs.length <= 5);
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
    const heading = () => page.locator("#tab-sheet .spb-title").textContent();
    for (let i = inputs.length - 1; i > 0; i--)
      await page.locator('[data-del-opt="' + i + '"]').evaluate((b) => b.click());
    assert.equal(await page.locator(".file-chip").count(), 1);
    assert.ok(!/PELBAGAI|MULTI-PLAN/.test(await heading()));
    const singleHeading = await heading();
    await upload([inputs[1]], 2);
    assert.equal(await page.locator(".file-chip").count(), 2);
    assert.ok(/PELBAGAI|MULTI-PLAN/.test(await heading()));
    await page.locator("#btn-quick-edit").click();
    await page.locator("#tab-sheet .spb-title").click();
    await page.locator("#qe-in-val").fill("Client choices");
    await page.locator("#btn-qe-save").click();
    assert.equal(await heading(), "CLIENT CHOICES");
    assert.equal(await page.locator("#f-plan-name").inputValue(), "Client choices");
    await page.locator('[data-toggle-hide="1"]').evaluate((b) => b.click());
    assert.equal(await heading(), singleHeading);
    await page.locator('[data-toggle-hide="1"]').evaluate((b) => b.click());
    assert.equal(await heading(), "CLIENT CHOICES");
    await page.locator("#f-plan-name").fill("");
    assert.ok(/PELBAGAI|MULTI-PLAN/.test(await heading()));
    await page.locator('[data-toggle-hide="1"]').evaluate((b) => b.click());
    const headingA = await heading();
    await page.locator('[data-del-opt="0"]').evaluate((b) => b.click());
    assert.ok((await heading()) !== headingA && !/PELBAGAI|MULTI-PLAN/.test(await heading()));
    console.log("Live plan heading and re-append passed");
    if (majestik && inputs.length >= 4) {
      await page.locator('[data-upload-mode="replace"]').evaluate((b) => b.click());
      await page.locator("#btn-lang-en").click();
      await upload([majestik, ...inputs.slice(0, 4)], 5);
      for (const orientation of ["portrait", "landscape"]) {
        await page.locator('[data-orient="' + orientation + '"]').click();
        assert.ok(await page.locator("#sheet-overflow").isHidden());
        await printProposal();
      }
      console.log("Five-plan Majestik comparison fits with footer");
    }
  }
  await page.locator('[data-tab="sheet"]').click();
  await page.locator("#f-advisor-note").evaluate((note) => {
    note.value = (document.querySelector("#tab-sheet .matrix-table").textContent + " ").repeat(20);
    note.dispatchEvent(new Event("input", { bubbles: true }));
    delete document.body.dataset.printReady;
  });
  assert.ok(await page.locator("#sheet-overflow").isVisible());
  await page.locator("#btn-export-pdf").click();
  await page.locator("#overflow-dialog").waitFor({ state: "visible" });
  assert.match(await page.locator("#overflow-dialog").innerText(), /A4/);
  await page.locator("#btn-overflow-close").click();
  await page.locator("#overflow-dialog").waitFor({ state: "hidden" });
  assert.ok(await page.evaluate(() => !document.body.dataset.printReady));
  assert.equal(errors.length, 0);
  console.log("Offline exports passed");
} finally {
  await browser?.close();
  await server.close();
}
