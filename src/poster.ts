import { html, nothing, render } from "lit";
import {
  detectPlanArchetype,
  detectPromotion,
  extractStoryHighlights,
  fmtRm,
  formatAdvisorContact,
  getTerminology,
  resolvePlanTheme,
  sanitizeNoEmDash,
  visibleProposal,
  type PlanArchetype,
} from "./proposal-renderer";
import type { ProposalState as Proposal } from "./types";
import { translate, translateMetaValue, translateOptionLabel } from "./language";
import { download } from "./download";

const POSTER_STORY_HEADLINES: Record<PlanArchetype, { en: string; bm: string }> = {
  medical_shield: {
    en: "Shield Your Savings From Hospital Bills",
    bm: "Lindungi Simpanan Anda Daripada Bil Hospital",
  },
  wealth_legacy: {
    en: "Disciplined Wealth & Legacy Building",
    bm: "Pembinaan Kekayaan & Legasi Berdisiplin",
  },
  income_ci: {
    en: "Protect Your Income & Recovery Peace of Mind",
    bm: "Lindungi Pendapatan & Ketenangan Pemulihan",
  },
  child_milestone: {
    en: "Protect Their Health & Future Milestones",
    bm: "Lindungi Kesihatan & Masa Depan Anak",
  },
  universal_life: {
    en: "Protection Built Around Real-World Priorities",
    bm: "Perlindungan Dibina Mengikut Keutamaan Hidup",
  },
};

export function renderPoster(host: HTMLElement, rawState: Proposal) {
  const state = visibleProposal(rawState);
  const lang = state.doc_lang === "bm" ? "bm" : "en";
  const isBm = lang === "bm";
  const t = translate(lang);
  const terms = getTerminology(state.product_line);
  const theme = resolvePlanTheme(state);
  const wide = state.orientation === "landscape";
  const archetype = detectPlanArchetype(state);
  const storySub = POSTER_STORY_HEADLINES[archetype][lang];
  const promo = detectPromotion(state);
  const highlights = extractStoryHighlights(state, lang);
  const contactLine = formatAdvisorContact(state, lang);

  const profileBits = [
    state.client_name ? sanitizeNoEmDash(state.client_name) : "",
    state.age ? `ANB ${state.age} ${isBm ? "Thn" : "Yrs"}` : "",
    state.gender ? translateMetaValue(state.gender, lang) : "",
    state.payment_term ? translateMetaValue(state.payment_term, lang) : "",
  ].filter(Boolean);

  const posterStyle = `--poster-bg:${theme.bannerBg};--poster-header:${theme.headerBg};--poster-accent:${theme.accent};--poster-text:${theme.bannerText};`;

  render(
    html`<article
      class="quote-poster story-poster theme-${theme.id} ${wide ? "wide" : ""}"
      style=${posterStyle}
      lang=${isBm ? "ms" : "en"}
    >
      <header class="poster-hero-head">
        <div class="poster-top-row">
          <small>ICON LEGACY · ${terms.operator.toUpperCase()}</small>
          ${promo ? html`<span class="poster-promo-ribbon">${promo}</span>` : nothing}
        </div>
        <h2>${sanitizeNoEmDash(state.plan_name || t("heading"))}</h2>
        <div class="poster-story-sub">${storySub}</div>
        ${profileBits.length ? html`<div class="poster-profile-pill">${profileBits.join(" · ")}</div>` : nothing}
      </header>

      <div class="poster-impact-grid">
        ${highlights.map(
          (card) => html`
            <section class="poster-impact-card">
              <div class="pic-kicker">${card.kicker}</div>
              <strong class="pic-val">${card.value}</strong>
              <p class="pic-meaning">${card.meaning}</p>
            </section>
          `,
        )}
      </div>

      <div class="poster-tiers-wrap">
        <div class="poster-tiers-lbl">
          ${isBm ? "PILIHAN SUMBANGAN BULANAN" : "MONTHLY CONTRIBUTION OPTIONS"}
        </div>
        <div class="poster-tiers-strip">
          ${state.options.map((opt, idx) => {
            const shortLbl = translateOptionLabel(opt.label || `${isBm ? "Pilihan" : "Option"} ${idx + 1}`, lang)
              .split(" - ")[0]
              .trim();
            return html`
              <div class="poster-tier-chip ${opt.recommended ? "is-rec" : ""}">
                <span class="ptc-lbl">${shortLbl}${opt.recommended ? ` ★ ${t("recommended")}` : ""}</span>
                <b class="ptc-price">${fmtRm(opt.monthly_myr)}/${t("month")}</b>
              </div>
            `;
          })}
        </div>
      </div>

      <footer>
        <strong>${contactLine} · Icon Legacy</strong>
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
