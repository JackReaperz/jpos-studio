import "./styles.css";
import Panzoom, { type PanzoomObject } from "@panzoom/panzoom";
import Sortable from "sortablejs";
import { JPOS_BRAND_ASSETS } from "./brand-assets";
import { buildDocxUint8Array, downloadDocx } from "./docx-exporter";
import {
  buildCashValueRowsForYears,
  buildComparisonMatrix,
  mergeParsedFiles,
  parsePdfArrayBuffer,
} from "./mpos-parser";
import {
  autoFitSheet,
  buildNanoBananaPrompt,
  buildSummarySheetHtml,
  buildWhatsAppPitches,
  exportPdf,
  exportPosterPng,
  getTerminology,
  preparePrintRoot,
  renderPosterCanvas,
} from "./proposal-renderer";
import {
  deleteQuoteFromLibrary,
  listSavedQuotes,
  loadActiveState,
  saveActiveState,
  saveQuoteToLibrary,
} from "./storage";
import type { DocLang, Orientation, ParsedQuotation, PlanThemeId, ProductLine, ProposalState } from "./types";

declare global {
  interface Window {
    __JPOS_ERRORS__: string[];
  }
}

window.__JPOS_ERRORS__ = [];
window.addEventListener("error", (e) => window.__JPOS_ERRORS__.push(String(e.message || e)));
window.addEventListener("unhandledrejection", (e) => window.__JPOS_ERRORS__.push(String(e.reason || e)));

const SAMPLE_STATE: ProposalState = {
  orientation: "portrait",
  client_name: "Pei",
  age: 31,
  gender: "Female",
  smoker: "No",
  occupation_class: "Class 1",
  product_line: "takaful",
  plan_name: "i-Great Evo",
  plan_theme: "auto",
  plan_type_label: "Term Takaful PIA",
  payment_term: "Regular Monthly",
  coverage_term: "At Age 80 (Auto-Extend to 100)",
  illustration_date: "2026-08-30",
  meeting_slot_en: "our chat tomorrow",
  meeting_slot_bm: "sesi kita esok",
  advisor_note:
    "Option B balances RM350k Death/TPD + 50 Critical Illness + Early CI + Waiver at comfortable monthly cashflow.",
  campaign_banner: "",
  campaign_banner_bm: "",
  show_branding: true,
  show_pillars: true,
  agency_phone: JPOS_BRAND_ASSETS.defaultAgencyPhone,
  agency_address: JPOS_BRAND_ASSETS.defaultAgencyAddress,
  show_cash_value: true,
  cash_value_years: "10, 20, 30",
  custom_fields: [{ label: "Early CI Cap", value: "Severity 25% up to RM50,000 | Severity 50% up to RM100,000" }],
  options: [
    {
      label: "Option A - Core",
      plan_name: "i-Great Evo",
      sum_covered_myr: 250000,
      monthly_myr: 315.85,
      annual_myr: 3790.2,
      coverage_term: "To Age 80 (Extend to 100)",
      recommended: false,
      highlights: ["RM250k Death/TPD", "RM250k CI + Early CI", "No Waiver of Contribution"],
      all_cash_values: [
        { year: 5, age: 36, total_paid_myr: 18951, low_scenario_myr: 8000, high_scenario_myr: 8855 },
        { year: 10, age: 41, total_paid_myr: 37902, low_scenario_myr: 21000, high_scenario_myr: 23804 },
        { year: 15, age: 46, total_paid_myr: 56853, low_scenario_myr: 34000, high_scenario_myr: 39120 },
        { year: 20, age: 51, total_paid_myr: 75804, low_scenario_myr: 49000, high_scenario_myr: 56753 },
        { year: 25, age: 56, total_paid_myr: 94755, low_scenario_myr: 64000, high_scenario_myr: 74500 },
        { year: 30, age: 61, total_paid_myr: 113706, low_scenario_myr: 79000, high_scenario_myr: 92352 },
      ],
    },
    {
      label: "Option B - Balanced",
      plan_name: "i-Great Evo",
      sum_covered_myr: 350000,
      monthly_myr: 442.2,
      annual_myr: 5306.4,
      coverage_term: "To Age 80 (Extend to 100)",
      recommended: true,
      highlights: ["RM350k Death/TPD", "RM350k CI + Early CI", "Waiver Included"],
      all_cash_values: [
        { year: 5, age: 36, total_paid_myr: 26532, low_scenario_myr: 11200, high_scenario_myr: 12397 },
        { year: 10, age: 41, total_paid_myr: 53064, low_scenario_myr: 29500, high_scenario_myr: 33333 },
        { year: 15, age: 46, total_paid_myr: 79596, low_scenario_myr: 48000, high_scenario_myr: 54800 },
        { year: 20, age: 51, total_paid_myr: 106128, low_scenario_myr: 69000, high_scenario_myr: 79479 },
        { year: 25, age: 56, total_paid_myr: 132660, low_scenario_myr: 90000, high_scenario_myr: 104300 },
        { year: 30, age: 61, total_paid_myr: 159192, low_scenario_myr: 111000, high_scenario_myr: 129361 },
      ],
    },
    {
      label: "Option C - Max Shield",
      plan_name: "i-Great Evo",
      sum_covered_myr: 500000,
      monthly_myr: 631.7,
      annual_myr: 7580.4,
      coverage_term: "To Age 80 (Extend to 100)",
      recommended: false,
      highlights: ["RM500k Death/TPD", "RM500k CI + Early CI", "Waiver Included"],
      all_cash_values: [
        { year: 5, age: 36, total_paid_myr: 37902, low_scenario_myr: 16000, high_scenario_myr: 17710 },
        { year: 10, age: 41, total_paid_myr: 75804, low_scenario_myr: 42000, high_scenario_myr: 47624 },
        { year: 15, age: 46, total_paid_myr: 113706, low_scenario_myr: 68000, high_scenario_myr: 78280 },
        { year: 20, age: 51, total_paid_myr: 151608, low_scenario_myr: 98000, high_scenario_myr: 113561 },
        { year: 25, age: 56, total_paid_myr: 189510, low_scenario_myr: 128000, high_scenario_myr: 149100 },
        { year: 30, age: 61, total_paid_myr: 227412, low_scenario_myr: 158000, high_scenario_myr: 184861 },
      ],
    },
  ],
  matrix_rows: [
    { section: "Plan Overview", label: "Plan Maturity / Term", values: ["Age 80 (Auto-Extend 100)", "Age 80 (Auto-Extend 100)", "Age 80 (Auto-Extend 100)"] },
    { section: "Protection & Benefits", label: "Death / Total Permanent Disability", values: ["RM250,000", "RM350,000", "RM500,000"] },
    { section: "Protection & Benefits", label: "Critical Illness (50 Illnesses)", values: ["RM250,000", "RM350,000", "RM500,000"] },
    { section: "Protection & Benefits", label: "Early Lifetime CI (45 Illnesses)", values: ["RM250,000", "RM350,000", "RM500,000"] },
    { section: "Protection & Benefits", label: "Waiver of Contribution (CI / TPD)", values: ["", "Included", "Included"] },
    { section: "Protection & Benefits", label: "Khairat Kematian / Death Benefit", values: ["RM2,000", "RM2,000", "RM2,000"] },
    { section: "Projected Cash Value @ 5% p.a. (Non-Guaranteed)", label: "Year 10 Cash Value", values: ["RM23,804", "RM33,333", "RM47,624"] },
    { section: "Projected Cash Value @ 5% p.a. (Non-Guaranteed)", label: "Year 20 Cash Value", values: ["RM56,753", "RM79,479", "RM113,561"] },
    { section: "Projected Cash Value @ 5% p.a. (Non-Guaranteed)", label: "Year 30 Cash Value", values: ["RM92,352", "RM129,361", "RM184,861"] },
  ],
};

let state: ProposalState = structuredClone(SAMPLE_STATE);
let activeTab: "sheet" | "poster" | "pitch" = "sheet";
let previewZoomMode: "width" | "page" = "width";
let manualZoomMultiplier = 1.0;
let uploadMode: "replace" | "append" = "replace";
let loadedParsedQuotes: ParsedQuotation[] = [];
let spotlightColIdx: number | null = null;
let presentPanzoom: PanzoomObject | null = null;
let autoSaveTimer: number | null = null;

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

function escAttr(v: unknown): string {
  return String(v === null || v === undefined ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
const escHtml = escAttr;

function scheduleAutoSave(): void {
  if (autoSaveTimer !== null) window.clearTimeout(autoSaveTimer);
  autoSaveTimer = window.setTimeout(() => {
    saveActiveState(state).catch(() => {});
  }, 400);
}

function setTheme(mode: string): void {
  const isLight = mode === "light";
  document.documentElement.setAttribute("data-theme", isLight ? "light" : "dark");
  el("btn-dark").classList.toggle("active", !isLight);
  el("btn-light").classList.toggle("active", isLight);
  localStorage.setItem("jay_studio_theme", mode);
}

function renderParseWarnings(): void {
  const box = el("parse-warnings");
  const list = state.parse_warnings || [];
  if (list.length === 0) {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = list.map((w) => `<div>&#9888; ${escHtml(w)}</div>`).join("");
}

function syncInputsFromState(): void {
  el<HTMLSelectElement>("f-product-line").value = state.product_line || "takaful";
  el<HTMLInputElement>("f-plan-name").value = state.plan_name || "";
  el<HTMLSelectElement>("f-plan-theme").value = state.plan_theme || "auto";
  el<HTMLInputElement>("f-client-name").value = state.client_name || "";
  el<HTMLInputElement>("f-age").value = String(state.age ?? "");
  el<HTMLInputElement>("f-gender").value = state.gender || "";
  const rawSmoker = String(state.smoker || "").trim();
  el<HTMLSelectElement>("f-smoker").value = /^(?:yes|smoker|ya|perokok|true)$/i.test(rawSmoker)
    ? "Yes"
    : /^(?:no|non[-\s]?smoker|tidak|bukan\s*perokok|false)$/i.test(rawSmoker)
      ? "No"
      : "";
  el<HTMLInputElement>("f-occ").value = state.occupation_class || "";
  el<HTMLInputElement>("f-pay-term").value = state.payment_term || "";
  el<HTMLInputElement>("f-cov-term").value = state.coverage_term || "";
  el<HTMLInputElement>("f-date").value = state.illustration_date || "";
  el<HTMLInputElement>("f-slot-en").value = state.meeting_slot_en || "";
  el<HTMLInputElement>("f-slot-bm").value = state.meeting_slot_bm || "";
  el<HTMLTextAreaElement>("f-advisor-note").value = state.advisor_note || "";
  el<HTMLInputElement>("f-campaign-en").value = state.campaign_banner || "";
  el<HTMLInputElement>("f-campaign-bm").value = state.campaign_banner_bm || "";
  el<HTMLInputElement>("f-show-branding").checked = state.show_branding !== false;
  el<HTMLInputElement>("f-show-pillars").checked = state.show_pillars !== false;
  el<HTMLInputElement>("f-advisor-name").value = state.advisor_name || localStorage.getItem("jpos_advisor_name") || "Jay";
  el<HTMLInputElement>("f-agency-phone").value =
    state.agency_phone || localStorage.getItem("jpos_agency_phone") || JPOS_BRAND_ASSETS.defaultAgencyPhone;
  el<HTMLInputElement>("f-agency-address").value =
    state.agency_address || localStorage.getItem("jpos_agency_address") || JPOS_BRAND_ASSETS.defaultAgencyAddress;

  document.body.classList.toggle("orient-landscape", state.orientation === "landscape");
  document.querySelectorAll<HTMLButtonElement>("[data-orient]").forEach((b) => {
    b.classList.toggle("active", b.dataset.orient === (state.orientation || "portrait"));
  });
  const cleanLang: DocLang = String(state.doc_lang || "en").toLowerCase() === "bm" ? "bm" : "en";
  state.doc_lang = cleanLang;
  document.querySelectorAll<HTMLButtonElement>("[data-lang-opt]").forEach((b) => {
    b.classList.toggle("active", b.dataset.langOpt === cleanLang);
  });

  renderParseWarnings();
  renderOptionsEditor();
  renderMatrixEditor();
  renderCustomFieldsEditor();
  renderPreview();
}

function renderOptionsEditor(): void {
  const container = el("options-list");
  container.innerHTML = "";
  (state.options || []).forEach((opt, idx) => {
    const row = document.createElement("div");
    row.className = `opt-row-box ${opt.recommended ? "is-rec" : ""} ${opt.hidden ? "is-hidden-col" : ""}`;
    row.innerHTML = `
      <div class="opt-row-head">
        <div style="display:flex; align-items:center; gap:6px;">
          <span class="opt-drag-handle mx-drag-handle" title="Drag to reorder column">&#8942;&#8942;</span>
          <strong style="font-size:12px;">Column ${idx + 1}${opt.plan_name ? ` (${escHtml(opt.plan_name)})` : ""}</strong>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <button type="button" class="btn btn-sm" data-toggle-hide="${idx}" title="Show or hide this column live without deleting">${opt.hidden ? "Show" : "Hide"}</button>
          <label style="font-size:11.5px; cursor:pointer; display:flex; align-items:center; gap:4px;">
            <input type="radio" name="rec-opt" ${opt.recommended ? "checked" : ""} data-rec="${idx}" /> Rec
          </label>
          <button type="button" class="btn btn-sm btn-danger" data-del-opt="${idx}">x</button>
        </div>
      </div>
      <div class="opt-mini-grid">
        <div class="field"><label>Label</label><input type="text" data-opt="${idx}" data-key="label" value="${escAttr(opt.label || "")}" /></div>
        <div class="field"><label>Monthly (RM)</label><input type="number" step="0.01" data-opt="${idx}" data-key="monthly_myr" value="${opt.monthly_myr ?? ""}" /></div>
        <div class="field"><label>Annual (RM)</label><input type="number" step="0.01" data-opt="${idx}" data-key="annual_myr" value="${opt.annual_myr ?? ""}" /></div>
        <div class="field"><label>Cover (RM)</label><input type="number" step="1000" data-opt="${idx}" data-key="sum_covered_myr" value="${opt.sum_covered_myr ?? ""}" /></div>
      </div>`;
    container.appendChild(row);
  });
}

Sortable.create(el("options-list"), {
  handle: ".opt-drag-handle",
  animation: 150,
  ghostClass: "mx-card-ghost",
  onEnd(evt) {
    const oldIdx = evt.oldIndex;
    const newIdx = evt.newIndex;
    if (oldIdx === undefined || newIdx === undefined || oldIdx === newIdx) return;
    const [movedOpt] = state.options.splice(oldIdx, 1);
    if (!movedOpt) return;
    state.options.splice(newIdx, 0, movedOpt);
    (state.matrix_rows || []).forEach((row) => {
      if (!Array.isArray(row.values)) return;
      while (row.values.length < state.options.length) row.values.push("");
      const [movedVal] = row.values.splice(oldIdx, 1);
      row.values.splice(newIdx, 0, movedVal ?? "");
    });
    renderOptionsEditor();
    renderMatrixEditor();
    renderPreview();
  },
});

function renderMatrixEditor(): void {
  const opts = (state.options || []).slice(0, 5);
  const list = el("matrix-edit-list");
  list.innerHTML = "";
  const cvInput = el<HTMLInputElement>("f-cv-years");
  if (cvInput) cvInput.value = state.cash_value_years || "10, 20, 30";
  (state.matrix_rows || []).forEach((row, rIdx) => {
    const card = document.createElement("div");
    card.className = "mx-card";
    const isWaiverRow = /waiver|pengecualian|provider/i.test(String(row.label || ""));
    const isDedRow = /deductible|deduktibel|co-?takaful/i.test(String(row.label || ""));
    const valBoxes = opts
      .map((o, cIdx) => {
        const v = (row.values && row.values[cIdx]) || "";
        const lbl = escHtml((o.label || `Option ${cIdx + 1}`).split(" - ")[0]);
        let quickPills = "";
        if (isWaiverRow) {
          const waiverRider = (o.riders || []).find((r) => /\bt\s*p(?:ci|p)\b|\bil\s*pdd\b|provider|waiver|payor/i.test(String(r.name || "")));
          const amtBtn =
            waiverRider && Number(waiverRider.sum_covered_myr) > 0
              ? `<button type="button" class="mx-pill-btn" data-mx-quick="${rIdx}:${cIdx}" data-val="RM${Number(waiverRider.sum_covered_myr).toLocaleString("en-MY")}/yr">RM Amt</button>`
              : "";
          quickPills = `<div class="mx-quick-pills">
            <button type="button" class="mx-pill-btn" data-mx-quick="${rIdx}:${cIdx}" data-val="Included">Included</button>
            <button type="button" class="mx-pill-btn" data-mx-quick="${rIdx}:${cIdx}" data-val="">Not Inc.</button>
            <button type="button" class="mx-pill-btn" data-mx-quick="${rIdx}:${cIdx}" data-val="N/A">N/A</button>
            ${amtBtn}
          </div>`;
        }
        return `<div class="mx-val-box">
          <span class="mx-val-lbl">${lbl}</span>
          <input type="text" class="mx-val-input" ${isDedRow ? 'list="mx-deductible-list"' : ""} placeholder="${isDedRow ? "e.g. RM500 / Certificate Year" : "Not Included"}" data-mx-row="${rIdx}" data-mx-col="${cIdx}" value="${escAttr(v.replace(/\n/g, " | "))}" />
          ${quickPills}
        </div>`;
      })
      .join("");
    card.innerHTML = `
      <div class="mx-card-top">
        <span class="mx-drag-handle" title="Drag to reorder row">&#8942;&#8942;</span>
        <input type="text" class="mx-sec-input" list="mx-section-list" placeholder="Section" data-mx-row="${rIdx}" data-mx-key="section" value="${escAttr(row.section || "Protection & Benefits")}" />
        <input type="text" class="mx-benefit-input" placeholder="Benefit / Feature Name" data-mx-row="${rIdx}" data-mx-key="label" value="${escAttr(row.label.replace(/\n/g, " ") || "")}" />
        <button type="button" class="btn btn-sm btn-danger" data-del-mx="${rIdx}" title="Remove row">x</button>
      </div>
      <div class="mx-card-vals">${valBoxes}</div>`;
    list.appendChild(card);
  });
}

Sortable.create(el("matrix-edit-list"), {
  handle: ".mx-drag-handle",
  animation: 150,
  ghostClass: "mx-card-ghost",
  onEnd(evt) {
    const oldIdx = evt.oldIndex;
    const newIdx = evt.newIndex;
    if (oldIdx === undefined || newIdx === undefined || oldIdx === newIdx) return;
    const [moved] = state.matrix_rows.splice(oldIdx, 1);
    if (!moved) return;
    state.matrix_rows.splice(newIdx, 0, moved);
    renderMatrixEditor();
    renderPreview();
  },
});

function renderCustomFieldsEditor(): void {
  const box = el("custom-fields-list");
  box.innerHTML = "";
  (state.custom_fields || []).forEach((cf, idx) => {
    const r = document.createElement("div");
    r.style.cssText = "display:grid; grid-template-columns:150px 1fr 32px; gap:6px;";
    r.innerHTML = `
      <input type="text" placeholder="Label" data-cf="${idx}" data-key="label" value="${escAttr(cf.label || "")}" style="background:var(--surface-solid); border:1px solid var(--hairline-strong); border-radius:6px; padding:6px 8px; font-size:12px;" />
      <input type="text" placeholder="Value" data-cf="${idx}" data-key="value" value="${escAttr(cf.value || "")}" style="background:var(--surface-solid); border:1px solid var(--hairline-strong); border-radius:6px; padding:6px 8px; font-size:12px;" />
      <button type="button" class="btn btn-sm btn-danger" data-del-cf="${idx}">x</button>`;
    box.appendChild(r);
  });
}

function scaleSheetToViewport(): void {
  const vp = el("tab-sheet-wrap");
  const box = el("tab-sheet");
  const sheet = box.querySelector<HTMLElement>(".proposal-sheet");
  if (!vp || !sheet || vp.clientWidth === 0) return;
  sheet.style.transform = "";
  autoFitSheet(sheet);
  const availW = Math.max(300, vp.clientWidth - 48);
  const availH = Math.max(380, vp.clientHeight - 36);
  const rawW = state.orientation === "landscape" ? 1123 : 794;
  const rawH = state.orientation === "landscape" ? 794 : 1123;
  const scaleW = availW / rawW;
  const scaleH = availH / rawH;
  const baseZoom = previewZoomMode === "page" ? Math.min(scaleW, scaleH) : scaleW;
  const zoom = Math.min(2.0, Math.max(0.32, Math.round(baseZoom * manualZoomMultiplier * 1000) / 1000));
  box.style.transform = "";
  box.style.width = `${Math.ceil(rawW * zoom) + 2}px`;
  box.style.height = `${Math.ceil(rawH * zoom) + 2}px`;
  sheet.style.transformOrigin = "top left";
  sheet.style.transform = `scale(${zoom})`;
  el("btn-zoom-reset").textContent = `${Math.round(manualZoomMultiplier * 100)}%`;
}

function renderPresentSheet(): void {
  const overlay = el("present-overlay");
  if (overlay.classList.contains("hidden")) return;
  const host = el("present-sheet-host");
  host.innerHTML = buildSummarySheetHtml(state, spotlightColIdx);
  const sheet = host.querySelector<HTMLElement>(".proposal-sheet");
  if (sheet) {
    autoFitSheet(sheet);
    const rawW = state.orientation === "landscape" ? 1123 : 794;
    const rawH = state.orientation === "landscape" ? 794 : 1123;
    const fitScale = Math.min((window.innerWidth - 32) / rawW, (window.innerHeight - 92) / rawH, 1.15);
    if (presentPanzoom) presentPanzoom.destroy();
    presentPanzoom = Panzoom(host, {
      maxScale: 3.2,
      minScale: 0.35,
      startScale: Math.max(0.35, Math.round(fitScale * 1000) / 1000),
      step: 0.2,
    });
  }
}

function openPresentMode(): void {
  el("more-menu").removeAttribute("open");
  spotlightColIdx = null;
  const overlay = el("present-overlay");
  overlay.classList.remove("hidden");
  renderPresentSheet();
  if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
}

function closePresentMode(): void {
  const overlay = el("present-overlay");
  overlay.classList.add("hidden");
  spotlightColIdx = null;
  if (presentPanzoom) {
    presentPanzoom.destroy();
    presentPanzoom = null;
  }
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
}

function renderPreview(): void {
  const terms = getTerminology(state.product_line);
  el("line-pill").textContent = terms.operator;

  el("tab-sheet").innerHTML = buildSummarySheetHtml(state);
  scaleSheetToViewport();
  preparePrintRoot(state);
  renderPresentSheet();

  el<HTMLTextAreaElement>("nb-prompt-textarea").value = buildNanoBananaPrompt(state);
  renderPosterCanvas(el<HTMLCanvasElement>("poster-canvas"), state);

  const pitches = buildWhatsAppPitches(state);
  el("pitch-en-pre").textContent = pitches.en;
  el("pitch-bm-pre").textContent = pitches.bm;

  scheduleAutoSave();
}

async function handleFiles(fileList: FileList | null): Promise<void> {
  const files = Array.from(fileList || []).filter((f) => f.name.toLowerCase().endsWith(".pdf")).slice(0, 5);
  if (!files.length) return;
  el("decode-status").textContent = `Decoding ${files.length} MPOS PDF(s) with PDF Oxide WASM...`;

  const parsed: ParsedQuotation[] = [];
  for (const f of files) {
    try {
      const buf = await f.arrayBuffer();
      parsed.push(await parsePdfArrayBuffer(buf, f.name));
    } catch (err) {
      el("decode-status").textContent = `Error reading ${f.name}: ${err instanceof Error ? err.message : String(err)}`;
    }
  }
  if (parsed.length > 0) {
    if (uploadMode === "append" && loadedParsedQuotes.length > 0) {
      loadedParsedQuotes = [...loadedParsedQuotes, ...parsed].slice(0, 5);
    } else {
      loadedParsedQuotes = parsed;
    }
    el("file-chips").innerHTML = loadedParsedQuotes.map((p) => `<span class="file-chip">${escHtml(p.filename)}</span>`).join("");

    const merged = mergeParsedFiles(loadedParsedQuotes);
    if (merged) {
      merged.orientation = state.orientation || "portrait";
      merged.doc_lang = state.doc_lang || "en";
      merged.show_branding = state.show_branding !== false;
      merged.show_pillars = state.show_pillars !== false;
      merged.advisor_name = state.advisor_name || localStorage.getItem("jpos_advisor_name") || "Jay";
      merged.agency_phone = state.agency_phone;
      merged.agency_address = state.agency_address;
      merged.custom_ge_logo = state.custom_ge_logo;
      merged.custom_il_logo = state.custom_il_logo;
      state = merged;
      el("raw-preview-text").textContent = state.raw_preview || "";
      el("raw-drawer").classList.remove("hidden");
      el("decode-status").textContent = `Decoded ${loadedParsedQuotes.length} MPOS PDF(s) via PDF Oxide into ${state.is_multi_plan ? "multi-plan comparison" : "unified matrix"}.`;
      syncInputsFromState();
    }
  }
}

// Upload & Mode Controls
const dz = el("dropzone");
dz.addEventListener("click", () => el("pdf-input").click());
dz.addEventListener("dragover", (e) => {
  e.preventDefault();
  dz.classList.add("drag-over");
});
dz.addEventListener("dragleave", () => dz.classList.remove("drag-over"));
dz.addEventListener("drop", (e) => {
  e.preventDefault();
  dz.classList.remove("drag-over");
  handleFiles(e.dataTransfer ? e.dataTransfer.files : null);
});
el<HTMLInputElement>("pdf-input").addEventListener("change", async (e) => {
  const input = e.target as HTMLInputElement;
  await handleFiles(input.files);
  input.value = "";
});
document.querySelectorAll<HTMLButtonElement>("[data-upload-mode]").forEach((btn) => {
  btn.addEventListener("click", () => {
    uploadMode = btn.dataset.uploadMode === "append" ? "append" : "replace";
    document.querySelectorAll<HTMLButtonElement>("[data-upload-mode]").forEach((b) =>
      b.classList.toggle("active", b.dataset.uploadMode === uploadMode)
    );
  });
});
el("btn-clear-pdfs").addEventListener("click", () => {
  loadedParsedQuotes = [];
  el<HTMLInputElement>("pdf-input").value = "";
  el("file-chips").innerHTML = "";
  el("parse-warnings").innerHTML = "";
  el("raw-drawer").classList.add("hidden");
  el("decode-status").textContent = "Cleared.";
});

// Step Jump Pills
document.querySelectorAll<HTMLButtonElement>("[data-jump]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const targetId = btn.dataset.jump;
    if (!targetId) return;
    const stepEl = el<HTMLDetailsElement>(targetId);
    if (stepEl) {
      stepEl.open = true;
      stepEl.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
});

// Field Bindings
const fieldMap: Array<[string, keyof ProposalState]> = [
  ["f-product-line", "product_line"],
  ["f-plan-name", "plan_name"],
  ["f-plan-theme", "plan_theme"],
  ["f-client-name", "client_name"],
  ["f-age", "age"],
  ["f-gender", "gender"],
  ["f-smoker", "smoker"],
  ["f-occ", "occupation_class"],
  ["f-pay-term", "payment_term"],
  ["f-cov-term", "coverage_term"],
  ["f-date", "illustration_date"],
  ["f-slot-en", "meeting_slot_en"],
  ["f-slot-bm", "meeting_slot_bm"],
  ["f-advisor-note", "advisor_note"],
  ["f-campaign-en", "campaign_banner"],
  ["f-campaign-bm", "campaign_banner_bm"],
  ["f-advisor-name", "advisor_name"],
  ["f-agency-phone", "agency_phone"],
  ["f-agency-address", "agency_address"],
];

fieldMap.forEach(([id, key]) => {
  const node = el<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(id);
  node.addEventListener("input", () => {
    const val = node.value;
    if (key === "age") {
      state.age = val === "" ? "" : Number(val);
    } else if (key === "product_line") {
      state.product_line = val as ProductLine;
    } else if (key === "plan_theme") {
      state.plan_theme = val as PlanThemeId;
      state.is_multi_plan = val === "multi";
    } else {
      (state as unknown as Record<string, string>)[key] = val;
    }
    if (key === "advisor_name") localStorage.setItem("jpos_advisor_name", val);
    if (key === "agency_phone") localStorage.setItem("jpos_agency_phone", val);
    if (key === "agency_address") localStorage.setItem("jpos_agency_address", val);
    renderPreview();
  });
});

el<HTMLInputElement>("f-show-branding").addEventListener("change", () => {
  state.show_branding = el<HTMLInputElement>("f-show-branding").checked;
  renderPreview();
});
el<HTMLInputElement>("f-show-pillars").addEventListener("change", () => {
  state.show_pillars = el<HTMLInputElement>("f-show-pillars").checked;
  renderPreview();
});

function bindLogoSwap(inputId: string, stateKey: "custom_ge_logo" | "custom_il_logo"): void {
  el<HTMLInputElement>(inputId).addEventListener("change", (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files && input.files[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      state[stateKey] = String(reader.result || "");
      renderPreview();
    };
    reader.readAsDataURL(f);
  });
}
bindLogoSwap("f-swap-ge-logo", "custom_ge_logo");
bindLogoSwap("f-swap-il-logo", "custom_il_logo");

const CONCEPT_FRAMES: Record<string, { en: string; bm: string }> = {
  circle_of_life: {
    en: "Circle of Life: Everything you work hard for depends on one engine, your income. Protecting that income keeps your commitments, lifestyle, and family plans steady even if health stops you from working.",
    bm: "Circle of Life: Segala komitmen dan impian keluarga bergantung pada satu enjin utama iaitu pendapatan anda. Perlindungan ini memastikan aliran kewangan terus stabil walaupun kesihatan terjejas.",
  },
  med_protect: {
    en: "Medical Protection: A medical card is not only about paying hospital bills, it keeps your hard-earned savings intact when unexpected medical costs hit (terms and waiting periods follow official PDS).",
    bm: "Perlindungan Perubatan: Kad perubatan bukan sekadar membayar bil hospital, ia melindungi simpanan anda daripada habis apabila kos rawatan tidak dijangka berlaku (tertakluk kepada PDS rasmi).",
  },
  emergency_vs_takaful: {
    en: "Emergency Fund vs Takaful: Savings and protection have different jobs. Your emergency fund handles short-term hiccups; Takaful absorbs major medical or critical illness shocks so years of savings stay untouched.",
    bm: "Dana Kecemasan vs Takaful: Simpanan dan perlindungan mempunyai peranan berbeza. Dana kecemasan untuk keperluan segera, manakala Takaful menanggung risiko besar agar simpanan bertahun tidak terusik.",
  },
  debt_cancel: {
    en: "Debt Cancellation: Having debt is normal for working adults. The real question is what happens to those loans and monthly commitments if income stops. This plan creates instant funds so your family keeps the assets, not the debt.",
    bm: "Pelupusan Hutang (Debt Cancellation): Mempunyai komitmen adalah perkara biasa. Persoalannya siapa yang menanggung bayaran bulanan jika pendapatan terhenti. Pelan ini menyediakan dana segera supaya keluarga mewarisi aset, bukan hutang.",
  },
  fathers_concept: {
    en: "Father's Concept (Income Protection): A medical card pays the hospital, not household bills. Protecting 5 to 10 years of income makes sure the monthly paycheck keeps arriving for the people counting on you.",
    bm: "Konsep Perlindungan Pendapatan: Kad perubatan membayar pihak hospital, bukan bil rumah dan belanja dapur. Perlindungan pendapatan 5 hingga 10 tahun memastikan keluarga terus terjaga.",
  },
  life_four_needs: {
    en: "L.I.F.E. Four Needs: Structured protection covering Liabilities (debts), Income replacement, Final expenses, and Education funding so no major gap is left behind.",
    bm: "Konsep L.I.F.E.: Perlindungan menyeluruh yang merangkumi Liabiliti (hutang), Penggantian Pendapatan, Kos Akhir, dan Dana Pendidikan anak-anak.",
  },
  roots_trees: {
    en: "Roots & Trees (Wealth Building & Retirement): While you are working, you build the tree. Later in life, the tree provides shade and stability. Projected cash values are non-guaranteed and follow official PDS.",
    bm: "Roots & Trees (Pembinaan Aset & Persaraan): Semasa bekerja, kita membina pokok. Di usia persaraan, pokok itu memberi teduhan kewangan. Nilai tunai unjuran adalah tidak dijamin dan tertakluk kepada PDS rasmi.",
  },
  flow_of_water: {
    en: "Flow of Water (Wealth Distribution & Hibah): Having assets and having fast cash available when family needs it are two different things. Hibah provides immediate liquidity straight to beneficiaries without estate delays.",
    bm: "Flow of Water (Agihan Harta & Hibah): Mempunyai aset dan mempunyai tunai segera adalah dua perkara berbeza. Hibah memberi kecairan tunai terus kepada penerima tanpa menunggu proses pembahagian harta pusaka yang panjang.",
  },
  education_fund: {
    en: "Education Funding: Sets aside a disciplined path for your child's tertiary education while protecting the plan with waiver benefits so their studies stay on track no matter what happens.",
    bm: "Dana Pendidikan: Membina tabung pendidikan anak secara berdisiplin dengan perlindungan pengecualian caruman agar masa depan pelajaran mereka kekal terjamin.",
  },
  co_medical: {
    en: "Company Medical Layer 2: Keep your employer card as Layer 1 and pair a personal RM3k/RM20k deductible backup (which auto-drops at age 60) so coverage stays with you if you change jobs or retire.",
    bm: "Sandaran Perubatan Syarikat (Lapisan Kedua): Kekalkan kad syarikat sebagai lapisan pertama dan miliki kad peribadi berdeduktibel (turun automatik pada umur 60) supaya perlindungan kekal milik anda.",
  },
  biz_owner: {
    en: "Business & Income Engine: Without employer sick leave or group cover, personal CI cash plus medical protection shields both household commitments and business cashflow.",
    bm: "Pemilik Perniagaan: Tanpa cuti sakit bergaji atau kad syarikat, perlindungan penyakit kritikal dan perubatan peribadi melindungi aliran tunai rumah serta perniagaan.",
  },
  majestik: {
    en: "Disciplined Goal Saver (i-Great Majestik): Fixed contribution term with Guaranteed Issuance Offer (GIO) and yearly boosters when paid on time (subject to terms in PDS).",
    bm: "Simpanan Matlamat Berdisiplin (i-Great Majestik): Tempoh sumbangan tetap dengan Tawaran Pengeluaran Terjamin (GIO) serta penggalak tahunan mengikut terma PDS.",
  },
};

el<HTMLSelectElement>("f-concept-frame").addEventListener("change", () => {
  const k = el<HTMLSelectElement>("f-concept-frame").value;
  if (k && CONCEPT_FRAMES[k]) {
    const isBm = String(state.doc_lang || "en").toLowerCase() === "bm";
    state.advisor_note = isBm ? CONCEPT_FRAMES[k].bm : CONCEPT_FRAMES[k].en;
    el<HTMLTextAreaElement>("f-advisor-note").value = state.advisor_note;
    renderPreview();
  }
});

// Options Editor Events
el("options-list").addEventListener("input", (e) => {
  const target = e.target as HTMLInputElement;
  const idx = target.dataset.opt;
  const key = target.dataset.key;
  if (idx === undefined || !key) return;
  const i = Number(idx);
  const raw = target.value;
  const opt = state.options[i];
  if (key === "monthly_myr" || key === "annual_myr" || key === "sum_covered_myr") {
    opt[key] = raw === "" ? "" : Number(raw);
    if (key === "monthly_myr") {
      const m = Number(raw);
      const ann: number | "" = raw === "" || !Number.isFinite(m) ? "" : Math.round(m * 12 * 100) / 100;
      opt.annual_myr = ann;
      const annInput = el("options-list").querySelector<HTMLInputElement>(`input[data-opt="${i}"][data-key="annual_myr"]`);
      if (annInput) annInput.value = String(ann);
    }
  } else if (key === "label") {
    opt.label = raw;
    renderMatrixEditor();
  }
  renderPreview();
});

el("options-list").addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const hideIdx = target.dataset.toggleHide;
  if (hideIdx !== undefined) {
    const i = Number(hideIdx);
    state.options[i].hidden = !state.options[i].hidden;
    renderOptionsEditor();
    renderPreview();
    return;
  }
  const recIdx = target.dataset.rec;
  if (recIdx !== undefined) {
    state.options.forEach((o, i) => (o.recommended = i === Number(recIdx)));
    renderOptionsEditor();
    renderPreview();
    return;
  }
  const delIdx = target.dataset.delOpt;
  if (delIdx !== undefined && state.options.length > 1) {
    const i = Number(delIdx);
    state.options.splice(i, 1);
    (state.matrix_rows || []).forEach((r) => {
      if (Array.isArray(r.values)) r.values.splice(i, 1);
    });
    if (!state.options.some((o) => o.recommended)) state.options[0].recommended = true;
    renderOptionsEditor();
    renderMatrixEditor();
    renderPreview();
  }
});

el("btn-add-option").addEventListener("click", () => {
  if ((state.options || []).length >= 5) return;
  const idx = state.options.length;
  const letters = ["A", "B", "C", "D", "E"];
  state.options.push({
    label: `Option ${letters[idx]}`,
    sum_covered_myr: 300000,
    monthly_myr: 320,
    annual_myr: 3840,
    recommended: false,
    highlights: [],
  });
  (state.matrix_rows || []).forEach((r) => {
    r.values = r.values || [];
    r.values.push("");
  });
  renderOptionsEditor();
  renderMatrixEditor();
  renderPreview();
});

// Matrix Editor Events
el("matrix-edit-list").addEventListener("input", (e) => {
  const target = e.target as HTMLInputElement;
  const rIdx = target.dataset.mxRow;
  if (rIdx === undefined) return;
  const row = state.matrix_rows[Number(rIdx)];
  if (!row) return;
  if (target.dataset.mxKey === "section") {
    row.section = target.value;
  } else if (target.dataset.mxKey === "label") {
    row.label = target.value;
  } else if (target.dataset.mxCol !== undefined) {
    row.values = row.values || [];
    row.values[Number(target.dataset.mxCol)] = target.value.replace(/\s*\|\s*/g, "\n");
  }
  renderPreview();
});

el("matrix-edit-list").addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const quick = target.dataset.mxQuick;
  if (quick !== undefined) {
    const [rStr, cStr] = quick.split(":");
    const row = state.matrix_rows[Number(rStr)];
    if (row) {
      row.values = row.values || [];
      row.values[Number(cStr)] = target.dataset.val ?? "";
      renderMatrixEditor();
      renderPreview();
    }
    return;
  }
  const del = target.dataset.delMx;
  if (del !== undefined) {
    state.matrix_rows.splice(Number(del), 1);
    renderMatrixEditor();
    renderPreview();
  }
});

function parseYearList(str: string): number[] {
  return String(str || "")
    .split(/[\s,/]+/)
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 100);
}

function applyCashValueYears(yearStr: string): void {
  const yrs = parseYearList(yearStr);
  if (!yrs.length) return;
  state.cash_value_years = yrs.join(", ");
  el<HTMLInputElement>("f-cv-years").value = state.cash_value_years;
  const nonCvRows = (state.matrix_rows || []).filter(
    (r) => !/cash\s*value|nilai\s*tunai/i.test(String(r.section || "")) && !/^Year\s+\d+\s+Cash\s+Value/i.test(String(r.label || ""))
  );
  let newCvRows = buildCashValueRowsForYears(state.options, yrs);
  if (newCvRows.length === 0) {
    const n = (state.options || []).length;
    newCvRows = yrs.map((yr) => ({
      section: "Projected Cash Value @ 5% p.a. (Non-Guaranteed)",
      label: `Year ${yr} Cash Value`,
      values: Array(n).fill(""),
    }));
  }
  state.matrix_rows = [...nonCvRows, ...newCvRows];
  renderMatrixEditor();
  renderPreview();
}

document.querySelectorAll<HTMLButtonElement>("[data-cv-preset]").forEach((btn) => {
  btn.addEventListener("click", () => applyCashValueYears(btn.dataset.cvPreset || ""));
});
el("btn-apply-cv-years").addEventListener("click", () => applyCashValueYears(el<HTMLInputElement>("f-cv-years").value));
el("f-cv-years").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    applyCashValueYears(el<HTMLInputElement>("f-cv-years").value);
  }
});

el("btn-add-deductible").addEventListener("click", () => {
  const n = (state.options || []).length;
  state.matrix_rows.push({
    section: "Protection & Benefits",
    label: "Deductible (Per Certificate Year)",
    values: Array(n).fill("RM500 / Certificate Year"),
  });
  renderMatrixEditor();
  renderPreview();
});

el("btn-add-matrix-row").addEventListener("click", () => {
  const n = (state.options || []).length;
  state.matrix_rows.push({ section: "Protection & Benefits", label: "Custom Benefit", values: Array(n).fill("") });
  renderMatrixEditor();
  renderPreview();
});

function addMedicalPresetRows(presetType: "signature" | "evolusi" | "shield"): void {
  const n = (state.options || []).length;
  const fillAll = (val: string) => Array(n).fill(val);
  const map = {
    signature: [
      { section: "Protection & Benefits", label: "Room & Board", values: fillAll("RM250 R&B\n(+20% every 5 yrs subject to no claims)\nMax R&B = RM500/Day") },
      { section: "Protection & Benefits", label: "Deductible (Per Certificate Year)", values: fillAll("RM500 @ TGJ Hospital\nRM1,000 @ Non-TGJ Hospital") },
      { section: "Protection & Benefits", label: "Outpatient Benefits", values: fillAll("5% Co-Takaful (up to RM500/Certificate Year)\n@ GE Panel Clinics / The Great Journey") },
      { section: "Protection & Benefits", label: "Annual Limit / Lifetime Limit", values: fillAll("RM2,000,000/yr\nNo Lifetime Limit") },
    ],
    evolusi: [
      { section: "Protection & Benefits", label: "Room & Board", values: fillAll("RM150 or RM200 R&B\n(+20% every 5 yrs subject to no claims)") },
      { section: "Protection & Benefits", label: "Deductible (Per Certificate Year)", values: fillAll("RM500 / Certificate Year") },
      { section: "Protection & Benefits", label: "Outpatient Benefits", values: fillAll("5% Co-Takaful (up to RM500/Certificate Year)\n@ GE Panel Clinics / The Great Journey") },
      { section: "Protection & Benefits", label: "Annual Limit / Lifetime Limit", values: fillAll("RM1,500,000 - RM2,000,000/yr\nNo Lifetime Limit") },
    ],
    shield: [
      { section: "Protection & Benefits", label: "Room & Board", values: fillAll("RM150/Day") },
      { section: "Protection & Benefits", label: "Overall Limit (OML)", values: fillAll("RM100k (Grows to RM300k; 20% Co-Takaful above)") },
      { section: "Protection & Benefits", label: "Deductible (Per Disability)", values: fillAll("RM500 to RM5,000") },
    ],
  };
  state.matrix_rows.push(...map[presetType]);
  renderMatrixEditor();
  renderPreview();
}
el("btn-med-signature").addEventListener("click", () => addMedicalPresetRows("signature"));
el("btn-med-evolusi").addEventListener("click", () => addMedicalPresetRows("evolusi"));
el("btn-med-shield").addEventListener("click", () => addMedicalPresetRows("shield"));

el("btn-rebuild-matrix").addEventListener("click", () => {
  const yrs = parseYearList(state.cash_value_years || "10, 20, 30");
  state.matrix_rows = buildComparisonMatrix(
    state.options,
    state.product_line,
    state.coverage_term,
    state.show_cash_value,
    yrs,
    state.plan_name
  );
  renderMatrixEditor();
  renderPreview();
});

// Custom Notes Events
el("custom-fields-list").addEventListener("input", (e) => {
  const target = e.target as HTMLInputElement;
  const idx = target.dataset.cf;
  const key = target.dataset.key as "label" | "value" | undefined;
  if (idx === undefined || !key) return;
  state.custom_fields[Number(idx)][key] = target.value;
  renderPreview();
});
el("custom-fields-list").addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const del = target.dataset.delCf;
  if (del !== undefined) {
    state.custom_fields.splice(Number(del), 1);
    renderCustomFieldsEditor();
    renderPreview();
  }
});
el("btn-add-custom").addEventListener("click", () => {
  state.custom_fields = state.custom_fields || [];
  state.custom_fields.push({ label: "", value: "" });
  renderCustomFieldsEditor();
});

// Toolbar, Language, Layout, Zoom
function setDocLang(lang: string): void {
  const clean: DocLang = String(lang || "en").toLowerCase() === "bm" ? "bm" : "en";
  state.doc_lang = clean;
  document.querySelectorAll<HTMLButtonElement>("[data-lang-opt]").forEach((b) => {
    b.classList.toggle("active", b.dataset.langOpt === clean);
  });
  renderPreview();
}
document.querySelectorAll<HTMLButtonElement>("[data-lang-opt]").forEach((btn) => {
  btn.addEventListener("click", () => setDocLang(btn.dataset.langOpt || "en"));
});

function setViewMode(mode: string): void {
  const clean = mode === "wide" ? "wide" : "split";
  document.body.classList.toggle("wide-preview", clean === "wide");
  document.querySelectorAll<HTMLButtonElement>("[data-view-mode]").forEach((b) => {
    b.classList.toggle("active", b.dataset.viewMode === clean);
  });
  if (activeTab === "sheet") setTimeout(() => scaleSheetToViewport(), 20);
}
document.querySelectorAll<HTMLButtonElement>("[data-view-mode]").forEach((btn) => {
  btn.addEventListener("click", () => setViewMode(btn.dataset.viewMode || "split"));
});

document.querySelectorAll<HTMLButtonElement>("[data-zoom-mode]").forEach((btn) => {
  btn.addEventListener("click", () => {
    previewZoomMode = btn.dataset.zoomMode === "page" ? "page" : "width";
    manualZoomMultiplier = 1.0;
    document.querySelectorAll<HTMLButtonElement>("[data-zoom-mode]").forEach((b) => {
      b.classList.toggle("active", b.dataset.zoomMode === previewZoomMode);
    });
    if (activeTab === "sheet") scaleSheetToViewport();
  });
});

el("btn-zoom-in").addEventListener("click", () => {
  manualZoomMultiplier = Math.min(2.0, Math.round((manualZoomMultiplier + 0.15) * 100) / 100);
  scaleSheetToViewport();
});
el("btn-zoom-out").addEventListener("click", () => {
  manualZoomMultiplier = Math.max(0.5, Math.round((manualZoomMultiplier - 0.15) * 100) / 100);
  scaleSheetToViewport();
});
el("btn-zoom-reset").addEventListener("click", () => {
  manualZoomMultiplier = 1.0;
  scaleSheetToViewport();
});

// Present Mode & Spotlight Events
el("btn-present").addEventListener("click", openPresentMode);
el("btn-mobile-present").addEventListener("click", openPresentMode);
el("btn-present-exit").addEventListener("click", closePresentMode);
el("btn-present-lang").addEventListener("click", () => {
  setDocLang(state.doc_lang === "bm" ? "en" : "bm");
});
el("btn-present-orient").addEventListener("click", () => {
  state.orientation = state.orientation === "landscape" ? "portrait" : "landscape";
  document.body.classList.toggle("orient-landscape", state.orientation === "landscape");
  document.querySelectorAll<HTMLButtonElement>("[data-orient]").forEach((b) =>
    b.classList.toggle("active", b.dataset.orient === state.orientation)
  );
  renderPreview();
});
el("btn-present-zin").addEventListener("click", () => presentPanzoom?.zoomIn());
el("btn-present-zout").addEventListener("click", () => presentPanzoom?.zoomOut());
el("btn-present-zreset").addEventListener("click", () => renderPresentSheet());

el("present-sheet-host").addEventListener("click", (e) => {
  const cellEl = (e.target as HTMLElement).closest<HTMLElement>("[data-col-idx]");
  if (!cellEl) return;
  const idx = Number(cellEl.dataset.colIdx);
  if (!Number.isFinite(idx)) return;
  spotlightColIdx = spotlightColIdx === idx ? null : idx;
  renderPresentSheet();
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !el("present-overlay").classList.contains("hidden")) {
    closePresentMode();
  }
});

// iPad / Mobile Bottom Switcher
function setMobilePane(pane: "edit" | "preview"): void {
  document.body.classList.toggle("mobile-pane-edit", pane === "edit");
  document.body.classList.toggle("mobile-pane-preview", pane === "preview");
  document.querySelectorAll<HTMLButtonElement>("[data-mobile-pane]").forEach((b) =>
    b.classList.toggle("active", b.dataset.mobilePane === pane)
  );
  if (pane === "preview" && activeTab === "sheet") {
    setTimeout(() => scaleSheetToViewport(), 30);
  }
}
document.querySelectorAll<HTMLButtonElement>("[data-mobile-pane]").forEach((btn) => {
  btn.addEventListener("click", () => setMobilePane(btn.dataset.mobilePane === "preview" ? "preview" : "edit"));
});
document.body.classList.add("mobile-pane-edit");

// Multi-Client Saved Quotes Drawer (<dialog>)
async function renderSavedQuotesList(filter = ""): Promise<void> {
  const list = await listSavedQuotes();
  const q = filter.trim().toLowerCase();
  const filtered = q
    ? list.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.client_name.toLowerCase().includes(q) ||
          item.plan_name.toLowerCase().includes(q)
      )
    : list;
  const box = el("saved-quotes-list");
  if (filtered.length === 0) {
    box.innerHTML = `<div class="status-msg" style="padding:12px 0;text-align:center;">No saved client quotes yet. Click "Save Current" above to store this quote offline on your device.</div>`;
    return;
  }
  box.innerHTML = filtered
    .map(
      (item) => `<div class="sq-card">
        <div>
          <div class="sq-title">${escHtml(item.title)}</div>
          <div class="sq-meta">${escHtml(item.plan_name || "Plan")} &middot; ${new Date(item.updated_at).toLocaleString()}</div>
        </div>
        <div class="sq-actions">
          <button type="button" class="btn btn-sm btn-primary" data-load-quote="${escAttr(item.id)}">Open</button>
          <button type="button" class="btn btn-sm btn-danger" data-del-quote="${escAttr(item.id)}">Del</button>
        </div>
      </div>`
    )
    .join("");
}

const quotesDialog = el<HTMLDialogElement>("quotes-dialog");
el("btn-open-quotes").addEventListener("click", async () => {
  el("more-menu").removeAttribute("open");
  el<HTMLInputElement>("f-quote-title").value = `${state.client_name || "Prospect"} - ${state.plan_name || "Quote"}`.trim();
  await renderSavedQuotesList();
  quotesDialog.showModal();
});
el("btn-close-quotes").addEventListener("click", () => quotesDialog.close());
el("btn-save-quote-now").addEventListener("click", async () => {
  const title = el<HTMLInputElement>("f-quote-title").value;
  await saveQuoteToLibrary(state, title);
  el("decode-status").textContent = `Saved "${title || state.client_name || "Quote"}" to offline Quotes library.`;
  await renderSavedQuotesList(el<HTMLInputElement>("f-quote-search").value);
});
el<HTMLInputElement>("f-quote-search").addEventListener("input", (e) => {
  renderSavedQuotesList((e.target as HTMLInputElement).value);
});
el("saved-quotes-list").addEventListener("click", async (e) => {
  const target = e.target as HTMLElement;
  const loadId = target.dataset.loadQuote;
  if (loadId) {
    const list = await listSavedQuotes();
    const found = list.find((item) => item.id === loadId);
    if (found) {
      state = structuredClone(found.state);
      syncInputsFromState();
      el("decode-status").textContent = `Loaded saved quote "${found.title}".`;
      quotesDialog.close();
    }
    return;
  }
  const delId = target.dataset.delQuote;
  if (delId) {
    await deleteQuoteFromLibrary(delId);
    await renderSavedQuotesList(el<HTMLInputElement>("f-quote-search").value);
  }
});

// Reset All Confirmation (<dialog>)
function buildBlankState(): ProposalState {
  return {
    product_line: state.product_line || "takaful",
    orientation: state.orientation || "portrait",
    doc_lang: state.doc_lang || "en",
    plan_name: "",
    plan_theme: "auto",
    is_multi_plan: false,
    client_name: "",
    age: "",
    gender: "",
    smoker: "",
    occupation_class: "",
    payment_term: "",
    coverage_term: "",
    illustration_date: "",
    meeting_slot_en: "our chat tomorrow",
    meeting_slot_bm: "sesi kita esok",
    advisor_note: "",
    campaign_banner: "",
    campaign_banner_bm: "",
    show_branding: true,
    show_pillars: true,
    advisor_name: state.advisor_name || localStorage.getItem("jpos_advisor_name") || "Jay",
    agency_phone: state.agency_phone || localStorage.getItem("jpos_agency_phone") || JPOS_BRAND_ASSETS.defaultAgencyPhone,
    agency_address: state.agency_address || localStorage.getItem("jpos_agency_address") || JPOS_BRAND_ASSETS.defaultAgencyAddress,
    custom_ge_logo: state.custom_ge_logo || "",
    custom_il_logo: state.custom_il_logo || "",
    show_cash_value: true,
    custom_fields: [],
    parse_warnings: [],
    options: [{ label: "Option A", monthly_myr: "", annual_myr: "", sum_covered_myr: "", recommended: true, highlights: [] }],
    matrix_rows: [],
  };
}

const resetDialog = el<HTMLDialogElement>("reset-dialog");
el("btn-reset-all").addEventListener("click", () => {
  el("more-menu").removeAttribute("open");
  resetDialog.showModal();
});
el("btn-cancel-reset").addEventListener("click", () => resetDialog.close());
el("btn-confirm-reset").addEventListener("click", () => {
  loadedParsedQuotes = [];
  state = buildBlankState();
  el<HTMLInputElement>("pdf-input").value = "";
  el("file-chips").innerHTML = "";
  el("raw-preview-text").textContent = "";
  el("raw-drawer").classList.add("hidden");
  el<HTMLSelectElement>("f-concept-frame").value = "";
  el("decode-status").textContent = "Reset complete. Ready for fresh PDFs or manual entry.";
  syncInputsFromState();
  resetDialog.close();
});

// Close more-menu when clicking outside
document.addEventListener("click", (e) => {
  const menu = el("more-menu");
  if (menu.hasAttribute("open") && !menu.contains(e.target as Node)) {
    menu.removeAttribute("open");
  }
});

// Orientation, Theme, Tabs, Export & Native Share
document.querySelectorAll<HTMLButtonElement>("[data-orient]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.orientation = (btn.dataset.orient as Orientation) || "portrait";
    document.body.classList.toggle("orient-landscape", state.orientation === "landscape");
    document.querySelectorAll<HTMLButtonElement>("[data-orient]").forEach((b) => b.classList.toggle("active", b === btn));
    renderPreview();
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-theme-opt]").forEach((btn) => {
  btn.addEventListener("click", () => setTheme(btn.dataset.themeOpt || "dark"));
});

document.querySelectorAll<HTMLButtonElement>(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeTab = (btn.dataset.tab as "sheet" | "poster" | "pitch") || "sheet";
    document.querySelectorAll<HTMLButtonElement>(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
    el("tab-sheet-wrap").classList.toggle("hidden", activeTab !== "sheet");
    el("tab-poster").classList.toggle("hidden", activeTab !== "poster");
    el("tab-pitch").classList.toggle("hidden", activeTab !== "pitch");
    if (activeTab === "sheet") scaleSheetToViewport();
  });
});

el("btn-export-pdf").addEventListener("click", () => exportPdf(state));
el("btn-export-png").addEventListener("click", () => exportPosterPng(state));
el("btn-export-docx").addEventListener("click", () => downloadDocx(state));
el("btn-share-docx").addEventListener("click", async () => {
  el("more-menu").removeAttribute("open");
  const bytes = buildDocxUint8Array(state);
  const slug = `${state.client_name || "client"}-${state.plan_name || "proposal"}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const file = new File([bytes.buffer as ArrayBuffer], `${slug}.docx`, {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ title: `${state.client_name || "Client"} Proposal`, files: [file] });
      return;
    } catch {
      // User cancelled or unsupported
    }
  }
  downloadDocx(state);
});

el("btn-load-sample").addEventListener("click", () => {
  el("more-menu").removeAttribute("open");
  loadedParsedQuotes = [];
  state = structuredClone(SAMPLE_STATE);
  el("decode-status").textContent = "Loaded Miss Pei 3-option i-Great Evo matrix sample.";
  syncInputsFromState();
});

async function copyTextSafe(text: string, btn: HTMLElement, defaultLabel: string): Promise<void> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      throw new Error("fallback");
    }
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;left:-9999px;top:0;";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch {
      // ignore
    }
    ta.remove();
  }
  btn.textContent = "Copied!";
  setTimeout(() => (btn.textContent = defaultLabel), 1600);
}

async function shareTextOrCopy(text: string, btn: HTMLElement): Promise<void> {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch {
      // Fall back to copy
    }
  }
  await copyTextSafe(text, btn, "Share");
}

el("btn-copy-nb-prompt").addEventListener("click", () => {
  copyTextSafe(el<HTMLTextAreaElement>("nb-prompt-textarea").value, el("btn-copy-nb-prompt"), "Copy Prompt");
});
el("btn-copy-en").addEventListener("click", () => {
  copyTextSafe(el("pitch-en-pre").textContent || "", el("btn-copy-en"), "Copy EN");
});
el("btn-copy-bm").addEventListener("click", () => {
  copyTextSafe(el("pitch-bm-pre").textContent || "", el("btn-copy-bm"), "Copy BM");
});
el("btn-share-en").addEventListener("click", () => {
  shareTextOrCopy(el("pitch-en-pre").textContent || "", el("btn-share-en"));
});
el("btn-share-bm").addEventListener("click", () => {
  shareTextOrCopy(el("pitch-bm-pre").textContent || "", el("btn-share-bm"));
});

window.addEventListener("resize", () => {
  if (activeTab === "sheet") scaleSheetToViewport();
  renderPresentSheet();
});

// Init (with IndexedDB auto-restore)
async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const qTheme = params.get("theme") || localStorage.getItem("jay_studio_theme") || "dark";
  setTheme(qTheme === "light" ? "light" : "dark");

  if (params.get("sample") !== "1") {
    const saved = await loadActiveState();
    if (saved && Array.isArray(saved.options)) {
      state = saved;
    }
  }

  const savedAdvisor = localStorage.getItem("jpos_advisor_name");
  if (savedAdvisor) state.advisor_name = savedAdvisor;
  const savedPhone = localStorage.getItem("jpos_agency_phone");
  if (savedPhone) state.agency_phone = savedPhone;
  const savedAddr = localStorage.getItem("jpos_agency_address");
  if (savedAddr) state.agency_address = savedAddr;

  if (
    "serviceWorker" in navigator &&
    (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")
  ) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  const qOrient = params.get("orient");
  if (qOrient === "landscape" || qOrient === "portrait") state.orientation = qOrient;
  const qLang = params.get("lang");
  if (qLang === "bm" || qLang === "en") state.doc_lang = qLang;

  const qMode = params.get("mode");
  if (qMode === "wide" || params.get("wide") === "1") {
    document.body.classList.add("wide-preview");
    document.querySelectorAll<HTMLButtonElement>("[data-view-mode]").forEach((b) =>
      b.classList.toggle("active", b.dataset.viewMode === "wide")
    );
  }
  syncInputsFromState();

  const qTab = params.get("tab");
  if (qTab && ["sheet", "poster", "pitch"].includes(qTab)) {
    const tBtn = document.querySelector<HTMLButtonElement>(`.tab-btn[data-tab="${qTab}"]`);
    if (tBtn) tBtn.click();
  }
}

boot();
