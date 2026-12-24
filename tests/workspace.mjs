import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

export async function verifyWorkspace(browser, url) {
  for (const [width, height] of [
    [1440, 900],
    [820, 1180],
    [1180, 820],
    [390, 844],
  ]) {
    const touch = width !== 1440;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(5000);
    const find = (selector) => page.locator(selector).first();
    const tap = (selector) => (touch ? find(selector).tap() : find(selector).click());
    const shot = async (name) => {
      if (process.env.JPOS_SHOTS)
        await page.screenshot({
          path: join(process.env.JPOS_SHOTS, width + "-" + name + ".png"),
          animations: "disabled",
        });
    };
    try {
      await page.goto(url);
      const help = find("#help-dialog");
      await help.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await shot("tour");
      for (const step of [1, 2, 3, 0]) {
        await tap('[data-help-tab="' + step + '"]');
        const panel = find('[data-help-panel="' + step + '"]');
        assert.ok(await panel.isVisible());
        if (step === 3) assert.match(await panel.innerText(), /Cash Value Years.*5 \/ 10 \/ 15.*10 \/ 20 \/ 30/);
      }

      await tap("#btn-help-load-sample");
      assert.ok(await help.isHidden());
      assert.match(await find("#decode-status").textContent(), /Loaded .*3-option/);
      assert.equal(await page.evaluate(() => localStorage.getItem("jpos_seen_tutorial_v1")), "1");
      assert.equal(await page.locator("#tab-sheet th.opt-th").count(), 3);
      // Wait for debounced draft autosave (~800ms), then reload to verify clean boot + draft recovery banner
      await page.waitForTimeout(950);
      await page.reload();
      await find("#tab-sheet .proposal-sheet").waitFor({ state: "attached" });
      // Clean boot starts blank (1 option) and offers the non-intrusive draft recovery banner
      assert.equal(await page.locator("#tab-sheet th.opt-th").count(), 1);
      await find("#draft-recovery-banner").waitFor({ state: "visible" });
      await tap("#btn-restore-draft");
      assert.equal(await page.locator("#tab-sheet th.opt-th").count(), 3);
      assert.ok(await find("#draft-recovery-banner").isHidden());
      // Wait past the 180 ms first-visit timer before asserting the tour stayed closed.
      await page.waitForTimeout(300);
      assert.ok(!(await help.isVisible()));
      await shot("layout");
      await tap("#more-menu summary");
      await shot("menu");
      assert.equal(await find("#more-version-label").innerText(), "JPOS Studio · v" + version);
      await tap("#btn-open-help");
      await tap("#btn-close-help");
      assert.ok(await help.isHidden());
      assert.equal(await find("#mobile-bottom-bar").isVisible(), width <= 760);
      const handle = find(".workspace-splitter");
      assert.equal(await handle.isVisible(), width > 760);
      assert.ok(await find("#editor-pane").isVisible());
      assert.equal(await find("#preview-pane").isVisible(), width > 760);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (width <= 760) {
        await tap('[data-mobile-pane="preview"]');
        assert.ok(await find("#editor-pane").isHidden());
        assert.ok(await find("#preview-pane").isVisible());
        assert.equal(await find("#btn-quick-edit").getAttribute("aria-pressed"), "false");
        await page.waitForFunction(() => document.querySelector("#tab-sheet .proposal-sheet").style.transform);
        assert.ok(
          await find("#tab-sheet .proposal-sheet").evaluate((e) => e.getBoundingClientRect().right <= innerWidth),
        );
        await shot("preview");
        await tap('[data-mobile-pane="edit"]');
      } else {
        const editorWidth = () => find("#editor-pane").evaluate((e) => e.offsetWidth);
        const original = await editorWidth();
        const box = await handle.boundingBox();
        const x = Math.round(box.x + box.width / 2),
          y = Math.round(box.y + box.height / 2);
        if (touch) {
          const session = await context.newCDPSession(page);
          for (const [type, dx] of [
            ["touchStart", 0],
            ["touchMove", 60],
            ["touchEnd", 0],
          ])
            await session.send("Input.dispatchTouchEvent", {
              type,
              touchPoints: type === "touchEnd" ? [] : [{ x: x + dx, y }],
            });
        } else {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + 60, y, { steps: 6 });
          await page.mouse.up();
        }
        const changed = await editorWidth();
        assert.ok(changed > original + 45);
        await page.reload();
        await find("#tab-sheet .scb-name").waitFor();
        await find("#draft-recovery-banner").waitFor({ state: "visible" });
        await tap("#btn-restore-draft");
        assert.ok(Math.abs((await editorWidth()) - changed) < 2);
        if (touch) {
          await handle.tap();
          await handle.tap();
        } else await handle.dblclick();
        assert.equal(await editorWidth(), original);
        await tap("#more-menu summary");
        await tap("#btn-wide-preview");
        assert.ok(await handle.isHidden());
        await tap("#btn-split-preview");
        await tap("#more-menu summary");
        const footer = find("#editor-version-footer");
        await footer.scrollIntoViewIfNeeded();
        assert.ok((await footer.innerText()).includes("v" + version));
        await shot("footer");
        await find("#editor-pane").evaluate((e) => (e.scrollTop = 0));
        await tap("#tab-sheet .scb-name");
        assert.ok(await find("#quick-edit-popover").isHidden());
        await tap("#btn-quick-edit");
        const save = () => tap("#btn-qe-save");
        const edit = async (selector) => {
          await tap("#tab-sheet " + selector);
          const bounds = await find("#quick-edit-popover").boundingBox();
          assert.ok(
            bounds &&
              bounds.x >= 0 &&
              bounds.y >= 0 &&
              bounds.x + bounds.width <= width + 1 &&
              bounds.y + bounds.height <= height + 1,
          );
        };
        await edit(".opt-th-price");
        await shot("quick");
        await find("#qe-opt-lbl").fill("Updated option");
        await find("#qe-opt-mo").fill("350");
        await find("#qe-opt-rec").check();
        await save();
        assert.equal(await find('[data-opt="0"][data-key="label"]').inputValue(), "Updated option");
        assert.equal(await find('[data-opt="0"][data-key="monthly_myr"]').inputValue(), "350");
        assert.ok(await find('[data-rec="0"]').isChecked());
        await edit(".opt-th-yr");
        await find("#qe-opt-yr").fill("4012");
        await save();
        assert.equal(await find('[data-opt="0"][data-key="annual_myr"]').inputValue(), "4012");
        for (const [target, input] of [
          [".scb-name", "#f-client-name"],
          [".spb-title", "#f-plan-name"],
          [".sheet-takeaway-strip", "#f-advisor-note"],
        ]) {
          await edit(target);
          await find("#qe-in-val").fill("Updated");
          await save();
          assert.equal(await find(input).inputValue(), "Updated");
          assert.match(await find("#tab-sheet " + target).innerText(), /updated/i);
        }
        await find('[data-toggle-hide="0"]').evaluate((e) => e.click());
        await edit("tbody td[data-col-idx]");
        const row = await find("#tab-sheet tbody td[data-col-idx]").evaluate((e) => e.dataset.rowIdx);
        await find("#qe-in-val").fill("Adjusted");
        await save();
        assert.equal(await find('[data-mx-row="' + row + '"][data-mx-col="1"]').inputValue(), "Adjusted");
        await edit(".scb-name");
        await find("#qe-in-val").fill("Undo");
        await tap("#btn-qe-cancel");
        assert.equal(await find("#f-client-name").inputValue(), "Updated");
        await tap("#btn-present");
        await tap("#present-sheet-host .opt-th");
        assert.ok(await find("#present-daily").isVisible());
        assert.ok(await find("#quick-edit-popover").isHidden());
        await tap("#btn-present-exit");
        await page.emulateMedia({ media: "print" });
        assert.ok(await footer.isHidden());
        await find("#print-root .scb-name").evaluate((n) => n.click());
        assert.ok(await find("#quick-edit-popover").isHidden());
      }
      if (width === 1440) {
        for (const w of [760, 761, 1080]) {
          await page.emulateMedia({ media: "screen" });
          await page.setViewportSize({ width: w, height: 940 });
          assert.equal(await handle.isVisible(), w > 760);
          assert.equal(await find("#mobile-bottom-bar").isVisible(), w <= 760);
          if (w === 761) {
            for (const x of [0, w]) {
              // Separate deliberate drags from a double-tap reset.
              await page.waitForTimeout(350);
              const b = await handle.boundingBox();
              await page.mouse.move(b.x + 8, b.y + 80);
              await page.mouse.down();
              await page.mouse.move(x, b.y + 80, { steps: 4 });
              await page.mouse.up();
              const editor = await find("#editor-pane").boundingBox();
              assert.ok(x === 0 ? editor.width === 280 : Math.abs(editor.width - w * 0.62) < 1);
            }
            await page.reload();
            await find("#tab-sheet .scb-name").waitFor();
            assert.equal((await find("#editor-pane").boundingBox()).width, Math.round(w * 0.62));
            const sheet = find("#tab-sheet .proposal-sheet");
            const paneWidth = (await find("#tab-sheet-wrap").boundingBox()).width;
            assert.ok((await sheet.boundingBox()).width <= paneWidth);
            await tap('[data-orient="landscape"]');
            const fit = (await sheet.boundingBox()).width;
            assert.ok(fit > 0 && fit <= paneWidth);
            await tap("#btn-zoom-out");
            assert.ok((await sheet.boundingBox()).width < fit);
            await tap("#btn-zoom-reset");
            assert.equal((await sheet.boundingBox()).width, fit);
            await handle.dblclick();
          }
        }
      }
      assert.deepEqual(errors, []);
      console.log("Workspace passed", width, height);
    } finally {
      await context.close();
    }
  }
}
