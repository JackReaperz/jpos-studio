import { html, render, nothing } from "lit";
import { live } from "lit/directives/live.js";
import {
  translateMatrixValue,
  translateOptionLabel,
  translateRowLabel,
  translateSectionLabel,
} from "./language";
import type { DocLang, ProposalState as Proposal, OptionItem as Option } from "./types";

export function optionsEditor(host: HTMLElement, options: Option[]) {
  render(
    options.map(
      (opt, i) =>
        html` <div class="opt-row-box ${opt.recommended ? "is-rec" : ""} ${opt.hidden ? "is-hidden-col" : ""}">
          <div class="opt-row-head">
            <span class="opt-drag-handle mx-drag-handle" title="Drag column">⋮⋮</span>
            <strong>Column ${i + 1} ${opt.plan_name || ""}</strong>
            <button type="button" class="btn btn-sm" data-toggle-hide=${i}>${opt.hidden ? "Show" : "Hide"}</button>
            <label><input type="checkbox" .checked=${live(opt.recommended)} data-rec=${i} /> Rec</label>
            <button type="button" class="btn btn-sm btn-danger" data-del-opt=${i}>×</button>
          </div>
          <div class="opt-mini-grid">
            <label class="field">Label<input data-opt=${i} data-key="label" .value=${live(opt.label)} /></label>
            ${(
              [
                ["monthly_myr", "Monthly"],
                ["annual_myr", "Annual"],
                ["sum_covered_myr", "Cover"],
              ] as const
            ).map(
              ([key, title]) =>
                html`<label class="field"
                  >${title} (RM)
                  <input
                    type="number"
                    step=${key === "sum_covered_myr" ? 1000 : 0.01}
                    data-opt=${i}
                    data-key=${key}
                    .value=${live(String(opt[key]))}
                /></label>`,
            )}
          </div>
        </div>`,
    ),
    host,
  );
}

export function matrixEditor(host: HTMLElement, state: Proposal) {
  const lang: DocLang = state.doc_lang === "bm" ? "bm" : "en";
  const isBm = lang === "bm";
  render(
    state.matrix_rows.map((row, i) => {
      const waiver = /waiver|pengecualian|provider/i.test(row.label);
      const deductible = /deductible|deduktibel|co-?takaful/i.test(row.label);
      const displaySec = isBm ? translateSectionLabel(row.section, lang) : row.section;
      const displayLabel = isBm ? translateRowLabel(row.label, lang) : row.label;
      return html`<div class="mx-card">
        <div class="mx-card-top">
          <div class="mx-card-meta-row">
            <span class="mx-drag-handle" title="Drag row">⋮⋮</span>
            <input
              class="mx-sec-input"
              list="mx-section-list"
              placeholder=${isBm ? "Bahagian" : "Section"}
              data-mx-row=${i}
              data-mx-key="section"
              .value=${live(displaySec)}
            />
            ${row.unmapped ? html`<span class="mx-unmapped-pill" title="Newly encountered rider - review or rename">Unmapped</span>` : nothing}
            <button class="btn btn-sm btn-danger mx-del-btn" data-del-mx=${i} title="Remove row">×</button>
          </div>
          <input
            class="mx-benefit-input"
            placeholder=${isBm ? "Nama Manfaat / Ciri" : "Benefit / Feature Name"}
            data-mx-row=${i}
            data-mx-key="label"
            .value=${live(displayLabel)}
          />
        </div>
        <div class="mx-card-vals">
          ${state.options.map((opt, j) => {
            const amount = opt.riders?.find((r) =>
              /\bt\s*p(?:ci|p)\b|\bil\s*pdd\b|provider|waiver|payor/i.test(r.name),
            )?.sum_covered_myr;
            const choices = isBm
              ? [
                  ["Termasuk", "Included"],
                  ["Tdk Tmsk", "Not Included"],
                  ["N/A", "N/A"],
                ]
              : [
                  ["Included", "Included"],
                  ["Not Inc.", "Not Included"],
                  ["N/A", "N/A"],
                ];
            if (amount) choices.push(["RM Amt", "RM" + amount.toLocaleString("en-MY") + "/yr"]);
            const optShort = translateOptionLabel(opt.label.split(" - ")[0], lang);
            const rawVal = (row.values[j] ?? "").replaceAll("\n", " | ");
            const displayVal = isBm ? translateMatrixValue(rawVal, lang) : rawVal;
            return html`<div class="mx-val-box">
              <span class="mx-val-lbl">${optShort}</span>
              <input
                class="mx-val-input"
                list=${deductible ? "mx-deductible-list" : nothing}
                placeholder=${deductible ? "e.g. RM500 / cert year" : isBm ? "Tidak dinyatakan" : "Not specified"}
                data-mx-row=${i}
                data-mx-col=${j}
                .value=${live(displayVal)}
              />
              ${
                waiver
                  ? html`<div class="mx-quick-pills">
                      ${choices.map(
                        ([label, val]) =>
                          html` <button class="mx-pill-btn" data-mx-quick=${i + ":" + j} data-val=${val}>
                            ${label}
                          </button>`,
                      )}
                    </div>`
                  : nothing
              }
            </div>`;
          })}
        </div>
      </div>`;
    }),
    host,
  );
}
export function notesEditor(host: HTMLElement, fields: Proposal["custom_fields"]) {
  render(
    fields.map(
      (field, i) =>
        html`<div class="custom-note-card">
          <div class="custom-note-head">
            <input
              class="custom-note-title"
              placeholder="Note Title (e.g. Early CI Cap)"
              data-cf=${i}
              data-key="label"
              .value=${live(field.label)}
            />
            <button type="button" class="btn btn-sm btn-danger" data-del-cf=${i} title="Remove note">×</button>
          </div>
          <textarea
            class="custom-note-body"
            rows="3"
            placeholder="Note details..."
            data-cf=${i}
            data-key="value"
            .value=${live(field.value)}
          ></textarea>
        </div>`,
    ),
    host,
  );
}
