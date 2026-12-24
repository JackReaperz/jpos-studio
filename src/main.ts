import "./styles.css";
import Panzoom, { type PanzoomObject } from "@panzoom/panzoom";
import Sortable from "sortablejs";
import changelogRaw from "../CHANGELOG.md?raw";
import { JPOS_BRAND_ASSETS } from "./brand-assets";
import { SAMPLE_STATE } from "./sample";
import { optionsEditor, matrixEditor, notesEditor } from "./editors";
import { exportPoster, renderPoster } from "./poster";
import { importQuotes } from "./import";
import { askForPasswords, parseFilesWithUnlock } from "./unlock";
import { dailyEstimate } from "./money";
import { editAmounts, editCell, isCoverRow } from "./quote-edits";
import { safeParse } from "valibot";
import { proposalSchema } from "./model";
import { CONCEPT_FRAMES } from "./language";
import {
  applyCashValueYearsToMatrix,
  buildComparisonMatrix,
  parseYearList,
  sortQuotations,
  validateCashValueYearsInput,
} from "./mpos-parser";
import {
  autoFitSheet,
  buildNanoBananaPrompt,
  buildSummarySheetHtml,
  buildWhatsAppPitches,
  exportPdf,
  getTerminology,
  preparePrintRoot,
  visiblePlan,
  setPlanTitle,
  type AppointmentCloseOptions,
  type ClosingStyleId,
  type WhatsAppTemplateId,
} from "./proposal-renderer";
import {
  GUEST_PROFILE_ID,
  clearDraft,
  deleteProfile,
  deleteQuoteFromLibrary,
  ensureProfilesMigrated,
  getActiveProfileId,
  hasMeaningfulDraftContent,
  isSharedPcMode,
  listProfiles,
  listSavedQuotes,
  loadDraft,
  saveDraft,
  saveProfile,
  saveQuoteToLibrary,
  setActiveProfileId,
  setSharedPcMode,
  type AgentProfile,
  type DraftEntry,
} from "./storage";
import { initHelpDialog, initQuickEdit, initSplitter } from "./workspace-ui";
import { downloadRedactedDebugJson, isDebugMode } from "./debug-inspector";
import type { DocLang, Orientation, ParsedQuotation, PlanThemeId, ProductLine, ProposalState } from "./types";

declare global {
  interface Window {
    __JPOS_ERRORS__: string[];
  }
}

window.__JPOS_ERRORS__ = [];
window.addEventListener("error", (e) => window.__JPOS_ERRORS__.push(String(e.message || e)));
window.addEventListener("unhandledrejection", (e) => window.__JPOS_ERRORS__.push(String(e.reason || e)));

let state: ProposalState = structuredClone(SAMPLE_STATE);
let activeTab: "sheet" | "poster" | "pitch" = "sheet";
let previewZoomMode: "width" | "page" = "width";
let manualZoomMultiplier = 1.0;
let uploadMode: "replace" | "append" = "replace";
let loadedParsedQuotes: ParsedQuotation[] = [];
const sources = new WeakMap<ProposalState["options"][number], ParsedQuotation>();
let spotlightColIdx: number | null = null;
let presentPanzoom: PanzoomObject | null = null;
let autoSaveTimer: number | null = null;
let activeProfileId: string = getActiveProfileId();
let profilesCache: AgentProfile[] = [];
let adviceEditLang: DocLang = "en";
let activePitchTemplate: WhatsAppTemplateId = "followup";
let pitchEnEdited = false;
let pitchBmEdited = false;
let pendingDraft: DraftEntry | null = null;
let draftAutoSaveArmed = false;
let hasUnsavedEdits = false;
let swRegistration: ServiceWorkerRegistration | null = null;

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

function escAttr(v: unknown): string {
  return String(v === null || v === undefined ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
const escHtml = escAttr;

function formatDraftTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function showDraftBanner(draft: DraftEntry): void {
  pendingDraft = draft;
  const banner = el("draft-recovery-banner");
  const text = el("draft-banner-text");
  if (!banner || !text) return;
  text.textContent = `Unsaved draft from ${formatDraftTime(draft.savedAt)} · ${draft.clientLabel} / ${draft.planLabel}`;
  banner.classList.remove("hidden");
}

function hideDraftBanner(): void {
  pendingDraft = null;
  el("draft-recovery-banner")?.classList.add("hidden");
}

function scheduleAutoSave(): void {
  if (!draftAutoSaveArmed) return;
  if (hasMeaningfulDraftContent(state)) hasUnsavedEdits = true;
  if (autoSaveTimer !== null) window.clearTimeout(autoSaveTimer);
  autoSaveTimer = window.setTimeout(() => {
    saveDraft(state, activeProfileId)
      .then((saved) => {
        if (!saved) {
          el("decode-status").textContent =
            "Warning: Browser storage is full. Auto-save failed; delete older quotes to free space.";
        }
      })
      .catch(() => {});
  }, 800);
}

function setTheme(mode: string): void {
  const isLight = mode === "light";
  document.documentElement.setAttribute("data-theme", isLight ? "light" : "dark");
  el("btn-dark").classList.toggle("active", !isLight);
  el("btn-light").classList.toggle("active", isLight);
  localStorage.setItem("jay_studio_theme", mode);
}

function renderDetectedRulesBar(): void {
  const bar = el("detected-rules-bar");
  if (!bar) return;
  const rules = state.detected_rules || [];
  if (rules.length === 0) {
    bar.classList.add("hidden");
    bar.innerHTML = "";
    return;
  }
  const isBm = state.doc_lang === "bm";
  bar.classList.remove("hidden");
  bar.innerHTML =
    `<span class="detected-rules-lbl">${isBm ? "Dikesan Automatik daripada PDF:" : "Auto-Detected from PDF:"}</span>` +
    rules
      .map(
        (r) =>
          `<span class="detected-rule-chip is-${escAttr(r.severity)}" title="${escAttr(r.snippet)}">${escHtml(isBm ? r.title_bm : r.title_en)}</span>`,
      )
      .join("");
}

function updateDebugExportVisibility(): void {
  const bar = el("debug-export-bar");
  if (!bar) return;
  bar.classList.toggle("hidden", !(isDebugMode() && loadedParsedQuotes.length > 0));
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
  el<HTMLSelectElement>("f-concept-frame").value = state.concept_frame_key || "";
  el<HTMLInputElement>("f-campaign-en").value = state.campaign_banner || "";
  el<HTMLInputElement>("f-campaign-bm").value = state.campaign_banner_bm || "";
  el<HTMLInputElement>("f-show-branding").checked = state.show_branding !== false;
  el<HTMLInputElement>("f-show-pillars").checked = state.show_pillars !== false;
  el<HTMLInputElement>("f-show-prepared-by").checked = state.show_prepared_by !== false;
  el<HTMLInputElement>("f-advisor-name").value = state.advisor_name || "";
  el<HTMLInputElement>("f-agency-phone").value =
    state.agency_phone || JPOS_BRAND_ASSETS.defaultAgencyPhone;
  el<HTMLInputElement>("f-agency-address").value =
    state.agency_address || JPOS_BRAND_ASSETS.defaultAgencyAddress;

  document.body.classList.toggle("orient-landscape", state.orientation === "landscape");
  document.querySelectorAll<HTMLButtonElement>("[data-orient]").forEach((b) => {
    b.classList.toggle("active", b.dataset.orient === (state.orientation || "portrait"));
  });
  const cleanLang: DocLang = String(state.doc_lang || "en").toLowerCase() === "bm" ? "bm" : "en";
  state.doc_lang = cleanLang;
  document.querySelectorAll<HTMLButtonElement>("[data-lang-opt]").forEach((b) => {
    b.classList.toggle("active", b.dataset.langOpt === cleanLang);
  });
  syncAdviceEditor(cleanLang);

  renderParseWarnings();
  renderDetectedRulesBar();
  renderOptionsEditor();
  renderMatrixEditor();
  renderCustomFieldsEditor();
  renderPreview();
}

function renderOptionsEditor() {
  optionsEditor(el("options-list"), state.options);
}

let optionAnchor: ChildNode | null = null;
Sortable.create(el("options-list"), {
  onStart(evt) {
    optionAnchor = evt.item.nextSibling;
  },
  handle: ".opt-drag-handle",
  animation: 150,
  ghostClass: "mx-card-ghost",
  onEnd(evt) {
    // Sortable moved an element without its Lit markers. Restore DOM order
    // before rendering the new model order through Lit.
    const oldIdx = evt.oldIndex;
    const newIdx = evt.newIndex;
    if (oldIdx === undefined || newIdx === undefined || oldIdx === newIdx) return;
    evt.from.insertBefore(evt.item, optionAnchor);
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

function renderMatrixEditor() {
  el<HTMLInputElement>("f-cv-years").value = state.cash_value_years || "10, 20, 30";
  matrixEditor(el("matrix-edit-list"), state);
}

let matrixAnchor: ChildNode | null = null;
Sortable.create(el("matrix-edit-list"), {
  onStart(evt) {
    matrixAnchor = evt.item.nextSibling;
  },
  handle: ".mx-drag-handle",
  animation: 150,
  ghostClass: "mx-card-ghost",
  onEnd(evt) {
    // Sortable moved an element without its Lit markers. Restore DOM order
    // before rendering the new model order through Lit.
    const oldIdx = evt.oldIndex;
    const newIdx = evt.newIndex;
    if (oldIdx === undefined || newIdx === undefined || oldIdx === newIdx) return;
    evt.from.insertBefore(evt.item, matrixAnchor);
    const [moved] = state.matrix_rows.splice(oldIdx, 1);
    if (!moved) return;
    state.matrix_rows.splice(newIdx, 0, moved);
    renderMatrixEditor();
    renderPreview();
  },
});

function renderCustomFieldsEditor() {
  notesEditor(el("custom-fields-list"), state.custom_fields);
}

function scaleSheetToViewport(): void {
  const vp = el("tab-sheet-wrap");
  const box = el("tab-sheet");
  const sheet = box.querySelector<HTMLElement>(".proposal-sheet");
  if (!vp || !sheet || vp.clientWidth === 0) return;
  sheet.style.transform = "";
  const fits = autoFitSheet(sheet);
  const warning = el("sheet-overflow");
  warning.hidden = fits;
  warning.textContent = fits ? "" : state.doc_lang === "bm"
    ? "Melebihi satu halaman A4. Tukar orientasi atau kurangkan baris."
    : "Exceeds one A4 page. Change orientation or reduce rows.";
  const availW = Math.max(1, vp.clientWidth - 48);
  const availH = Math.max(380, vp.clientHeight - 36);
  const rawW = sheet.offsetWidth;
  const rawH = sheet.offsetHeight;
  const scaleW = availW / rawW;
  const scaleH = availH / rawH;
  const baseZoom = previewZoomMode === "page" ? Math.min(scaleW, scaleH) : scaleW;
  const zoom = Math.min(2.0, baseZoom * manualZoomMultiplier);
  box.style.transform = "";
  box.style.width = `${Math.ceil(rawW * zoom) + 2}px`;
  box.style.height = `${Math.ceil(rawH * zoom) + 2}px`;
  sheet.style.transformOrigin = "top left";
  sheet.style.transform = `scale(${zoom})`;
  el("btn-zoom-reset").textContent = `${Math.round(manualZoomMultiplier * 100)}%`;
}

function updateSpotlight() {
  const popup = el("present-daily");
  const selected =
    spotlightColIdx === null ? undefined : state.options.filter((option) => !option.hidden)[spotlightColIdx];
  const cost = selected && dailyEstimate(selected.annual_myr);
  popup.hidden = !cost;
  popup.dataset.colIdx = String(spotlightColIdx);
  popup.textContent =
    cost && selected
      ? selected.label + (state.doc_lang === "bm" ? " · Anggaran RM" + cost + "/hari" : " · Est. RM" + cost + "/day")
      : "";

  el("present-sheet-host")
    .querySelectorAll<HTMLElement>("[data-col-idx]:not([data-merged])")
    .forEach((cell) => {
      const focused = Number(cell.dataset.colIdx) === spotlightColIdx;
      cell.classList.toggle("is-spotlight-col", focused);
      cell.classList.toggle("is-dimmed-col", spotlightColIdx !== null && !focused);
    });
}

function renderPresentSheet(): void {
  const overlay = el("present-overlay");
  if (overlay.classList.contains("hidden")) return;
  const host = el("present-sheet-host");
  host.innerHTML = buildSummarySheetHtml(state);
  updateSpotlight();
  const sheet = host.querySelector<HTMLElement>(".proposal-sheet");
  if (sheet) {
    autoFitSheet(sheet);
    const rawW = sheet.offsetWidth;
    const rawH = sheet.offsetHeight;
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

function getMeetingOptions(): AppointmentCloseOptions {
  return {
    date1: el<HTMLInputElement>("f-meet-date-1")?.value || "",
    time1: el<HTMLInputElement>("f-meet-time-1")?.value || "",
    date2: el<HTMLInputElement>("f-meet-date-2")?.value || "",
    time2: el<HTMLInputElement>("f-meet-time-2")?.value || "",
    location: el<HTMLInputElement>("f-meet-location")?.value || "",
    closingStyle: (el<HTMLSelectElement>("f-meet-close-style")?.value as ClosingStyleId) || "direct",
  };
}

function renderWhatsAppPitches(forceResetEn = false, forceResetBm = false): void {
  const pitches = buildWhatsAppPitches(state, activePitchTemplate, getMeetingOptions());
  const enTa = el<HTMLTextAreaElement>("pitch-en-pre");
  const bmTa = el<HTMLTextAreaElement>("pitch-bm-pre");
  if (enTa && (forceResetEn || !pitchEnEdited)) {
    enTa.value = pitches.en;
    enTa.textContent = pitches.en;
    if (forceResetEn) pitchEnEdited = false;
  }
  if (bmTa && (forceResetBm || !pitchBmEdited)) {
    bmTa.value = pitches.bm;
    bmTa.textContent = pitches.bm;
    if (forceResetBm) pitchBmEdited = false;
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
  renderPoster(el("poster-preview"), state);
  const lightbox = el<HTMLDialogElement>("poster-lightbox-dialog");
  if (lightbox?.open) {
    renderPoster(el("poster-lightbox-host"), state);
  }

  renderWhatsAppPitches();

  scheduleAutoSave();
}

const appendButton = document.querySelector<HTMLButtonElement>('[data-upload-mode="append"]')!;
let importVersion = 0;
function clearSources() {
  importVersion++;
  loadedParsedQuotes = [];
  appendButton.disabled = true;
  document.querySelector<HTMLButtonElement>('[data-upload-mode="replace"]')!.click();
  el("file-chips").replaceChildren();
  el("raw-preview-text").textContent = "";
  el("raw-drawer").classList.add("hidden");
  updateDebugExportVisibility();
}

function syncAdviceEditor(lang: DocLang): void {
  adviceEditLang = lang;
  document.querySelectorAll<HTMLButtonElement>("[data-advice-lang]").forEach((b) => {
    b.classList.toggle("active", b.dataset.adviceLang === lang);
  });
  const ta = el<HTMLTextAreaElement>("f-advisor-note");
  if (!ta) return;
  ta.value = lang === "bm" ? state.advisor_note_bm || "" : state.advisor_note || "";
  ta.placeholder =
    lang === "bm"
      ? "Optional Bahasa Melayu advice (falls back to EN if empty)"
      : "Optional advisor recommendation (EN)";
}

function setDecodeProgress(
  mode: "hidden" | "indeterminate" | "determinate",
  percent = 0,
  statusText?: string,
): void {
  const wrap = el("decode-progress-wrap");
  const bar = el("decode-progress-bar");
  const status = el("decode-status");
  if (statusText !== undefined && status) status.textContent = statusText;
  if (!wrap || !bar) return;
  if (mode === "hidden") {
    wrap.classList.add("hidden");
    bar.classList.remove("is-indeterminate");
    bar.style.width = "0%";
    wrap.setAttribute("aria-valuenow", "0");
    return;
  }
  wrap.classList.remove("hidden");
  if (mode === "indeterminate") {
    bar.classList.add("is-indeterminate");
    bar.style.width = "38%";
    wrap.removeAttribute("aria-valuenow");
  } else {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    bar.classList.remove("is-indeterminate");
    bar.style.width = `${clamped}%`;
    wrap.setAttribute("aria-valuenow", String(clamped));
  }
}

async function handleFiles(fileList: FileList | null) {
  if (!fileList?.length) return;
  const version = ++importVersion;
  const files = Array.from(fileList);
  setDecodeProgress("indeterminate", 15, "Loading PDF engine...");
  try {
    const newQuotes = await parseFilesWithUnlock(files, askForPasswords, (evt) => {
      if (version !== importVersion) return;
      if (evt.stage === "engine") {
        setDecodeProgress("indeterminate", 15, "Loading PDF engine...");
      } else if (evt.stage === "file") {
        const pct = Math.round(((evt.current - 0.5) / Math.max(1, evt.total)) * 80) + 10;
        setDecodeProgress(
          "determinate",
          pct,
          `Decoding PDF ${evt.current} of ${evt.total} (${evt.filename || "PDF"})...`,
        );
      } else if (evt.stage === "unlock") {
        setDecodeProgress("determinate", 88, "Waiting for password unlock...");
      }
    });
    if (version !== importVersion) return;
    setDecodeProgress("determinate", 95, "Building comparison matrix...");
    const result = importQuotes(newQuotes, state, uploadMode === "append" ? loadedParsedQuotes : []);
    if (version !== importVersion) return;
    loadedParsedQuotes = result.quotes;
    appendButton.disabled = false;
    state = result.proposal;
    sortQuotations(result.quotes).forEach((q, i) => sources.set(state.options[i], q));
    hideDraftBanner();
    void clearDraft(activeProfileId);
  } catch (error) {
    if (version === importVersion) {
      setDecodeProgress(
        "hidden",
        0,
        "Proposal unchanged. " + (error instanceof Error ? error.message : String(error)),
      );
    }
    return;
  }
  setDecodeProgress("hidden");
  showSources();
  syncInputsFromState();
}

function showSources() {
  el("file-chips").innerHTML = loadedParsedQuotes
    .map((p) => '<span class="file-chip">' + escHtml(p.filename) + "</span>")
    .join("");
  el("raw-preview-text").textContent = state.raw_preview || "";
  el("raw-drawer").classList.remove("hidden");
  el("decode-status").textContent = "Imported " + loadedParsedQuotes.length + " MPOS PDF(s).";
  updateDebugExportVisibility();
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
    el("dropzone").querySelector("p")!.textContent =
      uploadMode === "append"
        ? "Adding a PDF rebuilds the comparison from the source files. Save manual edits first."
        : "PDFs are decoded locally on this device.";
    document
      .querySelectorAll<HTMLButtonElement>("[data-upload-mode]")
      .forEach((b) => b.classList.toggle("active", b.dataset.uploadMode === uploadMode));
  });
});
el("btn-clear-pdfs").addEventListener("click", () => {
  clearSources();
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
  ["f-campaign-en", "campaign_banner"],
  ["f-campaign-bm", "campaign_banner_bm"],
  ["f-advisor-name", "advisor_name"],
  ["f-agency-phone", "agency_phone"],
  ["f-agency-address", "agency_address"],
];

fieldMap.forEach(([id, key]) => {
  const node = el<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(id);
  const handleFieldUpdate = () => {
    const val = node.value;
    if (key === "age") {
      state.age = val === "" ? "" : Number(val);
    } else if (key === "product_line") {
      state.product_line = val as ProductLine;
    } else if (key === "plan_name") {
      setPlanTitle(state, val);
    } else if (key === "plan_theme") {
      state.plan_theme = val as PlanThemeId;
    } else {
      (state as unknown as Record<string, string>)[key] = val;
    }
    if (key === "advisor_name" || key === "agency_phone" || key === "agency_address") {
      syncBrandingToActiveProfile();
    }
    renderPreview();
  };
  node.addEventListener("input", handleFieldUpdate);
  if (node.tagName === "SELECT") {
    node.addEventListener("change", handleFieldUpdate);
  }
});

el<HTMLInputElement>("f-show-branding").addEventListener("change", () => {
  state.show_branding = el<HTMLInputElement>("f-show-branding").checked;
  renderPreview();
});
el<HTMLInputElement>("f-show-pillars").addEventListener("change", () => {
  state.show_pillars = el<HTMLInputElement>("f-show-pillars").checked;
  renderPreview();
});
el<HTMLInputElement>("f-show-prepared-by").addEventListener("change", () => {
  state.show_prepared_by = el<HTMLInputElement>("f-show-prepared-by").checked;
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
      syncBrandingToActiveProfile();
      renderPreview();
    };
    reader.readAsDataURL(f);
  });
}
bindLogoSwap("f-swap-ge-logo", "custom_ge_logo");
bindLogoSwap("f-swap-il-logo", "custom_il_logo");

el<HTMLSelectElement>("f-concept-frame").addEventListener("change", () => {
  const k = el<HTMLSelectElement>("f-concept-frame").value;
  state.concept_frame_key = k || "";
  if (k && CONCEPT_FRAMES[k]) {
    state.advisor_note = CONCEPT_FRAMES[k].en;
    state.advisor_note_bm = CONCEPT_FRAMES[k].bm;
    syncAdviceEditor(adviceEditLang);
    renderPreview();
  }
});

el<HTMLTextAreaElement>("f-advisor-note").addEventListener("input", () => {
  const val = el<HTMLTextAreaElement>("f-advisor-note").value;
  if (adviceEditLang === "bm") {
    state.advisor_note_bm = val;
  } else {
    state.advisor_note = val;
  }
  state.concept_frame_key = "";
  el<HTMLSelectElement>("f-concept-frame").value = "";
  renderPreview();
});

document.querySelectorAll<HTMLButtonElement>("[data-advice-lang]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const nextLang: DocLang = btn.dataset.adviceLang === "bm" ? "bm" : "en";
    syncAdviceEditor(nextLang);
  });
});

el("btn-clear-advice").addEventListener("click", () => {
  if (adviceEditLang === "bm") {
    state.advisor_note_bm = "";
  } else {
    state.advisor_note = "";
  }
  state.concept_frame_key = "";
  el<HTMLSelectElement>("f-concept-frame").value = "";
  el<HTMLTextAreaElement>("f-advisor-note").value = "";
  renderPreview();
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
    editAmounts(state, i, { [key]: raw === "" ? "" : Number(raw) });
    renderMatrixEditor();
  } else if (key === "label") {
    opt.label = raw;
    renderMatrixEditor();
  }
  renderPreview();
});

function syncPlanHeading() {
  Object.assign(state, visiblePlan(state));
  el<HTMLInputElement>("f-plan-name").value = state.plan_name;
  el<HTMLSelectElement>("f-plan-theme").value = state.plan_theme;
}

el("options-list").addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const hideIdx = target.dataset.toggleHide;
  if (hideIdx !== undefined) {
    const i = Number(hideIdx);
    if (!state.options[i].hidden && state.options.filter((o) => !o.hidden).length === 1) return;
    state.options[i].hidden = !state.options[i].hidden;
    syncPlanHeading();
    renderOptionsEditor();
    renderPreview();
    return;
  }
  const recIdx = target.dataset.rec;
  if (recIdx !== undefined) {
    state.options.forEach((o, i) => (o.recommended = i === Number(recIdx) && (target as HTMLInputElement).checked));
    renderOptionsEditor();
    renderPreview();
    return;
  }
  const delIdx = target.dataset.delOpt;
  if (delIdx !== undefined && state.options.length > 1) {
    const i = Number(delIdx);
    const [removed] = state.options.splice(i, 1);
    const source = sources.get(removed);
    if (source && loadedParsedQuotes.includes(source)) {
      importVersion++;
      loadedParsedQuotes = loadedParsedQuotes.filter((q) => q !== source);
      state.raw_preview = loadedParsedQuotes.map((q) => "=== " + q.filename + " ===\n" + q.raw_preview).join("\n\n");
      if (loadedParsedQuotes.length) showSources();
      else clearSources();
    }
    if (state.options.every((o) => o.hidden)) {
      const restored = state.options[0];
      restored.hidden = false;
      if (restored.plan_name) {
        state.plan_name = restored.plan_name;
        state.plan_theme = restored.plan_theme ?? "auto";
        state.is_multi_plan = false;
      }
    }
    syncPlanHeading();
    (state.matrix_rows || []).forEach((r) => {
      if (Array.isArray(r.values)) r.values.splice(i, 1);
    });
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
    sum_covered_myr: "",
    monthly_myr: "",
    annual_myr: "",
    recommended: false,
    highlights: [],
  });
  (state.matrix_rows || []).forEach((r) => {
    r.values = r.values || [];
    r.values.push("N/A");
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
    editCell(state, row, Number(target.dataset.mxCol), target.value.replace(/\s*\|\s*/g, "\n"));
    if (isCoverRow(row)) renderOptionsEditor();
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

function applyCashValueYears(yearStr: string): void {
  const lang: DocLang = state.doc_lang === "bm" ? "bm" : "en";
  const validation = validateCashValueYearsInput(yearStr, state.options || [], lang);
  const feedbackEl = el("cv-years-feedback");
  if (feedbackEl) {
    feedbackEl.textContent = validation.message;
    feedbackEl.classList.toggle("is-error", validation.isError);
  }
  if (!validation.validYears.length) return;

  state.show_cash_value = true;
  state.cash_value_years = validation.validYears.join(", ");
  el<HTMLInputElement>("f-cv-years").value = state.cash_value_years;
  state.matrix_rows = applyCashValueYearsToMatrix(state.matrix_rows || [], state.options || [], validation.validYears);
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
      {
        section: "Protection & Benefits",
        label: "Room & Board",
        values: fillAll("RM250 R&B\n(+20% every 5 yrs subject to no claims)\nMax R&B = RM500/Day"),
      },
      {
        section: "Protection & Benefits",
        label: "Deductible (Per Certificate Year)",
        values: fillAll("RM500 @ TGJ Hospital\nRM1,000 @ Non-TGJ Hospital"),
      },
      {
        section: "Protection & Benefits",
        label: "Outpatient Benefits",
        values: fillAll("5% Co-Takaful (up to RM500/Certificate Year)\n@ GE Panel Clinics / The Great Journey"),
      },
      {
        section: "Protection & Benefits",
        label: "Annual Limit / Lifetime Limit",
        values: fillAll("RM2,000,000/yr\nNo Lifetime Limit"),
      },
    ],
    evolusi: [
      {
        section: "Protection & Benefits",
        label: "Room & Board",
        values: fillAll("RM150 or RM200 R&B\n(+20% every 5 yrs subject to no claims)"),
      },
      {
        section: "Protection & Benefits",
        label: "Deductible (Per Certificate Year)",
        values: fillAll("RM500 / Certificate Year"),
      },
      {
        section: "Protection & Benefits",
        label: "Outpatient Benefits",
        values: fillAll("5% Co-Takaful (up to RM500/Certificate Year)\n@ GE Panel Clinics / The Great Journey"),
      },
      {
        section: "Protection & Benefits",
        label: "Annual Limit / Lifetime Limit",
        values: fillAll("RM1,500,000 - RM2,000,000/yr\nNo Lifetime Limit"),
      },
    ],
    shield: [
      { section: "Protection & Benefits", label: "Room & Board", values: fillAll("RM150/Day") },
      {
        section: "Protection & Benefits",
        label: "Overall Limit (OML)",
        values: fillAll("RM100k (Grows to RM300k; 20% Co-Takaful above)"),
      },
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
    state.plan_name,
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

function addPresetCustomNote(label: string, value: string): void {
  state.custom_fields = state.custom_fields || [];
  const exists = state.custom_fields.some((f) => f.label.trim().toLowerCase() === label.toLowerCase());
  if (exists) return;
  state.custom_fields.push({ label, value });
  renderCustomFieldsEditor();
  renderPreview();
}

el("btn-note-early-ci").addEventListener("click", () => {
  addPresetCustomNote("Early CI Cap", "Severity 25% up to RM50,000 | Severity 50% up to RM100,000");
});

el("btn-note-accel-ci").addEventListener("click", () => {
  addPresetCustomNote(
    "Accelerated CI Notice",
    "Claims under an accelerating CI rider reduce the Basic Death/TPD Sum Covered.",
  );
});

// Toolbar, Language, Layout, Zoom
function setDocLang(lang: string): void {
  const clean: DocLang = String(lang || "en").toLowerCase() === "bm" ? "bm" : "en";
  state.doc_lang = clean;
  document.querySelectorAll<HTMLButtonElement>("[data-lang-opt]").forEach((b) => {
    b.classList.toggle("active", b.dataset.langOpt === clean);
  });
  syncAdviceEditor(clean);
  renderMatrixEditor();
  renderDetectedRulesBar();
  const feedbackEl = el("cv-years-feedback");
  if (feedbackEl && feedbackEl.textContent) {
    const v = validateCashValueYearsInput(el<HTMLInputElement>("f-cv-years").value, state.options || [], clean);
    feedbackEl.textContent = v.message;
    feedbackEl.classList.toggle("is-error", v.isError);
  }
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
  document
    .querySelectorAll<HTMLButtonElement>("[data-orient]")
    .forEach((b) => b.classList.toggle("active", b.dataset.orient === state.orientation));
  renderPreview();
});
el("btn-present-zin").addEventListener("click", () => presentPanzoom?.zoomIn());
el("btn-present-zout").addEventListener("click", () => presentPanzoom?.zoomOut());
el("btn-present-zreset").addEventListener("click", () => renderPresentSheet());

el("present-sheet-host").addEventListener("click", (e) => {
  const cellEl = (e.target as HTMLElement).closest<HTMLElement>("[data-col-idx]");
  if (!cellEl || cellEl.hasAttribute("data-merged")) return;
  const idx = Number(cellEl.dataset.colIdx);
  if (!Number.isFinite(idx)) return;
  spotlightColIdx = spotlightColIdx === idx ? null : idx;
  updateSpotlight();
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
  document
    .querySelectorAll<HTMLButtonElement>("[data-mobile-pane]")
    .forEach((b) => b.classList.toggle("active", b.dataset.mobilePane === pane));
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
  const list = await listSavedQuotes(activeProfileId);
  const q = filter.trim().toLowerCase();
  const filtered = q
    ? list.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.client_name.toLowerCase().includes(q) ||
          item.plan_name.toLowerCase().includes(q),
      )
    : list;
  const box = el("saved-quotes-list");
  if (filtered.length === 0) {
    box.innerHTML =
      activeProfileId === GUEST_PROFILE_ID
        ? `<div class="status-msg" style="padding:12px 0;text-align:center;">Guest session active. Quotes are not saved in Guest Mode; switch to an advisor profile to save quotes.</div>`
        : `<div class="status-msg" style="padding:12px 0;text-align:center;">No saved client quotes yet. Click "Save Current" above to store this quote offline on your device.</div>`;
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
      </div>`,
    )
    .join("");
}

const quotesDialog = el<HTMLDialogElement>("quotes-dialog");
el("btn-open-quotes").addEventListener("click", async () => {
  el("more-menu").removeAttribute("open");
  el<HTMLInputElement>("f-quote-title").value =
    `${state.client_name || "Prospect"} - ${state.plan_name || "Quote"}`.trim();
  const qStatus = el("quotes-status");
  if (activeProfileId === GUEST_PROFILE_ID) {
    qStatus.textContent = "Guest session active. Switch to an advisor profile to save quotes.";
    qStatus.hidden = false;
  } else {
    qStatus.textContent = "";
    qStatus.hidden = true;
  }
  await renderSavedQuotesList();
  quotesDialog.showModal();
});
el("btn-close-quotes").addEventListener("click", () => quotesDialog.close());
el("btn-save-quote-now").addEventListener("click", async () => {
  const titleInput = el<HTMLInputElement>("f-quote-title");
  const title = titleInput.value;
  const qStatus = el("quotes-status");
  const res = await saveQuoteToLibrary(state, title, activeProfileId);
  let msg = "";
  if (res.reason === "guest") {
    msg = "Guest session active. Switch to an advisor profile to save quotes.";
  } else if (res.reason === "quota") {
    msg = "Browser storage is full. Could not save quote; delete older quotes to free space.";
  } else if (res.saved && res.renamedFrom && res.entry) {
    titleInput.value = res.entry.title;
    msg = `Saved as "${res.entry.title}" (kept earlier "${res.renamedFrom}").`;
  } else if (res.saved && res.entry) {
    msg = `Saved "${res.entry.title}" to offline Quotes library.`;
  }
  if (msg) {
    qStatus.textContent = msg;
    qStatus.hidden = false;
    el("decode-status").textContent = msg;
  }
  await renderSavedQuotesList(el<HTMLInputElement>("f-quote-search").value);
});
el<HTMLInputElement>("f-quote-search").addEventListener("input", (e) => {
  renderSavedQuotesList((e.target as HTMLInputElement).value);
});
el("saved-quotes-list").addEventListener("click", async (e) => {
  const target = e.target as HTMLElement;
  const loadId = target.dataset.loadQuote;
  if (loadId) {
    const list = await listSavedQuotes(activeProfileId);
    const found = list.find((item) => item.id === loadId);
    if (found) {
      const checked = safeParse(proposalSchema, found.state);
      if (!checked.success) {
        el("decode-status").textContent = "Invalid saved quote. Proposal unchanged.";
        return;
      }
      clearSources();
      state = checked.output;
      syncInputsFromState();
      el("decode-status").textContent = `Loaded saved quote "${found.title}".`;
      quotesDialog.close();
    }
    return;
  }
  const delId = target.dataset.delQuote;
  if (delId) {
    await deleteQuoteFromLibrary(delId, activeProfileId);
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
    concept_frame_key: "",
    advisor_note: "",
    advisor_note_bm: "",
    campaign_banner: "",
    campaign_banner_bm: "",
    show_branding: true,
    show_pillars: true,
    show_prepared_by: state.show_prepared_by !== false,
    advisor_name: state.advisor_name || "",
    agency_phone: state.agency_phone || JPOS_BRAND_ASSETS.defaultAgencyPhone,
    agency_address: state.agency_address || JPOS_BRAND_ASSETS.defaultAgencyAddress,
    custom_ge_logo: state.custom_ge_logo || "",
    custom_il_logo: state.custom_il_logo || "",
    show_cash_value: true,
    custom_fields: [],
    parse_warnings: [],
    options: [
      { label: "Option A", monthly_myr: "", annual_myr: "", sum_covered_myr: "", recommended: false, highlights: [] },
    ],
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
  clearSources();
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
    document
      .querySelectorAll<HTMLButtonElement>("[data-orient]")
      .forEach((b) => b.classList.toggle("active", b === btn));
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
    if (activeTab !== "sheet") el("sheet-overflow").hidden = true;
    el("tab-poster").classList.toggle("hidden", activeTab !== "poster");
    el("tab-pitch").classList.toggle("hidden", activeTab !== "pitch");
    if (activeTab === "sheet") scaleSheetToViewport();
  });
});

el("btn-export-pdf").addEventListener("click", () => exportPdf(state));
async function save(format: "png" | "word" | "share") {
  const snapshot = structuredClone(state);
  try {
    if (format === "png") await exportPoster(snapshot);
    else await (await import("./docx-exporter")).downloadDocx(snapshot, format === "share");
  } catch (error) {
    el("decode-status").textContent = "Export failed. " + String(error);
  }
}
el("btn-export-png").addEventListener("click", () => save("png"));
el("btn-export-docx").addEventListener("click", () => save("word"));
el("btn-share-docx").addEventListener("click", () => {
  el("more-menu").removeAttribute("open");
  void save("share");
});

el("btn-load-sample").addEventListener("click", () => {
  el("more-menu").removeAttribute("open");
  clearSources();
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

el("btn-restore-draft").addEventListener("click", () => {
  if (!pendingDraft) return;
  const checked = safeParse(proposalSchema, pendingDraft.state);
  if (checked.success) {
    clearSources();
    state = checked.output;
    hideDraftBanner();
    syncInputsFromState();
    el("decode-status").textContent = "Restored unsaved draft.";
  } else {
    hideDraftBanner();
    void clearDraft(activeProfileId);
  }
});

el("btn-dismiss-draft").addEventListener("click", () => {
  hideDraftBanner();
  void clearDraft(activeProfileId);
});

document.querySelectorAll<HTMLButtonElement>("[data-pitch-tpl]").forEach((btn) => {
  btn.addEventListener("click", () => {
    activePitchTemplate = (btn.dataset.pitchTpl as WhatsAppTemplateId) || "followup";
    document.querySelectorAll<HTMLButtonElement>("[data-pitch-tpl]").forEach((b) => {
      const isActive = b === btn;
      b.classList.toggle("active", isActive);
      b.setAttribute("aria-selected", isActive ? "true" : "false");
    });
    renderWhatsAppPitches(true, true);
  });
});

for (const id of ["f-meet-date-1", "f-meet-time-1", "f-meet-date-2", "f-meet-time-2", "f-meet-location", "f-meet-close-style"]) {
  const node = el(id);
  node?.addEventListener("input", () => renderWhatsAppPitches(true, true));
  node?.addEventListener("change", () => renderWhatsAppPitches(true, true));
}
document.querySelectorAll<HTMLButtonElement>("[data-meet-loc]").forEach((chip) => {
  chip.addEventListener("click", () => {
    const locInput = el<HTMLInputElement>("f-meet-location");
    if (locInput) {
      locInput.value = chip.dataset.meetLoc || "";
      renderWhatsAppPitches(true, true);
    }
  });
});

el<HTMLTextAreaElement>("pitch-en-pre").addEventListener("input", () => {
  pitchEnEdited = true;
});
el<HTMLTextAreaElement>("pitch-bm-pre").addEventListener("input", () => {
  pitchBmEdited = true;
});
el("btn-reset-en").addEventListener("click", () => renderWhatsAppPitches(true, false));
el("btn-reset-bm").addEventListener("click", () => renderWhatsAppPitches(false, true));

const posterLightbox = el<HTMLDialogElement>("poster-lightbox-dialog");
function openPosterLightbox(): void {
  renderPoster(el("poster-lightbox-host"), state);
  if (!posterLightbox.open) posterLightbox.showModal();
}
el("btn-expand-poster").addEventListener("click", openPosterLightbox);
el("poster-preview").addEventListener("click", openPosterLightbox);
el("btn-close-poster-lightbox").addEventListener("click", () => posterLightbox.close());
el("btn-lightbox-download").addEventListener("click", () => save("png"));

el("btn-copy-nb-prompt").addEventListener("click", () => {
  copyTextSafe(el<HTMLTextAreaElement>("nb-prompt-textarea").value, el("btn-copy-nb-prompt"), "Copy Prompt");
});
el("btn-copy-en").addEventListener("click", () => {
  copyTextSafe(el<HTMLTextAreaElement>("pitch-en-pre").value || "", el("btn-copy-en"), "Copy EN");
});
el("btn-copy-bm").addEventListener("click", () => {
  copyTextSafe(el<HTMLTextAreaElement>("pitch-bm-pre").value || "", el("btn-copy-bm"), "Copy BM");
});
el("btn-share-en").addEventListener("click", () => {
  shareTextOrCopy(el<HTMLTextAreaElement>("pitch-en-pre").value || "", el("btn-share-en"));
});
el("btn-share-bm").addEventListener("click", () => {
  shareTextOrCopy(el<HTMLTextAreaElement>("pitch-bm-pre").value || "", el("btn-share-bm"));
});

window.addEventListener("resize", () => renderPresentSheet());

// Agent Profiles & Shared PC Management
function getActiveProfile(): AgentProfile | null {
  if (activeProfileId === GUEST_PROFILE_ID) return null;
  return profilesCache.find((p) => p.id === activeProfileId) || profilesCache[0] || null;
}

function updateProfileButton(): void {
  const btn = el("btn-open-profiles");
  if (!btn) return;
  if (activeProfileId === GUEST_PROFILE_ID) {
    btn.textContent = "Guest";
    return;
  }
  const prof = getActiveProfile();
  const label = prof?.advisor_name || prof?.label || "Profile";
  btn.textContent = label.length > 14 ? `${label.slice(0, 13)}…` : label;
}

function applyProfileBrandingToState(prof: AgentProfile | null): void {
  if (!prof) {
    state.advisor_name = "";
    state.agency_phone = JPOS_BRAND_ASSETS.defaultAgencyPhone;
    state.agency_address = JPOS_BRAND_ASSETS.defaultAgencyAddress;
    state.custom_ge_logo = "";
    state.custom_il_logo = "";
    return;
  }
  state.advisor_name = prof.advisor_name || "";
  state.agency_phone = prof.agency_phone || JPOS_BRAND_ASSETS.defaultAgencyPhone;
  state.agency_address = prof.agency_address || JPOS_BRAND_ASSETS.defaultAgencyAddress;
  state.custom_ge_logo = prof.custom_ge_logo || "";
  state.custom_il_logo = prof.custom_il_logo || "";
}

function syncBrandingToActiveProfile(): void {
  const prof = getActiveProfile();
  if (!prof) return;
  prof.advisor_name = state.advisor_name || "";
  prof.agency_phone = state.agency_phone || JPOS_BRAND_ASSETS.defaultAgencyPhone;
  prof.agency_address = state.agency_address || JPOS_BRAND_ASSETS.defaultAgencyAddress;
  prof.custom_ge_logo = state.custom_ge_logo || "";
  prof.custom_il_logo = state.custom_il_logo || "";
  updateProfileButton();
  saveProfile(prof)
    .then((list) => {
      profilesCache = list;
    })
    .catch(() => {});
}

async function switchProfile(profileId: string): Promise<void> {
  if (activeProfileId !== GUEST_PROFILE_ID && draftAutoSaveArmed) {
    await saveDraft(state, activeProfileId);
  }
  activeProfileId = profileId;
  if (profileId !== GUEST_PROFILE_ID) {
    setActiveProfileId(profileId);
  }
  clearSources();
  hideDraftBanner();
  const prof = getActiveProfile();
  state = buildBlankState();
  applyProfileBrandingToState(prof);
  if (profileId !== GUEST_PROFILE_ID && !isSharedPcMode()) {
    const draft = await loadDraft(profileId);
    if (draft && safeParse(proposalSchema, draft.state).success) {
      showDraftBanner(draft);
    }
  }
  updateProfileButton();
  draftAutoSaveArmed = false;
  syncInputsFromState();
  draftAutoSaveArmed = true;
  el("decode-status").textContent =
    profileId === GUEST_PROFILE_ID
      ? "Started blank Guest session (nothing will be auto-saved)."
      : `Switched to profile "${prof?.label || "Advisor"}".`;
}

let editingProfileId: string | null = null;
const profilesDialog = el<HTMLDialogElement>("profiles-dialog");

async function renderProfilesList(): Promise<void> {
  profilesCache = await listProfiles();
  el<HTMLInputElement>("f-shared-pc-mode").checked = isSharedPcMode();
  const box = el("profiles-list");
  box.innerHTML = profilesCache
    .map((p) => {
      const isActive = p.id === activeProfileId;
      return `<div class="sq-card ${isActive ? "is-active-prof" : ""}">
        <div>
          <div class="sq-title">${escHtml(p.label)}${isActive ? " (Active)" : ""}</div>
          <div class="sq-meta">${escHtml(p.advisor_name || "No name set")} · ${escHtml(p.agency_phone || "")}</div>
        </div>
        <div class="sq-actions">
          ${!isActive ? `<button type="button" class="btn btn-sm btn-primary" data-prof-use="${escAttr(p.id)}">Use</button>` : ""}
          <button type="button" class="btn btn-sm" data-prof-edit="${escAttr(p.id)}">Edit</button>
          ${profilesCache.length > 1 ? `<button type="button" class="btn btn-sm btn-danger" data-prof-del="${escAttr(p.id)}">Del</button>` : ""}
        </div>
      </div>`;
    })
    .join("");
}

el("btn-open-profiles").addEventListener("click", async () => {
  el("more-menu").removeAttribute("open");
  editingProfileId = null;
  el<HTMLInputElement>("f-prof-label").value = "";
  el<HTMLInputElement>("f-prof-advisor").value = "";
  el<HTMLInputElement>("f-prof-phone").value = "";
  await renderProfilesList();
  profilesDialog.showModal();
});
el("btn-close-profiles").addEventListener("click", () => profilesDialog.close());
el("btn-done-profiles").addEventListener("click", () => profilesDialog.close());
el<HTMLInputElement>("f-shared-pc-mode").addEventListener("change", (e) => {
  setSharedPcMode((e.target as HTMLInputElement).checked);
});
el("btn-save-profile").addEventListener("click", async () => {
  const label = el<HTMLInputElement>("f-prof-label").value.trim();
  const advisor = el<HTMLInputElement>("f-prof-advisor").value.trim();
  const phone = el<HTMLInputElement>("f-prof-phone").value.trim();
  if (!label && !advisor) return;
  const existing = editingProfileId ? profilesCache.find((p) => p.id === editingProfileId) : null;
  const id = existing ? existing.id : `prof_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  profilesCache = await saveProfile({
    id,
    label: label || advisor,
    advisor_name: advisor || label,
    agency_phone: phone || existing?.agency_phone || JPOS_BRAND_ASSETS.defaultAgencyPhone,
    agency_address: existing?.agency_address || JPOS_BRAND_ASSETS.defaultAgencyAddress,
    custom_ge_logo: existing?.custom_ge_logo || "",
    custom_il_logo: existing?.custom_il_logo || "",
  });
  editingProfileId = null;
  el<HTMLInputElement>("f-prof-label").value = "";
  el<HTMLInputElement>("f-prof-advisor").value = "";
  el<HTMLInputElement>("f-prof-phone").value = "";
  await switchProfile(id);
  await renderProfilesList();
});
el("profiles-list").addEventListener("click", async (e) => {
  const t = e.target as HTMLElement;
  const useId = t.dataset.profUse;
  if (useId) {
    await switchProfile(useId);
    await renderProfilesList();
    return;
  }
  const editId = t.dataset.profEdit;
  if (editId) {
    const found = profilesCache.find((p) => p.id === editId);
    if (found) {
      editingProfileId = found.id;
      el<HTMLInputElement>("f-prof-label").value = found.label;
      el<HTMLInputElement>("f-prof-advisor").value = found.advisor_name;
      el<HTMLInputElement>("f-prof-phone").value = found.agency_phone;
      el<HTMLInputElement>("f-prof-label").focus();
    }
    return;
  }
  const delId = t.dataset.profDel;
  if (delId) {
    profilesCache = await deleteProfile(delId);
    activeProfileId = getActiveProfileId();
    updateProfileButton();
    await renderProfilesList();
  }
});
el("btn-guest-session").addEventListener("click", async () => {
  await switchProfile(GUEST_PROFILE_ID);
  profilesDialog.close();
});

// What's New / Patch Notes Modal
function formatInlineMarkdown(raw: string): string {
  return escHtml(raw)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

function renderChangelogMarkdown(md: string): string {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let inList = false;
  let inSubList = false;

  const closeLists = () => {
    if (inSubList) {
      out.push("</ul>");
      inSubList = false;
    }
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeLists();
      continue;
    }
    if (/^---+$/.test(trimmed)) {
      closeLists();
      out.push("<hr />");
      continue;
    }
    if (trimmed.startsWith("### ")) {
      closeLists();
      out.push(`<h3>${formatInlineMarkdown(trimmed.slice(4))}</h3>`);
      continue;
    }
    if (trimmed.startsWith("## ")) {
      closeLists();
      out.push(`<h2>${formatInlineMarkdown(trimmed.slice(3))}</h2>`);
      continue;
    }
    if (trimmed.startsWith("# ")) {
      closeLists();
      out.push(`<h1>${formatInlineMarkdown(trimmed.slice(2))}</h1>`);
      continue;
    }
    const subMatch = line.match(/^\s{2,}-\s+(.*)$/);
    if (subMatch) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      if (!inSubList) {
        out.push("<ul>");
        inSubList = true;
      }
      out.push(`<li>${formatInlineMarkdown(subMatch[1])}</li>`);
      continue;
    }
    if (trimmed.startsWith("- ")) {
      if (inSubList) {
        out.push("</ul>");
        inSubList = false;
      }
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${formatInlineMarkdown(trimmed.slice(2))}</li>`);
      continue;
    }
    closeLists();
    out.push(`<p>${formatInlineMarkdown(trimmed)}</p>`);
  }
  closeLists();
  return out.join("\n");
}

const changelogDialog = el<HTMLDialogElement>("changelog-dialog");
function openChangelogModal(): void {
  el("more-menu").removeAttribute("open");
  const body = el("changelog-body");
  if (body && !body.innerHTML.trim()) {
    body.innerHTML = renderChangelogMarkdown(changelogRaw);
  }
  changelogDialog.showModal();
}
el("btn-open-changelog").addEventListener("click", openChangelogModal);
el("more-version-label").addEventListener("click", openChangelogModal);
el("btn-close-changelog").addEventListener("click", () => changelogDialog.close());
el("btn-close-changelog-x").addEventListener("click", () => changelogDialog.close());

el("btn-debug-export").addEventListener("click", () => {
  if (!loadedParsedQuotes.length) return;
  const appVer = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "4.2.1";
  downloadRedactedDebugJson(loadedParsedQuotes, appVer);
});

el("btn-force-refresh").addEventListener("click", async () => {
  el("more-menu").removeAttribute("open");
  try {
    if (hasMeaningfulDraftContent(state)) {
      await saveDraft(state, activeProfileId);
    }
    sessionStorage.removeItem("jpos_sw_reloaded");
    sessionStorage.removeItem("jpos_css_healed");
    await swRegistration?.update().catch(() => {});
  } catch {
    // Ignore storage/SW errors before reload
  }
  window.location.reload();
});

el("btn-sw-update-now").addEventListener("click", async () => {
  try {
    if (hasMeaningfulDraftContent(state)) {
      await saveDraft(state, activeProfileId);
    }
    sessionStorage.setItem("jpos_sw_reloaded", "1");
  } catch {
    // Ignore
  }
  window.location.reload();
});

// Init (clean refresh + non-intrusive IndexedDB draft recovery)
async function boot(): Promise<void> {
  const appVer = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "4.2.1";
  const footerVer = el("editor-version-footer");
  if (footerVer) footerVer.textContent = `JPOS Studio · v${appVer} · Offline & PDPA-Safe`;
  const moreVer = el("more-version-label");
  if (moreVer) moreVer.textContent = `JPOS Studio · v${appVer}`;

  const params = new URLSearchParams(window.location.search);
  const qTheme = params.get("theme") || localStorage.getItem("jay_studio_theme") || "dark";
  setTheme(qTheme === "light" ? "light" : "dark");

  profilesCache = await ensureProfilesMigrated();
  activeProfileId = getActiveProfileId();
  if (!profilesCache.some((p) => p.id === activeProfileId)) {
    activeProfileId = profilesCache[0].id;
    setActiveProfileId(activeProfileId);
  }
  const activeProf = getActiveProfile();
  updateProfileButton();

  // Always start clean on refresh; never auto-hydrate the previous quote into the workspace.
  if (params.get("sample") === "1") {
    state = structuredClone(SAMPLE_STATE);
    applyProfileBrandingToState(activeProf);
  } else {
    state = buildBlankState();
    applyProfileBrandingToState(activeProf);
    if (!isSharedPcMode()) {
      const existingDraft = await loadDraft(activeProfileId);
      if (existingDraft && safeParse(proposalSchema, existingDraft.state).success) {
        showDraftBanner(existingDraft);
      }
    }
  }

  if (
    import.meta.env.PROD &&
    "serviceWorker" in navigator &&
    (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")
  ) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController) return;
      const cssApplied = Boolean(getComputedStyle(document.documentElement).getPropertyValue("--teal").trim());
      const alreadyReloaded = (() => {
        try {
          return sessionStorage.getItem("jpos_sw_reloaded") === "1";
        } catch {
          return false;
        }
      })();
      if ((!hasUnsavedEdits || !cssApplied) && !alreadyReloaded) {
        try {
          sessionStorage.setItem("jpos_sw_reloaded", "1");
        } catch {
          // Ignore
        }
        window.location.reload();
        return;
      }
      el("sw-update-banner")?.classList.remove("hidden");
      el("decode-status").textContent =
        "A newer version of JPOS Studio is ready. Tap 'Tap to Update' above to apply it.";
    });
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => {
        swRegistration = reg;
        if (reg.waiting) reg.waiting.postMessage({ type: "SKIP_WAITING" });
      })
      .catch(() => {});
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        void swRegistration?.update().catch(() => {});
      }
    });
  }

  const qOrient = params.get("orient");
  if (qOrient === "landscape" || qOrient === "portrait") state.orientation = qOrient;
  const qLang = params.get("lang");
  if (qLang === "bm" || qLang === "en") state.doc_lang = qLang;

  const qMode = params.get("mode");
  if (qMode === "wide" || params.get("wide") === "1") {
    document.body.classList.add("wide-preview");
    document
      .querySelectorAll<HTMLButtonElement>("[data-view-mode]")
      .forEach((b) => b.classList.toggle("active", b.dataset.viewMode === "wide"));
  }
  initSplitter(() => {
    if (activeTab === "sheet") scaleSheetToViewport();
  });
  draftAutoSaveArmed = false;
  syncInputsFromState();
  draftAutoSaveArmed = true;
  initQuickEdit(
    () => state,
    () => syncInputsFromState(),
  );
  initHelpDialog(() => {
    el("btn-load-sample").click();
  });

  const qTab = params.get("tab");
  if (qTab && ["sheet", "poster", "pitch"].includes(qTab)) {
    const tBtn = document.querySelector<HTMLButtonElement>(`.tab-btn[data-tab="${qTab}"]`);
    if (tBtn) tBtn.click();
  }
}

boot();
