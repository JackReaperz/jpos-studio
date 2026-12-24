import {
  CONCEPT_FRAMES,
  translate,
  translateCommonPhrase,
  translateCustomLabel,
  translateCustomValue,
  translateMetaValue,
  translateOptionLabel,
  translateRowLabel,
} from "./language";
import { isCoverRow } from "./quote-edits";
import { JPOS_BRAND_ASSETS } from "./brand-assets";
import { buildComparisonMatrix, detectPlanTheme, hasMultiplePlans } from "./mpos-parser";
import type {
  ComplianceFinding,
  ComplianceReport,
  DocLang,
  MatrixRow,
  OptionItem,
  PlanTheme,
  PlanThemeId,
  ProductLine,
  ProposalState,
} from "./types";

export const PLAN_THEMES: Record<Exclude<PlanThemeId, "auto">, PlanTheme> = {
  signature: {
    id: "signature",
    name: "i-Medi Signature (Navy & Bronze)",
    bannerBg: "#0B2239",
    bannerText: "#F5E1C0",
    featBg: "#0F2B46",
    featText: "#FFFFFF",
    headerBg: "#6E5536",
    headerText: "#FFFFFF",
    recHeaderBg: "#4E3A22",
    secBg: "#F3E8D2",
    secText: "#0B2239",
    khairatBg: "#0B2239",
    khairatText: "#FFFFFF",
    rowTint: "#FBF8F1",
    border: "#1E293B",
    accent: "#7C6445",
  },
  evolusi: {
    id: "evolusi",
    name: "i-Medi Evolusi (Forest Emerald & Champagne)",
    bannerBg: "#134E3A",
    bannerText: "#F5E6C4",
    featBg: "#185D46",
    featText: "#FFFFFF",
    headerBg: "#237357",
    headerText: "#FFFFFF",
    recHeaderBg: "#0F3D2D",
    secBg: "#E6F4EE",
    secText: "#0E3B2B",
    khairatBg: "#134E3A",
    khairatText: "#FFFFFF",
    rowTint: "#F5FBF8",
    border: "#1E293B",
    accent: "#185D46",
  },
  shield: {
    id: "shield",
    name: "i-Medi Shield (Icon Legacy Deep Teal)",
    bannerBg: "#073B42",
    bannerText: "#FFFFFF",
    featBg: "#0A4B54",
    featText: "#FFFFFF",
    headerBg: "#0E6973",
    headerText: "#FFFFFF",
    recHeaderBg: "#05333A",
    secBg: "#E1F2F4",
    secText: "#072B30",
    khairatBg: "#073B42",
    khairatText: "#FFFFFF",
    rowTint: "#F4FAFB",
    border: "#1E293B",
    accent: "#007C87",
  },
  chinta: {
    id: "chinta",
    name: "i-Great Chinta (Rosewood Burgundy & Ivory)",
    bannerBg: "#5B1A33",
    bannerText: "#FCE7F3",
    featBg: "#6E213F",
    featText: "#FFFFFF",
    headerBg: "#8F2D52",
    headerText: "#FFFFFF",
    recHeaderBg: "#4A1429",
    secBg: "#F9EBF0",
    secText: "#4A1429",
    khairatBg: "#5B1A33",
    khairatText: "#FFFFFF",
    rowTint: "#FDF8FA",
    border: "#1E293B",
    accent: "#8F2D52",
  },
  megaplus: {
    id: "megaplus",
    name: "i-Great Mega Plus (Midnight Navy & Burnished Gold)",
    bannerBg: "#14214D",
    bannerText: "#FDE68A",
    featBg: "#1B2C63",
    featText: "#FFFFFF",
    headerBg: "#8B5E12",
    headerText: "#FFFFFF",
    recHeaderBg: "#69450A",
    secBg: "#EEF2FF",
    secText: "#14214D",
    khairatBg: "#14214D",
    khairatText: "#FFFFFF",
    rowTint: "#F8FAFF",
    border: "#1E293B",
    accent: "#8B5E12",
  },
  nova: {
    id: "nova",
    name: "i-Great Nova (Deep Sapphire & Warm Copper)",
    bannerBg: "#0C3B66",
    bannerText: "#E0F2FE",
    featBg: "#114B80",
    featText: "#FFFFFF",
    headerBg: "#9A471E",
    headerText: "#FFFFFF",
    recHeaderBg: "#753312",
    secBg: "#E8F3FC",
    secText: "#0C3B66",
    khairatBg: "#0C3B66",
    khairatText: "#FFFFFF",
    rowTint: "#F5FAFF",
    border: "#1E293B",
    accent: "#114B80",
  },
  majestik: {
    id: "majestik",
    name: "i-Great Majestik (Imperial Indigo & Antique Gold)",
    bannerBg: "#25205C",
    bannerText: "#FEF3C7",
    featBg: "#2F2A72",
    featText: "#FFFFFF",
    headerBg: "#8C4A0E",
    headerText: "#FFFFFF",
    recHeaderBg: "#6A3608",
    secBg: "#F1F0FB",
    secText: "#25205C",
    khairatBg: "#25205C",
    khairatText: "#FFFFFF",
    rowTint: "#F9F9FD",
    border: "#1E293B",
    accent: "#8C4A0E",
  },
  multi: {
    id: "multi",
    name: "Multi-Plan Comparison (Per-Column Colors)",
    bannerBg: "#0F172A",
    bannerText: "#FFFFFF",
    featBg: "#1E293B",
    featText: "#FFFFFF",
    headerBg: "#334155",
    headerText: "#FFFFFF",
    recHeaderBg: "#0F172A",
    secBg: "#E2E8F0",
    secText: "#0F172A",
    khairatBg: "#0F172A",
    khairatText: "#FFFFFF",
    rowTint: "#F8FAFC",
    border: "#1E293B",
    accent: "#0F172A",
  },
};

export const ADVISORY_PILLARS = [
  { label: "Wealth Distribution Hibah", bg: "#DCFCE7", border: "#15803D" },
  { label: "Business Insurance", bg: "#DBEAFE", border: "#1D4ED8" },
  { label: "Savings & Investment", bg: "#FEF3C7", border: "#B45309" },
  { label: "Retirement Planning", bg: "#E5E7EB", border: "#374151" },
  { label: "Debt Cancellation", bg: "#FFEDD5", border: "#C2410C" },
  { label: "Child Education", bg: "#E0E7FF", border: "#4338CA" },
] as const;

const defaultComparison = /^Multi-Plan (Insurance|Takaful) Comparison$/i;

export function setPlanTitle(state: ProposalState, title: string) {
  state.plan_name = title;
  if (isMultiPlanState(state)) {
    state.comparison_title = defaultComparison.test(title.trim()) ? undefined : title.trim() || undefined;
  }
}

export function visiblePlan(state: ProposalState) {
  const visible = state.options.filter((o) => !o.hidden && o.plan_name);
  const multi = hasMultiplePlans(visible);
  const wasMulti = state.is_multi_plan || defaultComparison.test(state.plan_name);
  const single = visible[0];
  if (!multi && single && wasMulti) {
    return {
      is_multi_plan: false,
      plan_theme: state.plan_theme && state.plan_theme !== "auto" ? state.plan_theme : ("auto" as const),
      plan_name: single.plan_name!,
    };
  }
  if (multi) {
    return {
      is_multi_plan: true,
      plan_theme: !state.plan_theme || state.plan_theme === "auto" ? ("multi" as const) : state.plan_theme,
      plan_name:
        state.comparison_title ||
        (state.product_line === "takaful" ? "Multi-Plan Takaful Comparison" : "Multi-Plan Insurance Comparison"),
    };
  }
  return { is_multi_plan: false, plan_theme: state.plan_theme || ("auto" as const), plan_name: state.plan_name };
}

export function isMultiPlanState(state: ProposalState) {
  return visiblePlan(state).is_multi_plan;
}

export function resolvePlanTheme(state: ProposalState): PlanTheme {
  const explicit = visiblePlan(state).plan_theme;
  if (explicit && explicit !== "auto" && PLAN_THEMES[explicit]) {
    return PLAN_THEMES[explicit];
  }
  if (isMultiPlanState(state)) {
    return PLAN_THEMES.multi;
  }
  const allRiders = (state?.options || []).flatMap((o) => o.riders || []);
  const detected = detectPlanTheme(state?.plan_name, allRiders);
  return PLAN_THEMES[detected] || PLAN_THEMES.shield;
}

export function resolveOptionTheme(opt: OptionItem, fallbackTheme: PlanTheme, isMulti: boolean): PlanTheme {
  if (!isMulti) return fallbackTheme;
  const optThemeId = opt.plan_theme || (opt.plan_name ? detectPlanTheme(opt.plan_name, opt.riders) : null);
  return optThemeId && PLAN_THEMES[optThemeId] ? PLAN_THEMES[optThemeId] : fallbackTheme;
}

export function sanitizeNoEmDash(val: unknown): string {
  return String(val === null || val === undefined ? "" : val).replace(/\u2014/g, " - ");
}

function esc(val: unknown): string {
  return sanitizeNoEmDash(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escMultiline(val: unknown): string {
  return esc(val).replace(/\n/g, "<br />");
}

export function fmtRm(amount: unknown): string {
  if (amount === null || amount === undefined || amount === "") return "-";
  if (typeof amount === "string") {
    const trimmed = amount.trim();
    if (!trimmed) return "-";
    const cleaned = trimmed.replace(/RM/gi, "").replace(/,/g, "").trim();
    const num = Number(cleaned);
    if (!Number.isFinite(num)) return sanitizeNoEmDash(trimmed);
    return Number.isInteger(num)
      ? `RM${num.toLocaleString("en-MY")}`
      : `RM${num.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  const num = Number(amount);
  if (!Number.isFinite(num)) return "-";
  return Number.isInteger(num)
    ? `RM${num.toLocaleString("en-MY")}`
    : `RM${num.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function getTerminology(productLine?: ProductLine) {
  const line: ProductLine =
    String(productLine || "takaful")
      .trim()
      .toLowerCase() === "conventional"
      ? "conventional"
      : "takaful";
  if (line === "conventional") {
    return {
      line,
      operator: "Great Eastern Life Malaysia",
      category: "Personal Life Insurance",
      costEn: "Premium",
      costEnLower: "premium",
      costBm: "Premium",
      costBmLower: "premium",
      docEn: "Policy",
      docBm: "Polisi",
      coverLabel: "Sum Assured",
      holderEn: "Life Assured",
      planKind: "ILP",
      identityEn: "Life Insurance Advisor representing Great Eastern Life Malaysia",
      identityBm: "Penasihat Insurans Hayat mewakili Great Eastern Life Malaysia",
      disclaimerEn:
        "Prepared by Icon Legacy Advisor | Life Insurance Advisor representing Great Eastern Life Malaysia. For educational & illustration summary purposes only. Actual benefits, waiting periods, exclusions, and premiums depend on individual underwriting and the official Product Disclosure Sheet (PDS) & Sales Illustration. Projected Investment-Linked (ILP) cash values are NOT guaranteed.",
      disclaimerBm:
        "Disediakan oleh Perunding Icon Legacy | Penasihat Insurans Hayat mewakili Great Eastern Life Malaysia. Untuk tujuan pendidikan & ringkasan ilustrasi sahaja. Manfaat sebenar, tempoh menunggu, pengecualian dan premium tertakluk kepada pengunderaitan individu serta Helaian Pendedahan Produk (PDS) rasmi.",
    };
  }
  return {
    line,
    operator: "Great Eastern Takaful",
    category: "Personal Takaful",
    costEn: "Contribution",
    costEnLower: "contribution",
    costBm: "Sumbangan",
    costBmLower: "sumbangan",
    docEn: "Certificate",
    docBm: "Sijil",
    coverLabel: "Sum Covered",
    holderEn: "Participant",
    planKind: "ILTP",
    identityEn: "Registered Takaful Intermediary representing Great Eastern Takaful",
    identityBm: "Perunding Takaful Berdaftar mewakili Great Eastern Takaful",
    disclaimerEn:
      "Prepared by Icon Legacy Advisor | Registered Takaful Intermediary representing Great Eastern Takaful. For educational & illustration summary purposes only. Actual benefits, waiting periods, exclusions, and contributions depend on individual underwriting and the official Product Disclosure Sheet (PDS) & Benefit Illustration. Projected ILTP cash values are NOT guaranteed.",
    disclaimerBm:
      "Disediakan oleh Perunding Icon Legacy | Perunding Takaful Berdaftar mewakili Great Eastern Takaful. Untuk tujuan pendidikan & ringkasan ilustrasi sahaja. Manfaat sebenar, tempoh menunggu, pengecualian dan sumbangan tertakluk kepada pengunderaitan individu serta Helaian Pendedahan Produk (PDS) rasmi.",
  };
}

export function checkCompliance(text: string, productLine?: ProductLine): ComplianceReport {
  const src = String(text || "");
  const line: ProductLine =
    String(productLine || "takaful").toLowerCase() === "conventional" ? "conventional" : "takaful";
  const findings: ComplianceFinding[] = [];

  const hardGeneral: Array<[RegExp, string, string]> = [
    [
      /\bmotor\s+(?:takaful|insurance)\b/gi,
      "OUT_OF_SCOPE_GENERAL",
      "General Takaful (motor) is outside Personal Takaful scope.",
    ],
    [/\bcar\s+insurance\b/gi, "OUT_OF_SCOPE_GENERAL", "Car insurance is outside Personal Takaful scope."],
    [/\broadtax\b/gi, "OUT_OF_SCOPE_GENERAL", "Roadtax/motor renewal is outside Personal Takaful scope."],
    [
      /\bfire\s+(?:takaful|insurance)\b/gi,
      "OUT_OF_SCOPE_GENERAL",
      "Fire/home general Takaful is outside Personal Takaful scope.",
    ],
    [
      /\btravel\s+(?:takaful|insurance)\b/gi,
      "OUT_OF_SCOPE_GENERAL",
      "Travel Takaful is outside Personal Takaful scope.",
    ],
  ];
  const hardMisleading: Array<[RegExp, string, string]> = [
    [/\bguaranteed\s+returns?\b/gi, "MISLEADING_CLAIM", "BNM/MTA prohibit claiming guaranteed investment returns."],
    [/\bdijamin\s+untung\b/gi, "MISLEADING_CLAIM", "BNM/MTA prohibit claiming guaranteed profits ('dijamin untung')."],
    [/\bpasti\s+untung\b/gi, "MISLEADING_CLAIM", "BNM/MTA prohibit claiming certain profits."],
    [/\brisk[-\s]?free\b/gi, "MISLEADING_CLAIM", "Do not claim plans are risk-free."],
    [/\bbebas\s+risiko\b/gi, "MISLEADING_CLAIM", "Do not claim plans are risk-free."],
    [
      /\b100%\s+cover(?:s|ed)?\s+everything\b/gi,
      "MISLEADING_CLAIM",
      "Avoid absolute coverage claims; waiting periods apply.",
    ],
    [/\bno\s+exclusions?\b/gi, "MISLEADING_CLAIM", "All plans carry underwriting terms and exclusions."],
    [
      /\bfree\s+(?:medical\s+card|takaful|insurance|coverage)\b/gi,
      "MISLEADING_CLAIM",
      "Avoid misleading 'free' coverage claims.",
    ],
    [/\btakaful\s+percuma\b/gi, "MISLEADING_CLAIM", "Avoid misleading 'takaful percuma' claims."],
    [
      /\b(?:guaranteed|confirm)\s+(?:approval|lulus)\b/gi,
      "MISLEADING_CLAIM",
      "Underwriting approval is never guaranteed.",
    ],
  ];
  const warnFear: Array<[RegExp, string, string]> = [
    [
      /\b(?:die\s+tomorrow|mati\s+esok|before\s+it'?s\s+too\s+late|last\s+chance\s+today)\b/gi,
      "HIGH_PRESSURE_FEAR",
      "Avoid fear-mongering or high-pressure urgency.",
    ],
  ];

  const scan = (rules: Array<[RegExp, string, string]>, severity: "error" | "warning") => {
    for (const [re, code, message] of rules) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src)) !== null) {
        findings.push({ severity, code, message, match: m[0] });
      }
    }
  };

  scan(hardGeneral, "error");
  scan(hardMisleading, "error");
  scan(warnFear, "warning");

  if (line === "takaful") {
    scan(
      [
        [/\bpremiums?\b/gi, "CONVENTIONAL_TERM", "Use 'contribution' / 'sumbangan' instead of 'premium' for Takaful."],
        [/\bpolic(?:y|ies)\b/gi, "CONVENTIONAL_TERM", "Use 'certificate' / 'sijil' instead of 'policy' for Takaful."],
        [/\binsured\b/gi, "CONVENTIONAL_TERM", "Use 'participant' / 'peserta' instead of 'insured' for Takaful."],
        [/\binsurer\b/gi, "CONVENTIONAL_TERM", "Use 'Takaful operator' instead of 'insurer'."],
      ],
      "warning",
    );
  } else {
    scan(
      [
        [
          /\bhibah\s+takaful\b/gi,
          "TAKAFUL_TERM_IN_CONVENTIONAL",
          "Use nomination/trust terms instead of 'Hibah Takaful' for Conventional Life.",
        ],
        [
          /\bsumbangan\b/gi,
          "TAKAFUL_TERM_IN_CONVENTIONAL",
          "Use 'premium' instead of 'sumbangan' for Conventional Life.",
        ],
        [
          /\bsijil\s+takaful\b/gi,
          "TAKAFUL_TERM_IN_CONVENTIONAL",
          "Use 'policy' / 'polisi' instead of 'sijil takaful'.",
        ],
        [
          /\b(?:shariah[-\s]?compliant|patuh\s+syariah)\b/gi,
          "TAKAFUL_TERM_IN_CONVENTIONAL",
          "Do not label Conventional Life as Shariah-compliant.",
        ],
      ],
      "warning",
    );
  }

  const nricRe = /\b\d{6}-?\d{2}-?\d{4}\b/g;
  let nm: RegExpExecArray | null;
  while ((nm = nricRe.exec(src)) !== null) {
    findings.push({
      severity: "error",
      code: "PDPA_NRIC_EXPOSURE",
      message: "Raw Malaysian NRIC detected. Mask or remove for PDPA safety.",
      match: nm[0],
    });
  }

  if (/\u2014/.test(src)) {
    findings.push({
      severity: "warning",
      code: "STYLE_EM_DASH",
      message: "Em dash detected. Style rule requires zero em dashes anywhere.",
      match: "(em dash)",
    });
  }

  const errors = findings.filter((f) => f.severity === "error");
  const warnings = findings.filter((f) => f.severity === "warning");
  const status = errors.length > 0 ? "FAIL" : warnings.length > 0 ? "WARN" : "PASS";
  return { status, product_line: line, error_count: errors.length, warning_count: warnings.length, findings };
}

function isGapValue(val: unknown): boolean {
  const s = String(val === null || val === undefined ? "" : val).trim();
  return (
    !s ||
    s === "-" ||
    /^not\s*included$/i.test(s) ||
    /^tidak\s*termasuk$/i.test(s) ||
    /^no$/i.test(s) ||
    /^none$/i.test(s)
  );
}

function formatMatrixCell(rawVal: unknown, lang: DocLang): string {
  const isBm = lang === "bm";
  const s = String(rawVal === null || rawVal === undefined ? "" : rawVal).trim();
  if (/^n\/?a$/i.test(s) || /^tidak\s*berkenaan$/i.test(s)) {
    return `<span class="gap-pill">${isBm ? "Tidak Berkenaan" : "N/A"}</span>`;
  }
  if (!s || s === "-") return "-";
  if (isGapValue(s)) {
    return `<span class="gap-pill">${isBm ? "Tidak Termasuk" : "Not Included"}</span>`;
  }
  if (/^(included|yes|true|termasuk|\u2713)$/i.test(s)) {
    return `<span class="inc-pill">&#10003; ${isBm ? "Termasuk" : "Included"}</span>`;
  }
  return `<span class="val-strong">${escMultiline(isBm ? translateCommonPhrase(s, lang) : s)}</span>`;
}

function shouldMergeRowCells(row: MatrixRow, options: OptionItem[]): boolean {
  if (!options || options.length <= 1) return false;
  const lbl = String(row.label || "");
  const autoMergeEligible = /khairat|compassionate|deductible|outpatient|early\s+enhancer|investment\s+booster/i.test(
    lbl,
  );
  if (!autoMergeEligible && !row.merge_same) return false;
  const vals = options.map((_, i) => String((row.values && row.values[i]) || "").trim());
  if (!vals[0] || isGapValue(vals[0])) return false;
  const norm0 = vals[0].toLowerCase().replace(/\s+/g, " ");
  return vals.every((v) => v.toLowerCase().replace(/\s+/g, " ") === norm0);
}

function translateSectionLabel(section: string, lang: DocLang): string {
  const s = String(section || "Protection & Benefits").trim();
  if (lang !== "bm") return s;
  return translate(lang)("sections." + s.toUpperCase().replaceAll(".", "_"), { defaultValue: s });
}

function getResolvedMatrixRows(state: ProposalState, options: OptionItem[]): MatrixRow[] {
  if (Array.isArray(state.matrix_rows)) {
    return state.matrix_rows;
  }
  return buildComparisonMatrix(
    options,
    state.product_line,
    state.coverage_term,
    state.show_cash_value,
    null,
    state.plan_name,
  );
}

function formatSmokerDisplay(raw: string, isBm: boolean): string {
  const s = String(raw || "").trim();
  if (!s) return isBm ? "Perokok: N/A" : "Smoker: N/A";
  if (/^(?:yes|smoker|ya|perokok|true)$/i.test(s)) return isBm ? "Perokok" : "Smoker";
  if (/^(?:no|non[-\s]?smoker|tidak|bukan\s*perokok|false)$/i.test(s)) return isBm ? "Bukan Perokok" : "Non-Smoker";
  return s;
}

function getVisibleOptionPairs(state: ProposalState): Array<{ opt: OptionItem; origIdx: number }> {
  const raw = Array.isArray(state.options) ? state.options.slice(0, 5) : [];
  const visible = raw.map((opt, origIdx) => ({ opt, origIdx })).filter((pair) => !pair.opt.hidden);
  return visible;
}

export function coverageText(state: ProposalState, index: number) {
  const opt = state.options[index];
  const row = state.matrix_rows.find(isCoverRow);
  if (row) return row.values[index]?.trim() || "-";
  return opt.plan_theme === "majestik" ? "-" : fmtRm(opt.sum_covered_myr);
}

export function formatAdvisorContact(state: ProposalState, lang?: DocLang): string {
  const isBm = (lang ?? state.doc_lang) === "bm";
  const name = sanitizeNoEmDash(state.advisor_name || "").trim();
  const phone = sanitizeNoEmDash(state.agency_phone || JPOS_BRAND_ASSETS.defaultAgencyPhone || "").trim();
  if (!name) {
    return `Tel: ${phone}`;
  }
  const prefix = state.show_prepared_by !== false ? (isBm ? "Disediakan oleh: " : "Prepared by: ") : "";
  return phone ? `${prefix}${name} · ${phone}` : `${prefix}${name}`;
}

export function resolveAdvisorNote(state: ProposalState, lang?: DocLang): string {
  const isBm = (lang ?? state.doc_lang) === "bm";
  const frame = state.concept_frame_key ? CONCEPT_FRAMES[state.concept_frame_key] : undefined;
  if (isBm) {
    if (state.advisor_note_bm && state.advisor_note_bm.trim()) return state.advisor_note_bm;
    if (frame) return frame.bm;
    return state.advisor_note || "";
  }
  if (frame) {
    if (state.advisor_note && state.advisor_note.trim() && state.advisor_note.trim() !== frame.bm) {
      return state.advisor_note;
    }
    return frame.en;
  }
  return state.advisor_note || "";
}

export function visibleProposal(state: ProposalState): ProposalState {
  const pairs = getVisibleOptionPairs(state);
  return {
    ...state,
    ...visiblePlan(state),
    options: pairs.map((p) => p.opt),
    matrix_rows: getResolvedMatrixRows(state, state.options).map((row) => ({
      ...row,
      values: pairs.map((p) => row.values[p.origIdx] ?? ""),
    })),
  };
}

export function buildSummarySheetHtml(state: ProposalState, opts?: { forWord?: boolean }): string {
  const forWord = Boolean(opts?.forWord);
  state = visibleProposal(state);
  const terms = getTerminology(state.product_line);
  const isMulti = isMultiPlanState(state);
  const theme = resolvePlanTheme(state);
  const lang: DocLang = String(state.doc_lang || "en").toLowerCase() === "bm" ? "bm" : "en";
  const isBm = lang === "bm";
  const isLandscape = state.orientation === "landscape";
  const { options, matrix_rows: matrixRows } = state;
  const customFields = (state.custom_fields || []).filter((f) => f && (f.label || f.value));

  const profileBits = [
    state.age ? `ANB: ${esc(state.age)} ${isBm ? "Tahun" : "Yrs"}` : "ANB: N/A",
    state.gender ? esc(translateMetaValue(state.gender, lang)) : "",
    esc(formatSmokerDisplay(state.smoker, isBm)),
    state.occupation_class ? esc(translateMetaValue(state.occupation_class, lang)) : "",
  ].filter(Boolean);

  const metaBits = [
    state.payment_term ? `${isBm ? "Bayaran" : "Pay Mode"}: ${esc(translateMetaValue(state.payment_term, lang))}` : "",
    state.illustration_date ? `${isBm ? "Tarikh" : "Date"}: ${esc(state.illustration_date)}` : "",
  ].filter(Boolean);

  const usePerColColors = theme.id === "multi";
  const thOptionsHtml = options
    .map((opt, idx) => {
      const isRec = Boolean(opt.recommended);
      const colTheme = resolveOptionTheme(opt, theme, usePerColColors);
      const colBg = usePerColColors ? colTheme.bannerBg : isRec ? theme.recHeaderBg : theme.headerBg;
      const colTxt = usePerColColors ? colTheme.bannerText : theme.headerText;
      const inlineStyle = usePerColColors ? `style="background:${colBg};color:${colTxt};"` : "";
      const planBadge =
        isMulti && opt.plan_name
          ? `<span class="opt-plan-pill" style="background:${usePerColColors ? colTheme.headerBg : theme.bannerBg};color:${usePerColColors ? colTheme.headerText : theme.bannerText};">${esc(opt.plan_name)}</span>`
          : "";
      const optLabel = translateOptionLabel(opt.label || `${isBm ? "Pilihan" : "Option"} ${idx + 1}`, lang);
      return `<th class="opt-th ${isRec ? "is-rec-col" : ""}" data-col-idx="${idx}" data-qe="option" ${inlineStyle}>
        <div class="opt-th-top">
          ${planBadge}
          <span class="opt-th-lbl" ${usePerColColors ? `style="color:${colTxt};"` : ""}>${esc(optLabel)}</span>
          ${isRec ? `<span class="rec-tag">${isBm ? "CADANGAN TERBAIK" : "RECOMMENDED"}</span>` : ""}
        </div>
        <div class="opt-th-price" ${usePerColColors ? `style="color:${colTxt};"` : ""}>${esc(fmtRm(opt.monthly_myr))}<span>${isBm ? "/bln" : "/mo"}</span></div>
        <div class="opt-th-yr" ${usePerColColors ? `style="color:${colTxt};"` : ""}>${esc(fmtRm(opt.annual_myr))}${isBm ? "/thn" : "/yr"}</div>
      </th>`;
    })
    .join("");

  let lastSection: string | null = null;
  const totalCols = 1 + Math.max(1, options.length);
  const tbodyRows: string[] = [];

  matrixRows.forEach((row, rIdx) => {
    const sec = translateSectionLabel(row.section || "Protection & Benefits", lang);
    if (sec !== lastSection) {
      lastSection = sec;
      tbodyRows.push(`<tr class="sec-divider-row"><td colspan="${totalCols}">${esc(sec)}</td></tr>`);
    }
    const isKhairat = /khairat|compassionate/i.test(String(row.label || ""));
    const displayRowLabel = translateRowLabel(row.label || (isBm ? "Manfaat" : "Benefit"), lang);
    if (shouldMergeRowCells(row, options)) {
      const firstVal = Array.isArray(row.values) ? row.values[0] : "";
      tbodyRows.push(
        `<tr class="${isKhairat ? "khairat-row" : ""}"><td class="feat-col">${escMultiline(displayRowLabel)}</td><td colspan="${options.length}" class="merged-cell" data-qe="matrix_cell" data-row-idx="${rIdx}" data-col-idx="0" data-merged="1">${formatMatrixCell(firstVal, lang)}</td></tr>`,
      );
      return;
    }
    const cellsHtml = options
      .map((opt, idx) => {
        const isRec = Boolean(opt.recommended);
        const raw = Array.isArray(row.values) ? row.values[idx] : "";
        return `<td class="${isRec ? "is-rec-col" : ""}" data-col-idx="${idx}" data-qe="matrix_cell" data-row-idx="${rIdx}">${formatMatrixCell(raw, lang)}</td>`;
      })
      .join("");

    tbodyRows.push(
      `<tr class="${isKhairat ? "khairat-row" : ""}"><td class="feat-col">${escMultiline(displayRowLabel)}</td>${cellsHtml}</tr>`,
    );
  });

  const customHtml =
    customFields.length > 0
      ? `<div class="sheet-notes-strip">${customFields
          .map(
            (f) =>
              `<span><strong>${esc(translateCustomLabel(f.label, lang))}:</strong> ${esc(translateCustomValue(f.value, lang))}</span>`,
          )
          .join("  |  ")}</div>`
      : "";

  const bannerText = isBm ? state.campaign_banner_bm || state.campaign_banner : state.campaign_banner;
  const promoHtml = bannerText
    ? `<div class="sheet-campaign-strip"><strong>${isBm ? "Info Kempen" : "Campaign"}:</strong> ${esc(bannerText)}</div>`
    : "";

  const advisorName = (state.advisor_name || "").trim() || (isBm ? "Perunding Icon Legacy" : "Icon Legacy Advisor");
  const resolvedAdvice = resolveAdvisorNote(state, lang);
  const takeawayHtml = resolvedAdvice
    ? `<div class="sheet-takeaway-strip" data-qe="advisor_note"><strong>${isBm ? "Nasihat Terbaik" : "Best Advice"}:</strong> ${esc(resolvedAdvice)}</div>`
    : "";

  const pillarsHtml =
    state.show_pillars !== false
      ? forWord
        ? `<table class="docx-pillars-table"><tr>${ADVISORY_PILLARS.map(
            (p) =>
              `<td class="pillar-pill" style="background-color:${p.bg};border:1pt solid ${p.border};color:#0F172A;">${esc(p.label)}</td>`,
          ).join("")}</tr></table>`
        : `<div class="sheet-pillars-strip">${ADVISORY_PILLARS.map(
            (p) => `<div class="pillar-pill" style="background:${p.bg};border-color:${p.border};">${esc(p.label)}</div>`,
          ).join("")}</div>`
      : "";

  const showBrand = state.show_branding !== false;
  const geSrc = state.custom_ge_logo || JPOS_BRAND_ASSETS.greatEasternPng || "";
  const ilSrc = state.custom_il_logo || JPOS_BRAND_ASSETS.iconLegacyPng || "";
  const agAddr = state.agency_address || JPOS_BRAND_ASSETS.defaultAgencyAddress;
  const contactLine = formatAdvisorContact(state, lang);

  const brandStripHtml =
    showBrand && (geSrc || ilSrc)
      ? forWord
        ? `<table class="docx-brand-table"><tr>
            <td class="docx-brand-ge">${geSrc ? `<img class="brand-ge-img" src="${esc(geSrc)}" alt="Great Eastern" />` : esc(terms.operator)}</td>
            <td class="docx-brand-il">${ilSrc ? `<img class="brand-il-img" src="${esc(ilSrc)}" alt="Icon Legacy" />` : "Icon Legacy"}</td>
            <td class="docx-brand-contact">
              <div class="bc-tel">${esc(contactLine)}</div>
              <div class="bc-addr">${esc(agAddr)}</div>
            </td>
          </tr></table>`
        : `<div class="sheet-brand-strip">
          <div class="brand-ge-slot">${geSrc ? `<img class="brand-ge-img" src="${esc(geSrc)}" alt="Great Eastern" />` : esc(terms.operator)}</div>
          <div class="brand-il-slot">${ilSrc ? `<img class="brand-il-img" src="${esc(ilSrc)}" alt="Icon Legacy" />` : "Icon Legacy"}</div>
          <div class="brand-contact-slot">
            <div class="bc-tel">${esc(contactLine)}</div>
            <div class="bc-addr">${esc(agAddr)}</div>
          </div>
        </div>`
      : "";

  const emptyMatrixPlaceholder =
    options.length === 0
      ? `<tr><td colspan="2" style="padding:18px;text-align:center;color:#334155;">${isBm ? "Muat naik PDF MPOS atau tambah pilihan pelan untuk memulakan perbandingan." : "Drop MPOS PDFs or add an option column to begin comparison."}</td></tr>`
      : matrixRows.length === 0
        ? `<tr><td colspan="${totalCols}" style="padding:16px;text-align:center;color:#334155;">${isBm ? "Tiada baris manfaat dipilih. Tambah baris di Langkah 4." : "No matrix rows added yet. Add a row in Step 4."}</td></tr>`
        : "";

  const featRowBorder = theme.featText.toUpperCase() === "#FFFFFF" ? "rgba(255,255,255,0.24)" : "var(--grid-line)";
  const themeVars = [
    `--th-banner-bg:${theme.bannerBg}`,
    `--th-banner-text:${theme.bannerText}`,
    `--th-feat-bg:${theme.featBg}`,
    `--th-feat-text:${theme.featText}`,
    `--th-feat-border:${featRowBorder}`,
    `--th-header-bg:${theme.headerBg}`,
    `--th-header-text:${theme.headerText}`,
    `--th-rec-header-bg:${theme.recHeaderBg}`,
    `--th-sec-bg:${theme.secBg}`,
    `--th-sec-text:${theme.secText}`,
    `--th-khairat-bg:${theme.khairatBg}`,
    `--th-khairat-text:${theme.khairatText}`,
    `--th-row-tint:${theme.rowTint}`,
    `--th-border:${theme.border}`,
    `--th-accent:${theme.accent}`,
  ].join(";");

  const comparisonHeading = isBm && !state.comparison_title
    ? state.product_line === "conventional"
      ? "PERBANDINGAN PELBAGAI PELAN INSURANS"
      : "PERBANDINGAN PELBAGAI PELAN TAKAFUL"
    : state.plan_name;
  const planHeadline = isMulti
    ? comparisonHeading
    : `${state.plan_name || (isBm ? "Perlindungan Peribadi" : "Personal Protection")} - ${isBm ? "PERBANDINGAN PELAN" : "SIDE-BY-SIDE COMPARISON"}`;

  const clientBarHtml = forWord
    ? `<table class="docx-client-table"><tr>
        <td class="docx-client-left"><span class="scb-name">${esc(state.client_name || "-")}</span>${profileBits.length ? ` | <span class="scb-meta">${profileBits.join(" | ")}</span>` : ""}</td>
        <td class="docx-client-right">${metaBits.join(" | ")}</td>
      </tr></table>`
    : `<div class="sheet-client-bar">
        <div class="scb-left">
          <span class="scb-name" data-qe="client_name">${esc(state.client_name || "-")}</span>
          ${profileBits.length ? `<span class="scb-sep">|</span><span class="scb-meta">${profileBits.join("  |  ")}</span>` : ""}
        </div>
        <div class="scb-right">${metaBits.join("  |  ")}</div>
      </div>`;

  const planBannerHtml = forWord
    ? `<table class="docx-banner-table"><tr><td class="sheet-plan-banner" style="background-color:${theme.bannerBg};color:${theme.bannerText};">
        <div class="spb-title">${esc(planHeadline.toUpperCase())}</div>
        <div class="spb-sub">ICON LEGACY  |  ${esc(terms.operator.toUpperCase())}</div>
      </td></tr></table>`
    : `<div class="sheet-plan-banner">
        <div class="spb-title" data-qe="plan_name">${esc(planHeadline.toUpperCase())}</div>
        <div class="spb-sub">ICON LEGACY  |  ${esc(terms.operator.toUpperCase())}</div>
      </div>`;

  return `
    <div class="proposal-sheet theme-${esc(theme.id)} ${isLandscape ? "is-landscape" : "is-portrait"} cols-${Math.max(1, options.length)}" style="${themeVars}">
      <div class="sheet-top">
        ${brandStripHtml}
        ${clientBarHtml}
        ${planBannerHtml}

        <table class="matrix-table">
          <thead>
            <tr>
              <th class="feat-th">
                <div class="feat-th-lbl">${isBm ? esc(terms.costBm) : esc(terms.costEn)}</div>
                <div class="feat-th-sub">${isBm ? "Perlindungan &amp; Manfaat" : "Protection &amp; Benefits"}</div>
              </th>
              ${thOptionsHtml}
            </tr>
          </thead>
          <tbody>
            ${tbodyRows.join("") || emptyMatrixPlaceholder}
          </tbody>
        </table>

        ${customHtml}
        ${promoHtml}
        ${takeawayHtml}
      </div>

      <div class="sheet-bottom">
        ${pillarsHtml}
        <footer class="sheet-footer">
          ${esc((isBm ? terms.disclaimerBm : terms.disclaimerEn).replace(/^(Prepared by|Disediakan oleh) (?:Icon Legacy Advisor|Perunding Icon Legacy|Jay)\b/, `$1 ${advisorName}`))}
        </footer>
      </div>
    </div>`;
}

export function autoFitSheet(sheetEl: HTMLElement | null): boolean {
  if (!sheetEl || sheetEl.clientHeight === 0) return false;
  let scale = 1.0;
  let padScale = 1.0;
  sheetEl.style.setProperty("--fit-scale", "1");
  sheetEl.style.setProperty("--fit-pad", "1");

  const fits = () => sheetEl.scrollHeight <= sheetEl.clientHeight && sheetEl.scrollWidth <= sheetEl.clientWidth;
  // Spend whitespace before reducing type. Dense five-plan comparisons need a final compact pass.
  if (!fits()) {
    for (let step = 0; step < 22 && !fits(); step++) {
      if (padScale > 0.62) {
        padScale = Math.max(0.56, Math.round((padScale - 0.04) * 1000) / 1000);
      } else {
        padScale = Math.max(0.52, Math.round((padScale - 0.02) * 1000) / 1000);
        scale = Math.max(0.76, Math.round((scale - 0.02) * 1000) / 1000);
      }
      sheetEl.style.setProperty("--fit-scale", String(scale));
      sheetEl.style.setProperty("--fit-pad", String(padScale));
    }
    for (const pad of [0.44, 0.36, 0.28, 0.20, 0.14]) {
      if (fits()) break;
      sheetEl.style.setProperty("--fit-pad", String(pad));
    }
    return fits();
  }

  // 2. If content is sparse (< 84% of A4 height), gently scale up font & padding for crisp readability
  const topEl = sheetEl.querySelector<HTMLElement>(".sheet-top");
  const bottomEl = sheetEl.querySelector<HTMLElement>(".sheet-bottom");
  if (topEl && bottomEl) {
    const usedH = topEl.offsetHeight + bottomEl.offsetHeight + 44;
    if (usedH < sheetEl.clientHeight * 0.84) {
      for (let step = 0; step < 6; step++) {
        const nextScale = Math.min(1.12, Math.round((scale + 0.025) * 1000) / 1000);
        const nextPad = Math.min(1.18, Math.round((padScale + 0.035) * 1000) / 1000);
        sheetEl.style.setProperty("--fit-scale", String(nextScale));
        sheetEl.style.setProperty("--fit-pad", String(nextPad));
        if (!fits()) {
          sheetEl.style.setProperty("--fit-scale", String(scale));
          sheetEl.style.setProperty("--fit-pad", String(padScale));
          break;
        }
        scale = nextScale;
        padScale = nextPad;
      }
    }
  }
  return fits();
}

export function preparePrintRoot(state: ProposalState): void {
  const printRoot = document.getElementById("print-root");
  if (!printRoot) return;
  let pageStyle = document.getElementById("dynamic-print-page-style");
  if (!pageStyle) {
    pageStyle = document.createElement("style");
    pageStyle.id = "dynamic-print-page-style";
    document.head.appendChild(pageStyle);
  }
  const orient = state.orientation === "landscape" ? "A4 landscape" : "A4 portrait";
  pageStyle.textContent = `@page { size: ${orient}; margin: 0; }`;
  printRoot.innerHTML = buildSummarySheetHtml(state);
  fitPrintSheet(printRoot);
}

function fitPrintSheet(printRoot: HTMLElement) {
  const liveSheet = document.querySelector<HTMLElement>("#tab-sheet .proposal-sheet");
  const printSheet = printRoot.querySelector<HTMLElement>(".proposal-sheet");
  if (printSheet) {
    if (liveSheet && liveSheet.clientHeight > 0) {
      const fits = autoFitSheet(liveSheet);
      printSheet.style.setProperty("--fit-scale", liveSheet.style.getPropertyValue("--fit-scale") || "1");
      printSheet.style.setProperty("--fit-pad", liveSheet.style.getPropertyValue("--fit-pad") || "1");
      return fits;
    } else {
      const probe = document.createElement("div");
      probe.style.cssText = "position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none;";
      probe.innerHTML = printRoot.innerHTML;
      document.body.appendChild(probe);
      const probeSheet = probe.querySelector<HTMLElement>(".proposal-sheet");
      if (probeSheet) {
        const fits = autoFitSheet(probeSheet);
        printSheet.style.setProperty("--fit-scale", probeSheet.style.getPropertyValue("--fit-scale") || "1");
        printSheet.style.setProperty("--fit-pad", probeSheet.style.getPropertyValue("--fit-pad") || "1");
        probe.remove();
        return fits;
      }
      probe.remove();
    }
  }
}

function showOverflowDialog(isBm: boolean): void {
  const message = isBm
    ? "Perbandingan melebihi satu halaman A4. Tukar orientasi atau kurangkan baris sebelum mencetak."
    : "This comparison exceeds one A4 page. Switch orientation or reduce the number of rows before printing.";
  const banner = document.getElementById("sheet-overflow");
  if (banner) {
    banner.textContent = message;
    banner.hidden = false;
  }
  const dlg = document.getElementById("overflow-dialog") as HTMLDialogElement | null;
  if (!dlg) return;
  const title = document.getElementById("overflow-dialog-title");
  if (title) title.textContent = isBm ? "Melebihi Satu Halaman A4" : "Exceeds One A4 Page";
  const copy = document.getElementById("overflow-dialog-copy");
  if (copy) copy.textContent = message;
  const closeBtn = document.getElementById("btn-overflow-close");
  if (closeBtn) {
    closeBtn.textContent = isBm ? "Faham" : "Got it";
    closeBtn.onclick = () => dlg.close();
  }
  if (!dlg.open) dlg.showModal();
}

export async function exportPdf(state: ProposalState): Promise<void> {
  preparePrintRoot(state);
  const logos = document.querySelectorAll<HTMLImageElement>("#print-root img");
  await Promise.all([document.fonts.ready, ...Array.from(logos, (logo) => logo.decode().catch(() => undefined))]);
  const root = document.getElementById("print-root");
  if (!root || !fitPrintSheet(root)) {
    showOverflowDialog(state.doc_lang === "bm");
    return;
  }
  window.print();
}

export type PlanArchetype =
  | "medical_shield"
  | "wealth_legacy"
  | "income_ci"
  | "child_milestone"
  | "universal_life";

export type WhatsAppTemplateId = "followup" | "cold_blast" | "hot_closer" | "warm_reconnect" | "mini_table";
export type ClosingStyleId = "direct" | "walkthrough" | "catchup";

export interface AppointmentCloseOptions {
  date1?: string;
  time1?: string;
  date2?: string;
  time2?: string;
  location?: string;
  closingStyle?: ClosingStyleId;
}

const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const DAYS_BM = ["Ahad", "Isnin", "Selasa", "Rabu", "Khamis", "Jumaat", "Sabtu"] as const;

function formatAppointmentDate(isoDate: string, lang: DocLang): string {
  const m = String(isoDate || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return "";
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(year, month - 1, day);
  if (Number.isNaN(dt.getTime())) return "";
  const dayName = lang === "bm" ? DAYS_BM[dt.getDay()] : DAYS_EN[dt.getDay()];
  return `${dayName}, ${m[3]}/${m[2]}/${m[1]}`;
}

function formatAppointmentTime(hhmm: string, lang: DocLang): string {
  const m = String(hhmm || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return "";
  const h24 = Number(m[1]);
  const mins = m[2];
  if (!Number.isFinite(h24) || h24 < 0 || h24 > 23) return "";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  if (lang === "bm") {
    const period = h24 < 12 ? "PG" : h24 < 19 ? "PTG" : "MLM";
    return `${h12}:${mins} ${period}`;
  }
  const period = h24 < 12 ? "AM" : "PM";
  return `${h12}:${mins} ${period}`;
}

function formatSlotPhrase(dateStr: string | undefined, timeStr: string | undefined, lang: DocLang): string {
  const d = formatAppointmentDate(dateStr || "", lang);
  if (!d) return "";
  const t = formatAppointmentTime(timeStr || "", lang);
  if (!t) return d;
  return lang === "bm" ? `${d} jam ${t}` : `${d} at ${t}`;
}

export function buildAppointmentClose(meeting: AppointmentCloseOptions | undefined, lang: DocLang): string {
  const isBm = lang === "bm";
  const style: ClosingStyleId = meeting?.closingStyle || "direct";
  const slot1 = formatSlotPhrase(meeting?.date1, meeting?.time1, lang);
  const slot2 = formatSlotPhrase(meeting?.date2, meeting?.time2, lang);
  const loc = sanitizeNoEmDash(meeting?.location || "").trim();

  const slots = [slot1, slot2].filter(Boolean);
  if (slots.length === 2) {
    const [s1, s2] = slots;
    if (style === "walkthrough") {
      if (isBm) {
        return `Saya ada dua slot kosong untuk terangkan pelan ni dalam 15 minit: ${s1} atau ${s2}${loc ? ` (${loc})` : ""}. Mana satu lebih sesuai, atau anda nak cadangkan masa lain?`;
      }
      return `I have two open slots to walk you through this in 15 mins: ${s1} or ${s2}${loc ? ` (${loc})` : ""}. Which one works better, or would you prefer another slot?`;
    }
    if (style === "catchup") {
      if (isBm) {
        return `Jom kita sembang santai sekejap${loc ? ` di ${loc}` : ""} - ${s1} atau ${s2} okay untuk anda? Tak ada masalah kalau nak pilih masa lain juga.`;
      }
      return `Let's do a quick catch-up${loc ? ` at ${loc}` : ""} - does ${s1} or ${s2} fit your schedule? Totally fine if you'd like to pick a different time too.`;
    }
    // direct
    if (isBm) {
      return `Boleh kita jumpa pada ${s1} atau ${s2}${loc ? ` di ${loc}` : ""}? Kalau kedua-dua masa ni tak sesuai, beritahu saya hari dan masa yang paling senang untuk anda.`;
    }
    return `Would you be okay to meet on ${s1} or ${s2}${loc ? `, at ${loc}` : ""}? If neither works, let me know what day and time suits you best.`;
  }

  if (slots.length === 1) {
    const [s1] = slots;
    if (style === "walkthrough") {
      if (isBm) {
        return `Saya ada slot kosong 15 minit pada ${s1}${loc ? ` (${loc})` : ""} untuk terangkan pelan ni. Sesuai untuk anda, atau nak cadangkan masa lain?`;
      }
      return `I have a 15-min slot open on ${s1}${loc ? ` (${loc})` : ""} to walk you through this. Does that work, or would you prefer another time?`;
    }
    if (style === "catchup") {
      if (isBm) {
        return `Jom kita sembang santai sekejap${loc ? ` di ${loc}` : ""} pada ${s1}? Tak ada masalah kalau nak pilih hari dan masa lain juga.`;
      }
      return `Let's do a quick catch-up${loc ? ` at ${loc}` : ""} on ${s1}? Totally fine if you'd like to pick a different day and time too.`;
    }
    if (isBm) {
      return `Boleh kita jumpa pada ${s1}${loc ? ` di ${loc}` : ""}? Kalau masa ni tak sesuai, beritahu saya hari dan masa yang paling senang untuk anda.`;
    }
    return `Would you be okay to meet on ${s1}${loc ? `, at ${loc}` : ""}? If that doesn't work, let me know what day and time suits you best.`;
  }

  // Fallback when neither date is filled
  if (style === "walkthrough") {
    if (isBm) {
      return `Beritahu saya bila anda ada 15 minit terluang${loc ? ` (${loc})` : ""} untuk saya terangkan pilihan yang paling sesuai untuk anda.`;
    }
    return `Let me know when you have 15 mins free${loc ? ` (${loc})` : ""} so I can walk you through the best option for you.`;
  }
  if (style === "catchup") {
    if (isBm) {
      return `Bila anda senang untuk sembang santai sekejap${loc ? ` di ${loc}` : ""}? Beritahu hari dan masa yang paling selesa untuk anda.`;
    }
    return `Whenever you're free for a quick catch-up${loc ? ` at ${loc}` : ""}, let me know what day and time suits you best.`;
  }
  if (isBm) {
    return `Tengok santai-santai dulu ya, nanti beritahu hari dan masa yang paling senang untuk kita sembang${loc ? ` di ${loc}` : ""}.`;
  }
  return `Have a quick glance when you're free and let me know what day and time suits you best to chat${loc ? ` at ${loc}` : ""}!`;
}

export const WHATSAPP_PITCH_TEMPLATES: ReadonlyArray<{ id: WhatsAppTemplateId; label: string }> = [
  { id: "followup", label: "1. Warm Follow-Up" },
  { id: "cold_blast", label: "2. Cold Blast" },
  { id: "hot_closer", label: "3. Hot Closer" },
  { id: "warm_reconnect", label: "4. Warm Reconnect" },
  { id: "mini_table", label: "5. Mini-Table" },
];

const PROMO_KEYWORD_RE = /\b(promo|free|cashback|rebate|bonus|waiver|campaign|percuma|rebat|promosi)\b/i;

export function detectPlanArchetype(state: ProposalState): PlanArchetype {
  const rows = Array.isArray(state.matrix_rows) ? state.matrix_rows : [];
  const rowText = rows.map((r) => `${r.label || ""} ${(r.values || []).join(" ")}`).join(" ");
  const planText = `${state.plan_name || ""} ${(state.options || []).map((o) => o.plan_name || "").join(" ")}`;
  const combined = `${planText} ${rowText}`;
  const ageNum = Number(state.age);

  if (
    /\b(?:junior|child|kid|education)\b/i.test(combined) ||
    /\bup\s+to\s+age\s+25\b|\bage\s*25\b/i.test(combined) ||
    (Number.isFinite(ageNum) && ageNum > 0 && ageNum <= 16)
  ) {
    return "child_milestone";
  }
  if (
    state.plan_theme === "majestik" ||
    state.plan_theme === "megaplus" ||
    /\b(?:majestik|mega\s*plus|wealth|savings|maturity\s+benefit|surrender\s+value|investment\s+booster)\b/i.test(
      combined,
    )
  ) {
    return "wealth_legacy";
  }
  if (
    /\b(?:i-medi|medi\s+signature|medi\s+evolusi|medi\s+shield|medical|hospital|room\s*&\s*board|annual\s*limit|deductible)\b/i.test(
      combined,
    ) ||
    state.plan_theme === "signature" ||
    state.plan_theme === "evolusi" ||
    state.plan_theme === "shield"
  ) {
    return "medical_shield";
  }
  if (/\b(?:evo|critical\s*illness|\bci\b|early\s*ci|waiver|income)\b/i.test(combined)) {
    return "income_ci";
  }
  return "universal_life";
}

export function detectPromotion(state: ProposalState): string {
  const candidates: string[] = [];
  if (state.campaign_banner?.trim()) candidates.push(state.campaign_banner.trim());
  if (state.campaign_banner_bm?.trim()) candidates.push(state.campaign_banner_bm.trim());
  for (const field of state.custom_fields || []) {
    const joined = `${field.label || ""}: ${field.value || ""}`.trim();
    if (joined && joined !== ":") candidates.push(joined);
  }
  for (const text of candidates) {
    if (PROMO_KEYWORD_RE.test(text)) {
      return sanitizeNoEmDash(text);
    }
  }
  const detectedPromo = (state.detected_rules || []).find((r) => r.severity === "promo");
  if (detectedPromo) {
    const isBm = state.doc_lang === "bm";
    return sanitizeNoEmDash(isBm ? detectedPromo.title_bm : detectedPromo.title_en);
  }
  return "";
}

export interface StoryHighlightCard {
  kicker: string;
  value: string;
  meaning: string;
}

export function extractStoryHighlights(rawState: ProposalState, lang: DocLang = "en"): StoryHighlightCard[] {
  const state = visibleProposal(rawState);
  const isBm = lang === "bm";
  const options = state.options;
  const focusIdx = Math.max(
    0,
    options.findIndex((o) => o.recommended),
  );
  const rows = getResolvedMatrixRows(state, options);
  const cards: StoryHighlightCard[] = [];
  const usedLabels = new Set<string>();

  const pickVal = (row: MatrixRow): string => {
    const raw = String((row.values && row.values[focusIdx]) || "").trim();
    if (!raw || raw === "-" || /^(?:not\s*included|tidak\s*termasuk|n\/?a|no|none)$/i.test(raw)) return "";
    const firstLine = raw.split(/\n/)[0].trim();
    return sanitizeNoEmDash(isBm ? translateCommonPhrase(firstLine, lang) : firstLine);
  };

  const findRow = (re: RegExp) =>
    rows.find((r) => !usedLabels.has(r.label) && re.test(r.label || "") && pickVal(r));

  // 1. Core Hibah / Death / Maturity
  const coverRow = rows.find((r) => isCoverRow(r) && !/khairat|compassionate/i.test(r.label || ""));
  const coreRow =
    coverRow || findRow(/^(?!.*(?:khairat|compassionate)).*(?:death|tpd|hibah|maturity\s+benefit)/i);
  if (coreRow) {
    usedLabels.add(coreRow.label);
    const val = pickVal(coreRow) || (isBm ? "Tidak dinyatakan" : "Not specified");
    cards.push({
      kicker: isBm ? "PERLINDUNGAN TERAS" : "CORE PROTECTION",
      value: val,
      meaning: isBm
        ? "Dana segera untuk melindungi keluarga & komitmen utama"
        : "Immediate family liquidity & income protection fund",
    });
  } else if (options[focusIdx]) {
    const cov = coverageText(state, focusIdx);
    cards.push({
      kicker: isBm ? "PERLINDUNGAN TERAS" : "CORE PROTECTION",
      value: cov === "-" ? (isBm ? "Tidak dinyatakan" : "Not specified") : cov,
      meaning: isBm
        ? "Asas perlindungan kewangan jangka panjang"
        : "Foundational financial protection for your priorities",
    });
  }

  // 2. Medical Shield OR Critical Illness
  const medRow = findRow(/annual\s*limit|overall\s*limit|room\s*&\s*board/i);
  const ciRow = findRow(/critical\s*illness|\bci\b|early\s*lifetime/i);
  if (medRow) {
    usedLabels.add(medRow.label);
    cards.push({
      kicker: isBm ? "PERISAI PERUBATAN" : "MEDICAL SHIELD",
      value: pickVal(medRow),
      meaning: isBm
        ? "Lindungi simpanan daripada kos rawatan hospital tinggi"
        : "Shields personal savings from major hospital bills",
    });
  } else if (ciRow) {
    usedLabels.add(ciRow.label);
    cards.push({
      kicker: isBm ? "DANA PENYAKIT KRITIKAL" : "CRITICAL ILLNESS BUFFER",
      value: pickVal(ciRow),
      meaning: isBm
        ? "Tunai sekaligus untuk pemulihan & kos sara hidup"
        : "Lump-sum recovery cash while focusing on health",
    });
  }

  // 3. Secondary distinct highlight: CI (if medical took #2), Waiver, Cash Value, Booster, or Khairat
  const thirdRow =
    (medRow ? findRow(/critical\s*illness|\bci\b|early\s*lifetime/i) : undefined) ||
    findRow(/waiver|pengecualian/i) ||
    findRow(/year\s*\d+\s*(?:cash|surrender)|maturity\s+benefit|booster/i) ||
    findRow(/khairat|compassionate|accident/i);

  if (thirdRow) {
    usedLabels.add(thirdRow.label);
    const lbl = thirdRow.label || "";
    const isCv = /cash|surrender|maturity|booster/i.test(lbl);
    const isWaiver = /waiver|pengecualian/i.test(lbl);
    cards.push({
      kicker: isCv
        ? isBm
          ? "NILAI TUNAI / MATANG"
          : "LONG-TERM VALUE"
        : isWaiver
          ? isBm
            ? "PENGECUALIAN SUMBANGAN"
            : "CONTRIBUTION WAIVER"
          : sanitizeNoEmDash(translateRowLabel(lbl, lang)).toUpperCase(),
      value: pickVal(thirdRow),
      meaning: isCv
        ? isBm
          ? "Unjuran nilai simpanan jangka panjang (tidak dijamin)"
          : "Projected long-term value build-up (non-guaranteed)"
        : isWaiver
          ? isBm
            ? "Pelan kekal aktif jika risiko berlaku"
            : "Keeps your protection active if illness or TPD strikes"
          : isBm
            ? "Manfaat tambahan melengkapkan pelan anda"
            : "Added protection layer built into your plan",
    });
  }

  // Fill up to 3 cards from any remaining populated rows
  for (const row of rows) {
    if (cards.length >= 3) break;
    if (usedLabels.has(row.label)) continue;
    const val = pickVal(row);
    if (!val) continue;
    usedLabels.add(row.label);
    cards.push({
      kicker: sanitizeNoEmDash(translateRowLabel(row.label, lang)).toUpperCase(),
      value: val,
      meaning: isBm ? "Sebahagian daripada manfaat pelan" : "Included benefit highlight from your illustration",
    });
  }

  while (cards.length < 3) {
    cards.push({
      kicker: isBm ? "PERANCANGAN FLEKSIBEL" : "FLEXIBLE PLANNING",
      value: options[focusIdx] ? `${fmtRm(options[focusIdx].monthly_myr)}${isBm ? "/bln" : "/mo"}` : "-",
      meaning: isBm
        ? "Boleh dilaras mengikut bajet dan matlamat keluarga"
        : "Tailored to your monthly comfort and family goals",
    });
  }

  return cards.slice(0, 3);
}

const ARCHETYPE_BRIEFS: Record<
  PlanArchetype,
  { name: string; headlineEn: string; headlineBm: string; visualScene: string }
> = {
  medical_shield: {
    name: "Medical Shield",
    headlineEn: "Protect Your Savings When Hospital Bills Hit",
    headlineBm: "Lindungi Simpanan Anda Apabila Bil Hospital Tiba",
    visualScene:
      "Warm modern Malaysian private-wealth editorial scene: a calm architectural glass sanctuary shielding a family home and savings jar from unexpected hospital costs, rendered with subtle translucent teal light-shield geometry.",
  },
  wealth_legacy: {
    name: "Wealth & Legacy Savings",
    headlineEn: "Build Disciplined Long-Term Wealth & Legacy",
    headlineBm: "Bina Kekayaan & Legasi Jangka Panjang Secara Berdisiplin",
    visualScene:
      "Refined private-wealth editorial illustration of a rising golden horizon and structured architectural steps symbolizing steady savings growth, milestone boosters, and generational legacy.",
  },
  income_ci: {
    name: "Income & Critical Illness Protection",
    headlineEn: "Keep Your Family's Income Flowing No Matter What",
    headlineBm: "Pastikan Aliran Pendapatan Keluarga Kekal Terjaga",
    visualScene:
      "Editorial visual metaphor of a steady golden bridge connecting a working professional's income engine to home commitments, family lifestyle, and recovery peace of mind.",
  },
  child_milestone: {
    name: "Child Milestone & Education",
    headlineEn: "Guard Their Health Today & Dreams Tomorrow",
    headlineBm: "Lindungi Kesihatan Hari Ini & Impian Masa Depan Anak",
    visualScene:
      "Bright, reassuring editorial illustration of a young child's growth path from early years to university graduation under a warm protective canopy.",
  },
  universal_life: {
    name: "Universal Life Protection",
    headlineEn: "Real-World Protection for What Matters Most",
    headlineBm: "Perlindungan Nyata untuk Perkara Paling Bermakna",
    visualScene:
      "Clean private-wealth lifestyle scene illustrating three real-world pillars: steady family income, a medical/crisis safety buffer, and lasting legacy transfer.",
  },
};

export function buildNanoBananaPrompt(rawState: ProposalState): string {
  const state = visibleProposal(rawState);
  const terms = getTerminology(state.product_line);
  const lang: DocLang = state.doc_lang === "bm" ? "bm" : "en";
  const isLandscape = state.orientation === "landscape";
  const ratioDesc = isLandscape
    ? "16:9 widescreen landscape poster (1600x900)"
    : "4:5 vertical mobile story poster (1080x1350)";

  const archetype = detectPlanArchetype(state);
  const archetypeInfo = ARCHETYPE_BRIEFS[archetype];
  const frameKey = state.concept_frame_key || "";
  const frame = frameKey ? CONCEPT_FRAMES[frameKey] : undefined;
  const promo = detectPromotion(state);
  const highlights = extractStoryHighlights(state, lang);
  const options = state.options;
  const recOpt = options.find((o) => o.recommended);
  const monthlyNums = options
    .map((o) => Number(o.monthly_myr))
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);

  const priceSpotlight = recOpt
    ? `Recommended Spotlight: ${sanitizeNoEmDash(recOpt.label)} at ${fmtRm(recOpt.monthly_myr)}/mo (${fmtRm(recOpt.annual_myr)}/yr)`
    : monthlyNums.length > 1
      ? `Monthly Range: From ${fmtRm(monthlyNums[0])}/mo to ${fmtRm(monthlyNums[monthlyNums.length - 1])}/mo`
      : options[0]
        ? `Monthly Contribution: ${fmtRm(options[0].monthly_myr)}/mo`
        : "Flexible monthly contribution tiers";

  const conceptLine = frame
    ? `Advisory Concept Angle: ${sanitizeNoEmDash(lang === "bm" ? frame.bm : frame.en)}`
    : "Life-Application Angle: Universal protection showing how this plan safeguards real-world priorities (family income, medical/crisis buffer, and long-term legacy).";

  const promoBlock = promo
    ? `\nPromotional Badge Callout (high-contrast amber/gold ribbon): "${promo}"`
    : "";
  const detectedTags = (state.detected_rules || [])
    .filter((r) => r.severity !== "promo")
    .map((r) => sanitizeNoEmDash(lang === "bm" ? r.title_bm : r.title_en));
  const catalogTagLine =
    detectedTags.length > 0 ? `\nDetected Product Notes to Respect: ${detectedTags.join(" · ")}` : "";

  const headline = `${sanitizeNoEmDash(state.plan_name || "Personal Protection")} - ${lang === "bm" ? archetypeInfo.headlineBm : archetypeInfo.headlineEn}`;
  const contactLine = formatAdvisorContact(state, lang);

  return sanitizeNoEmDash(
    `Create an editorial private-wealth life-application visual poster in ${ratioDesc}. Do NOT draw a spreadsheet or data matrix.\n` +
      `Plan Archetype: ${archetypeInfo.name}\n` +
      `Visual Metaphor & Scene: ${archetypeInfo.visualScene}\n` +
      `${conceptLine}\n` +
      `Art Direction: Icon Legacy luxury editorial aesthetic on Deep Ocean Teal (#071418) canvas, Icon Legacy Teal (#00A9B5) accents, Warm Amber (#F5A623) highlights, generous breathing room, Manrope + Inter typography.\n` +
      `Bold Headline: "${headline}"\n` +
      `Client Context Pill: "${sanitizeNoEmDash(state.client_name || "Valued Client")}${state.age ? ` · Age ${state.age}` : ""} · ${formatSmokerDisplay(state.smoker, lang === "bm")}"` +
      promoBlock +
      catalogTagLine +
      `\n3 Benefit-in-Action Callouts:\n` +
      highlights.map((h, i) => `${i + 1}. ${h.kicker}: ${h.value} - ${h.meaning}`).join("\n") +
      `\nContribution Spotlight: ${priceSpotlight}\n` +
      `Advisor Footer: "${contactLine} · Icon Legacy | ${terms.operator}. For illustration only; actual terms follow underwriting & official PDS."`,
  );
}

function detectGapPitch(state: ProposalState, options: OptionItem[]): { en: string; bm: string } {
  const recIdx = options.findIndex((o) => o.recommended);
  if (recIdx <= 0 || !Array.isArray(state.matrix_rows)) return { en: "", bm: "" };
  const baseLabel = sanitizeNoEmDash((options[0] && options[0].label) || "the lower option").split(" - ")[0];
  const recLabel = sanitizeNoEmDash((options[recIdx] && options[recIdx].label) || "my pick").split(" - ")[0];

  for (const row of state.matrix_rows) {
    const vals = row.values || [];
    if (
      /^(Protection & Benefits|Benefit & Features|Medical & Hospitalization)$/i.test(row.section) &&
      /^(not included|tidak termasuk|no|none)$/i.test(vals[0]?.trim()) &&
      /^(included|termasuk|yes|✓)$/i.test(vals[recIdx]?.trim())
    ) {
      const feat = sanitizeNoEmDash(row.label || "extra protection").replace(/\n/g, " ");
      return {
        en: `\n\nQuick heads-up: ${baseLabel} leaves out ${feat}, whereas ${recLabel} already covers it.`,
        bm: `\n\nSatu perbezaan penting: ${baseLabel} tidak termasuk ${feat}, manakala ${recLabel} sudah lengkap sekali.`,
      };
    }
  }
  return { en: "", bm: "" };
}

export function buildWhatsAppPitches(
  rawState: ProposalState,
  templateId: WhatsAppTemplateId = "followup",
  meeting?: AppointmentCloseOptions,
) {
  const state = visibleProposal(rawState);
  const terms = getTerminology(state.product_line);
  const rawName = sanitizeNoEmDash(state.client_name || "").trim();
  const clientName = rawName || "there";
  const clientNameBm = rawName || "anda";
  const planName = sanitizeNoEmDash(state.plan_name || "Protection");
  const options = state.options;
  const closeEn = buildAppointmentClose(meeting, "en");
  const closeBm = buildAppointmentClose(meeting, "bm");
  const contactEn = formatAdvisorContact(state, "en");
  const contactBm = formatAdvisorContact(state, "bm");
  const promo = detectPromotion(state);
  const recIdx = options.findIndex((o) => o.recommended);
  const focusIdx = recIdx >= 0 ? recIdx : 0;
  const focusOpt = options[focusIdx];
  const focusLabelEn = focusOpt ? sanitizeNoEmDash(focusOpt.label || "Option A") : "Option A";
  const focusLabelBm = sanitizeNoEmDash(translateOptionLabel(focusLabelEn, "bm"));
  const focusMo = focusOpt ? fmtRm(focusOpt.monthly_myr) : "-";
  const focusCoverEn = focusOpt ? coverageText(state, focusIdx) : "-";
  const focusCoverBm = translateCommonPhrase(focusCoverEn, "bm");
  const highlightsEn = extractStoryHighlights(state, "en");
  const highlightsBm = extractStoryHighlights(state, "bm");

  const linesEn = options.map((opt, idx) => {
    const tag = opt.recommended ? " (" + translate("en")("pick") + ")" : "";
    return `- ${sanitizeNoEmDash(opt.label || "Option")}${tag}: ${coverageText(state, idx)} ${terms.coverLabel} | ${fmtRm(opt.monthly_myr)}/mo`;
  });
  const linesBm = options.map((opt, idx) => {
    const lbl = sanitizeNoEmDash(translateOptionLabel(opt.label || `Pilihan ${idx + 1}`, "bm"));
    const tag = opt.recommended ? " (" + translate("bm")("pick") + ")" : "";
    const covBm = translateCommonPhrase(coverageText(state, idx), "bm");
    return `- ${lbl}${tag}: Perlindungan ${covBm} | ${fmtRm(opt.monthly_myr)}/bln`;
  });

  const gapCallout = detectGapPitch(state, options);
  const promoEn = state.campaign_banner
    ? `\n\nPromo note: ${sanitizeNoEmDash(state.campaign_banner)}`
    : promo
      ? `\n\nPromo note: ${promo}`
      : "";
  const promoBm = state.campaign_banner_bm
    ? `\n\nInfo kempen: ${sanitizeNoEmDash(state.campaign_banner_bm)}`
    : state.campaign_banner
      ? `\n\nInfo kempen: ${sanitizeNoEmDash(state.campaign_banner)}`
      : promo
        ? `\n\nInfo kempen: ${promo}`
        : "";

  let en = "";
  let bm = "";

  if (templateId === "cold_blast") {
    const greetEn = rawName ? `Hi ${rawName},` : "Hi there,";
    const greetBm = rawName ? `Hai ${rawName},` : "Salam sejahtera,";
    en = sanitizeNoEmDash(
      `${greetEn} quick question: if medical costs or an unexpected health break happened this year, would your savings stay untouched?\n\n` +
        `Sharing a quick snapshot of ${planName} (from ${focusMo}/mo):\n` +
        highlightsEn.map((h) => `- ${h.kicker}: ${h.value}`).join("\n") +
        promoEn +
        `\n\nReply "INFO" if you'd like a 1-page breakdown tailored to your age & budget.\n${contactEn} (Subject to underwriting & official PDS.)`,
    );
    bm = sanitizeNoEmDash(
      `${greetBm} soalan ringkas: jika bil hospital atau risiko kesihatan berlaku tahun ini, adakah simpanan anda kekal selamat?\n\n` +
        `Ringkasan pantas pelan ${planName} (bermula ${focusMo}/bln):\n` +
        highlightsBm.map((h) => `- ${h.kicker}: ${h.value}`).join("\n") +
        promoBm +
        `\n\nBalas "INFO" jika anda mahu ringkasan 1 muka surat ikut umur & bajet anda.\n${contactBm} (Tertakluk kepada pengunderaitan & PDS rasmi.)`,
    );
  } else if (templateId === "hot_closer") {
    en = sanitizeNoEmDash(
      `Hey ${clientName}, following up on your ${planName} plan!\n\n` +
        `Based on what you shared, ${focusLabelEn} (${focusMo}/mo · ${focusCoverEn} ${terms.coverLabel}) gives the strongest balance of protection without stretching your monthly budget.` +
        gapCallout.en +
        promoEn +
        `\n\n${closeEn}\n${contactEn} (Subject to underwriting & official PDS.)`,
    );
    bm = sanitizeNoEmDash(
      `Hai ${clientNameBm}, susulan untuk pelan ${planName} anda!\n\n` +
        `Ikut keperluan yang kita bincang, ${focusLabelBm} (${focusMo}/bln · Perlindungan ${focusCoverBm}) paling seimbang dan selesa untuk bajet bulanan anda.` +
        gapCallout.bm +
        promoBm +
        `\n\n${closeBm}\n${contactBm} (Tertakluk kepada pengunderaitan & PDS rasmi.)`,
    );
  } else if (templateId === "warm_reconnect") {
    en = sanitizeNoEmDash(
      `Hey ${clientName}! Hope work and family have been going well.\n\n` +
        `Just doing a quick check-in since benefits and medical limits have updated recently. I refreshed a 1-page ${planName} review (${focusMo}/mo · ${focusCoverEn} ${terms.coverLabel}) so you can see where your protection stands today.` +
        promoEn +
        `\n\n${closeEn}\n${contactEn} (Subject to underwriting & official PDS.)`,
    );
    bm = sanitizeNoEmDash(
      `Hai ${clientNameBm}! Harap semuanya berjalan lancar bersama keluarga dan kerja.\n\n` +
        `Saya singgah bertanya khabar sebab had perubatan dan manfaat pelan ada beberapa kemas kini baharu. Saya dah sediakan semakan ringkas ${planName} (${focusMo}/bln · Perlindungan ${focusCoverBm}) untuk rujukan anda.` +
        promoBm +
        `\n\n${closeBm}\n${contactBm} (Tertakluk kepada pengunderaitan & PDS rasmi.)`,
    );
  } else if (templateId === "mini_table") {
    const keyRows = getResolvedMatrixRows(state, options)
      .filter((r) => !/^Plan Overview$/i.test(r.section))
      .slice(0, 4);
    const blocksEn = options.map((opt, idx) => {
      const star = opt.recommended ? " [RECOMMENDED]" : "";
      const details = keyRows
        .map((r) => {
          const v = String((r.values && r.values[idx]) || "").trim().split("\n")[0];
          return v && v !== "-" ? `  * ${sanitizeNoEmDash(r.label)}: ${sanitizeNoEmDash(v)}` : "";
        })
        .filter(Boolean)
        .join("\n");
      return `*${sanitizeNoEmDash(opt.label || `Option ${idx + 1}`)}${star}*\n  * ${terms.costEn}: ${fmtRm(opt.monthly_myr)}/mo (${fmtRm(opt.annual_myr)}/yr)\n  * ${terms.coverLabel}: ${coverageText(state, idx)}${details ? "\n" + details : ""}`;
    });
    const blocksBm = options.map((opt, idx) => {
      const lbl = sanitizeNoEmDash(translateOptionLabel(opt.label || `Pilihan ${idx + 1}`, "bm"));
      const star = opt.recommended ? " [CADANGAN]" : "";
      const details = keyRows
        .map((r) => {
          const v = String((r.values && r.values[idx]) || "").trim().split("\n")[0];
          return v && v !== "-"
            ? `  * ${sanitizeNoEmDash(translateRowLabel(r.label, "bm"))}: ${sanitizeNoEmDash(translateCommonPhrase(v, "bm"))}`
            : "";
        })
        .filter(Boolean)
        .join("\n");
      return `*${lbl}${star}*\n  * ${terms.costBm}: ${fmtRm(opt.monthly_myr)}/bln (${fmtRm(opt.annual_myr)}/thn)\n  * Perlindungan: ${translateCommonPhrase(coverageText(state, idx), "bm")}${details ? "\n" + details : ""}`;
    });

    en = sanitizeNoEmDash(
      `*${planName.toUpperCase()} - QUICK COMPARISON*\n` +
        (rawName ? `Prepared for: ${rawName}\n\n` : "\n") +
        blocksEn.join("\n\n") +
        promoEn +
        `\n\n${closeEn}\n${contactEn} · Subject to underwriting & official PDS.`,
    );
    bm = sanitizeNoEmDash(
      `*${planName.toUpperCase()} - PERBANDINGAN RINGKAS*\n` +
        (rawName ? `Untuk: ${rawName}\n\n` : "\n") +
        blocksBm.join("\n\n") +
        promoBm +
        `\n\n${closeBm}\n${contactBm} · Tertakluk kepada pengunderaitan & PDS rasmi.`,
    );
  } else {
    // Default: Warm Proposal Follow-Up
    en = sanitizeNoEmDash(
      `Hey ${clientName}! Just put your ${planName} options into a clean 1-page comparison so it's super easy to scan:\n\n` +
        linesEn.join("\n") +
        gapCallout.en +
        promoEn +
        `\n\nSending the 1-page summary right after this. ${closeEn} (Subject to underwriting & official PDS.)`,
    );

    bm = sanitizeNoEmDash(
      `Hai ${clientNameBm}! Saya dah susunkan pilihan ${planName} anda dalam 1 muka surat ringkas supaya senang nak banding terus:\n\n` +
        linesBm.join("\n") +
        gapCallout.bm +
        promoBm +
        `\n\nSaya hantar ringkasan 1 muka surat lepas ni ya. ${closeBm} (Tertakluk kepada pengunderaitan & PDS rasmi.)`,
    );
  }

  return {
    templateId,
    en,
    bm,
    complianceEn: checkCompliance(en, terms.line),
    complianceBm: checkCompliance(bm, terms.line),
  };
}
