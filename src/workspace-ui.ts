import type { ProposalState } from "./types";
import { editAmounts, editCell } from "./quote-edits";

const SPLITTER_KEY = "jpos_editor_ratio_v1";
const TUTORIAL_SEEN_KEY = "jpos_seen_tutorial_v1";

function escAttr(v: unknown): string {
  return String(v === null || v === undefined ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Pointer-event resizable splitter between .editor-pane and .preview-pane (>= 761px). */
export function initSplitter(onResize: () => void): void {
  const workspace = document.querySelector<HTMLElement>(".workspace");
  const splitter = document.getElementById("workspace-splitter");
  if (!workspace || !splitter) return;

  const applyRatio = (ratio: number | null) => {
    if (ratio === null || window.innerWidth <= 760) {
      workspace.style.removeProperty("--editor-col");
      return;
    }
    const rect = workspace.getBoundingClientRect();
    const usable = Math.max(400, rect.width - 24);
    const px = Math.round(Math.min(usable * 0.62, Math.max(280, usable * ratio)));
    workspace.style.setProperty("--editor-col", `${px}px`);
  };

  try {
    const saved = Number(localStorage.getItem(SPLITTER_KEY));
    if (Number.isFinite(saved) && saved >= 0.2 && saved <= 0.62) {
      applyRatio(saved);
    }
  } catch {
    // Ignore
  }

  let dragging = false;
  let lastTap = 0;

  const resetWidth = () => {
    workspace.style.removeProperty("--editor-col");
    try {
      localStorage.removeItem(SPLITTER_KEY);
    } catch {
      // Ignore
    }
    onResize();
  };

  splitter.addEventListener("dblclick", resetWidth);
  splitter.addEventListener("pointerdown", (e) => {
    if (window.innerWidth <= 760 || document.body.classList.contains("wide-preview")) return;
    const now = Date.now();
    if (now - lastTap < 320) {
      lastTap = 0;
      resetWidth();
      return;
    }
    lastTap = now;
    dragging = true;
    splitter.classList.add("dragging");
    document.body.classList.add("splitter-dragging");
    splitter.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  splitter.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const rect = workspace.getBoundingClientRect();
    const minPx = 280;
    const maxPx = Math.max(minPx, Math.round(rect.width * 0.62));
    const px = Math.round(Math.min(maxPx, Math.max(minPx, e.clientX - rect.left - 14)));
    workspace.style.setProperty("--editor-col", `${px}px`);
    const ratio = px / Math.max(1, rect.width - 24);
    try {
      localStorage.setItem(SPLITTER_KEY, ratio.toFixed(4));
    } catch {
      // Ignore
    }
    onResize();
  });

  const endDrag = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    splitter.classList.remove("dragging");
    document.body.classList.remove("splitter-dragging");
    if (splitter.hasPointerCapture(e.pointerId)) {
      splitter.releasePointerCapture(e.pointerId);
    }
    onResize();
  };

  splitter.addEventListener("pointerup", endDrag);
  splitter.addEventListener("pointercancel", endDrag);
}

/** First-Time Help & Quick Tour modal with 4 scannable tabs and 1-click Sample Quote. */
export function initHelpDialog(onLoadSample: () => void): void {
  const dialog = document.getElementById("help-dialog") as HTMLDialogElement | null;
  if (!dialog) return;

  const tabs = Array.from(dialog.querySelectorAll<HTMLButtonElement>(".help-tab"));
  const panels = Array.from(dialog.querySelectorAll<HTMLElement>(".help-panel"));

  const selectTab = (idx: number) => {
    tabs.forEach((b, i) => {
      b.classList.toggle("active", i === idx);
      b.setAttribute("aria-selected", i === idx ? "true" : "false");
    });
    panels.forEach((p, i) => p.classList.toggle("hidden", i !== idx));
  };

  tabs.forEach((b) => {
    b.addEventListener("click", () => selectTab(Number(b.dataset.helpTab || 0)));
  });

  const closeHelp = () => {
    try {
      localStorage.setItem(TUTORIAL_SEEN_KEY, "1");
    } catch {
      // Ignore
    }
    if (dialog.open) dialog.close();
  };

  document.getElementById("btn-open-help")?.addEventListener("click", () => {
    document.getElementById("more-menu")?.removeAttribute("open");
    selectTab(0);
    dialog.showModal();
  });
  document.getElementById("btn-close-help")?.addEventListener("click", closeHelp);
  document.getElementById("btn-close-help-x")?.addEventListener("click", closeHelp);
  dialog.addEventListener("cancel", () => {
    try {
      localStorage.setItem(TUTORIAL_SEEN_KEY, "1");
    } catch {
      // Ignore
    }
  });

  document.getElementById("btn-help-load-sample")?.addEventListener("click", () => {
    onLoadSample();
    closeHelp();
  });

  // First-time auto-open (skip if URL explicitly passes ?notour=1)
  const params = new URLSearchParams(window.location.search);
  const seen = (() => {
    try {
      return localStorage.getItem(TUTORIAL_SEEN_KEY) === "1";
    } catch {
      return true;
    }
  })();
  if (!seen && params.get("notour") !== "1") {
    selectTab(0);
    window.setTimeout(() => {
      if (!dialog.open) dialog.showModal();
    }, 180);
  }
}

/** Contextual Tap-to-Edit on #tab-sheet ONLY (never active in #present-overlay or #print-root). */
export function initQuickEdit(getState: () => ProposalState, onCommit: () => void): void {
  const toggleBtn = document.getElementById("btn-quick-edit") as HTMLButtonElement | null;
  const sheetHost = document.getElementById("tab-sheet");
  const popover = document.getElementById("quick-edit-popover");
  const titleEl = document.getElementById("qe-title");
  const bodyEl = document.getElementById("qe-body");
  const saveBtn = document.getElementById("btn-qe-save");
  const cancelBtn = document.getElementById("btn-qe-cancel");
  if (!toggleBtn || !sheetHost || !popover || !titleEl || !bodyEl || !saveBtn || !cancelBtn) return;

  let enabled = false;
  let commitFn: (() => void) | null = null;

  const closePopover = () => {
    popover.classList.add("hidden");
    bodyEl.innerHTML = "";
    commitFn = null;
  };

  const positionPopover = (anchor: HTMLElement) => {
    popover.classList.remove("hidden");
    const a = anchor.getBoundingClientRect();
    const p = popover.getBoundingClientRect();
    const pad = 12;
    let left = a.left + a.width / 2 - p.width / 2;
    left = Math.max(pad, Math.min(window.innerWidth - p.width - pad, left));
    let top = a.bottom + 8;
    if (top + p.height > window.innerHeight - pad) {
      top = Math.max(pad, a.top - p.height - 8);
    }
    popover.style.left = `${Math.round(left)}px`;
    popover.style.top = `${Math.round(top)}px`;
  };

  toggleBtn.addEventListener("click", () => {
    enabled = !enabled;
    toggleBtn.classList.toggle("active", enabled);
    toggleBtn.setAttribute("aria-pressed", enabled ? "true" : "false");
    sheetHost.classList.toggle("quick-edit-active", enabled);
    if (!enabled) closePopover();
  });

  cancelBtn.addEventListener("click", closePopover);
  saveBtn.addEventListener("click", () => {
    if (commitFn) {
      commitFn();
      onCommit();
    }
    closePopover();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !popover.classList.contains("hidden")) {
      closePopover();
    }
  });

  document.addEventListener("pointerdown", (e) => {
    if (popover.classList.contains("hidden")) return;
    const t = e.target as HTMLElement;
    if (!popover.contains(t) && !t.closest("#tab-sheet [data-qe]")) {
      closePopover();
    }
  });

  sheetHost.addEventListener("click", (e) => {
    if (!enabled) return;
    const target = (e.target as HTMLElement).closest<HTMLElement>("[data-qe]");
    if (!target || !sheetHost.contains(target)) return;
    // Strict guard: never activate inside Present Mode or Print root
    if (target.closest("#present-overlay") || target.closest("#print-root")) return;

    e.preventDefault();
    e.stopPropagation();

    const state = getState();
    const visibleIndices = state.options
      .map((o, idx) => (o.hidden ? -1 : idx))
      .filter((idx) => idx >= 0);
    const kind = target.dataset.qe;

    if (kind === "client_name") {
      titleEl.textContent = "Edit Client Name";
      bodyEl.innerHTML = `<label>Client Name<input type="text" id="qe-in-val" value="${escAttr(state.client_name || "")}" /></label>`;
      commitFn = () => {
        state.client_name = (document.getElementById("qe-in-val") as HTMLInputElement).value.trim();
      };
    } else if (kind === "plan_name") {
      titleEl.textContent = "Edit Plan Title";
      bodyEl.innerHTML = `<label>Plan Name<input type="text" id="qe-in-val" value="${escAttr(state.plan_name || "")}" /></label>`;
      commitFn = () => {
        state.plan_name = (document.getElementById("qe-in-val") as HTMLInputElement).value.trim();
      };
    } else if (kind === "advisor_note") {
      titleEl.textContent = "Edit Best Advice";
      bodyEl.innerHTML = `<label>Best Advice<textarea id="qe-in-val">${escAttr(state.advisor_note || "")}</textarea></label>`;
      commitFn = () => {
        state.advisor_note = (document.getElementById("qe-in-val") as HTMLTextAreaElement).value.trim();
      };
    } else if (kind === "option") {
      const visCol = Number(target.dataset.colIdx);
      const realCol = visibleIndices[visCol] ?? visCol;
      const opt = state.options[realCol];
      if (!opt) return;
      titleEl.textContent = `Edit ${opt.label || `Option ${realCol + 1}`}`;
      bodyEl.innerHTML = `
        <label>Column Label<input type="text" id="qe-opt-lbl" value="${escAttr(opt.label || "")}" /></label>
        <small>Check both amounts against MPOS. Each changes independently.</small>
        <label>Monthly (RM)<input type="number" step="0.01" id="qe-opt-mo" value="${escAttr(opt.monthly_myr ?? "")}" /></label>
        <label>Annual (RM)<input type="number" step="0.01" id="qe-opt-yr" value="${escAttr(opt.annual_myr ?? "")}" /></label>
        <label class="qe-check"><input type="checkbox" id="qe-opt-rec" ${opt.recommended ? "checked" : ""} /> Recommended Option</label>
      `;
      commitFn = () => {
        opt.label = (document.getElementById("qe-opt-lbl") as HTMLInputElement).value.trim() || opt.label;
        const moStr = (document.getElementById("qe-opt-mo") as HTMLInputElement).value;
        const yrStr = (document.getElementById("qe-opt-yr") as HTMLInputElement).value;
        editAmounts(state, realCol, { monthly_myr: moStr === "" ? "" : Number(moStr), annual_myr: yrStr === "" ? "" : Number(yrStr) });
        const rec = (document.getElementById("qe-opt-rec") as HTMLInputElement).checked;
        if (rec) state.options.forEach((o, i) => (o.recommended = i === realCol));
        else opt.recommended = false;
      };
    } else if (kind === "matrix_cell") {
      const rowIdx = Number(target.dataset.rowIdx);
      const visCol = Number(target.dataset.colIdx);
      const isMerged = target.dataset.merged === "1";
      const row = state.matrix_rows[rowIdx];
      if (!row) return;
      const realCol = visibleIndices[visCol] ?? visCol;
      const curVal = (row.values && row.values[realCol]) || "";
      titleEl.textContent = `Edit ${row.label || "Cell"}`;
      bodyEl.innerHTML = `<label>${escAttr(row.label || "Value")} (use new line for stacked text)<textarea id="qe-in-val">${escAttr(curVal)}</textarea></label>`;
      commitFn = () => {
        const nextVal = (document.getElementById("qe-in-val") as HTMLTextAreaElement).value;
        if (!Array.isArray(row.values)) row.values = [];
        if (isMerged) {
          visibleIndices.forEach((idx) => editCell(state, row, idx, nextVal));
        } else {
          editCell(state, row, realCol, nextVal);
        }
      };
    } else {
      return;
    }

    positionPopover(target);
    const firstInput = popover.querySelector<HTMLElement>("input, textarea");
    firstInput?.focus();
  });
}
