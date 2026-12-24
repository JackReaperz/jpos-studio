import { html, render, nothing } from "lit";
import { live } from "lit/directives/live.js";
import type { ProposalState as Proposal, OptionItem as Option } from "./types";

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
  render(
    state.matrix_rows.map((row, i) => {
      const waiver = /waiver|pengecualian|provider/i.test(row.label);
      const deductible = /deductible|deduktibel|co-?takaful/i.test(row.label);
      return html`<div class="mx-card">
        <div class="mx-card-top">
          <div class="mx-card-meta-row">
            <span class="mx-drag-handle" title="Drag row">⋮⋮</span>
            <input
              class="mx-sec-input"
              list="mx-section-list"
              placeholder="Section"
              data-mx-row=${i}
              data-mx-key="section"
              .value=${live(row.section)}
            />
            <button class="btn btn-sm btn-danger mx-del-btn" data-del-mx=${i} title="Remove row">×</button>
          </div>
          <input
            class="mx-benefit-input"
            placeholder="Benefit / Feature Name"
            data-mx-row=${i}
            data-mx-key="label"
            .value=${live(row.label)}
          />
        </div>
        <div class="mx-card-vals">
          ${state.options.map((opt, j) => {
            const amount = opt.riders?.find((r) =>
              /\bt\s*p(?:ci|p)\b|\bil\s*pdd\b|provider|waiver|payor/i.test(r.name),
            )?.sum_covered_myr;
            const choices = [
              ["Included", "Included"],
              ["Not Inc.", "Not Included"],
              ["N/A", "N/A"],
            ];
            if (amount) choices.push(["RM Amt", "RM" + amount.toLocaleString("en-MY") + "/yr"]);
            return html`<div class="mx-val-box">
              <span class="mx-val-lbl">${opt.label.split(" - ")[0]}</span>
              <input
                class="mx-val-input"
                list=${deductible ? "mx-deductible-list" : nothing}
                placeholder=${deductible ? "e.g. RM500 / cert year" : "Not specified"}
                data-mx-row=${i}
                data-mx-col=${j}
                .value=${live((row.values[j] ?? "").replaceAll("\n", " | "))}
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
        html`<div class="custom-field">
          <input placeholder="Label" data-cf=${i} data-key="label" .value=${live(field.label)} />
          <input placeholder="Value" data-cf=${i} data-key="value" .value=${live(field.value)} />
          <button class="btn btn-sm btn-danger" data-del-cf=${i}>×</button>
        </div>`,
    ),
    host,
  );
}
