import { html, render } from "lit";
import { fmtRm, coverageText, getTerminology, visibleProposal } from "./proposal-renderer";
import type { ProposalState as Proposal } from "./types";
import { translate } from "./language";
import { download } from "./download";

export function renderPoster(host: HTMLElement, state: Proposal) {
  state = visibleProposal(state);
  const t = translate(state.doc_lang ?? "en");
  const terms = getTerminology(state.product_line);
  const differentPayments = new Set(state.options.map((o) => o.payment_term_years)).size > 1 || !state.payment_term;
  const wide = state.orientation === "landscape";
  render(
    html`<article class="quote-poster ${wide ? "wide" : ""}" lang=${state.doc_lang === "bm" ? "ms" : "en"}>
      <header>
        <small>ICON LEGACY · ${terms.operator}</small>
        <h2>${state.client_name} · ${state.plan_name || t("heading")}</h2>
        <div>${[state.payment_term, state.coverage_term].filter(Boolean).join(" · ")}</div>
      </header>
      <div class="quote-options">
        ${state.options.map(
          (opt, i) =>
            html` <section class=${opt.recommended ? "chosen" : ""}>
              <div class="quote-line">
                <strong>${opt.label}</strong>
                <b
                  >${fmtRm(opt.monthly_myr)}/${t("month")}${differentPayments && opt.payment_term_years ? " × " + opt.payment_term_years + " " + t("year") : ""}</b
                >
              </div>
              <div class="quote-line">
                <span
                  >${t(state.product_line === "conventional" ? "assured" : "cover")} ·
                  ${coverageText(state, i)}${!state.coverage_term && opt.coverage_term ? " · " + opt.coverage_term : ""}</span
                >
                <span>${fmtRm(opt.annual_myr)}/${t("year")}</span>
              </div>
              ${opt.recommended ? html`<em>★ ${t("recommended")}</em>` : null}
              <div>
                ${state.matrix_rows
                  .filter(
                    (row) =>
                      !/^Plan Overview|Projected Cash Value/i.test(row.section) &&
                      !/^Death (or|\/) (Total|TPD)/i.test(row.label) &&
                      row.values[i] &&
                      row.values[i] !== "-",
                  )
                  .slice(0, state.options.length > 3 ? 2 : 3)
                  .map((row) => row.label + " · " + row.values[i])
                  .join(" • ")}
              </div>
            </section>`,
        )}
      </div>
      <footer>
        <strong>${(state.advisor_name || "").trim() || (state.doc_lang === "bm" ? "Perunding Icon Legacy" : "Icon Legacy Advisor")} · Icon Legacy</strong>
        <div>${t("disclaimer")}</div>
      </footer>
    </article>`,
    host,
  );
}

export async function exportPoster(state: Proposal) {
  const { snapdom } = await import("@zumer/snapdom");
  const width = state.orientation === "landscape" ? 1600 : 1080;
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-20000px;top:0;container-type:inline-size;width:" + width + "px";
  document.body.append(host);
  try {
    renderPoster(host, state);
    const poster = host.querySelector<HTMLElement>(".quote-poster")!;
    await document.fonts.ready;
    const image = await snapdom(poster, { width, dpr: 1, embedFonts: true });
    download(await image.toBlob({ type: "png" }), state, "png");
  } finally {
    host.remove();
  }
}
