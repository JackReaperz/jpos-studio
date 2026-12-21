import { JPOS_BRAND_ASSETS } from "./brand-assets";
import { buildComparisonMatrix, detectPlanTheme } from "./mpos-parser";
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

export function isMultiPlanState(state: ProposalState): boolean {
  if (state.plan_theme === "multi") return true;
  if (state.is_multi_plan) return true;
  const opts = Array.isArray(state.options) ? state.options : [];
  const distinctPlans = new Set(opts.map((o) => String(o.plan_name || "").toLowerCase().trim()).filter(Boolean));
  return distinctPlans.size > 1;
}

export function resolvePlanTheme(state: ProposalState): PlanTheme {
  const explicit = state?.plan_theme;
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
  const line: ProductLine = String(productLine || "takaful").trim().toLowerCase() === "conventional" ? "conventional" : "takaful";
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
        "Prepared by Jay | Life Insurance Advisor representing Great Eastern Life Malaysia. For educational & illustration summary purposes only. Actual benefits, waiting periods, exclusions, and premiums depend on individual underwriting and the official Product Disclosure Sheet (PDS) & Sales Illustration. Projected Investment-Linked (ILP) cash values are NOT guaranteed.",
      disclaimerBm:
        "Disediakan oleh Jay | Penasihat Insurans Hayat mewakili Great Eastern Life Malaysia. Untuk tujuan pendidikan & ringkasan ilustrasi sahaja. Manfaat sebenar, tempoh menunggu, pengecualian dan premium tertakluk kepada pengunderaitan individu serta Helaian Pendedahan Produk (PDS) rasmi.",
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
      "Prepared by Jay | Registered Takaful Intermediary representing Great Eastern Takaful. For educational & illustration summary purposes only. Actual benefits, waiting periods, exclusions, and contributions depend on individual underwriting and the official Product Disclosure Sheet (PDS) & Benefit Illustration. Projected ILTP cash values are NOT guaranteed.",
    disclaimerBm:
      "Disediakan oleh Jay | Perunding Takaful Berdaftar mewakili Great Eastern Takaful. Untuk tujuan pendidikan & ringkasan ilustrasi sahaja. Manfaat sebenar, tempoh menunggu, pengecualian dan sumbangan tertakluk kepada pengunderaitan individu serta Helaian Pendedahan Produk (PDS) rasmi.",
  };
}

export function checkCompliance(text: string, productLine?: ProductLine): ComplianceReport {
  const src = String(text || "");
  const line: ProductLine = String(productLine || "takaful").toLowerCase() === "conventional" ? "conventional" : "takaful";
  const findings: ComplianceFinding[] = [];

  const hardGeneral: Array<[RegExp, string, string]> = [
    [/\bmotor\s+(?:takaful|insurance)\b/gi, "OUT_OF_SCOPE_GENERAL", "General Takaful (motor) is outside Personal Takaful scope."],
    [/\bcar\s+insurance\b/gi, "OUT_OF_SCOPE_GENERAL", "Car insurance is outside Personal Takaful scope."],
    [/\broadtax\b/gi, "OUT_OF_SCOPE_GENERAL", "Roadtax/motor renewal is outside Personal Takaful scope."],
    [/\bfire\s+(?:takaful|insurance)\b/gi, "OUT_OF_SCOPE_GENERAL", "Fire/home general Takaful is outside Personal Takaful scope."],
    [/\btravel\s+(?:takaful|insurance)\b/gi, "OUT_OF_SCOPE_GENERAL", "Travel Takaful is outside Personal Takaful scope."],
  ];
  const hardMisleading: Array<[RegExp, string, string]> = [
    [/\bguaranteed\s+returns?\b/gi, "MISLEADING_CLAIM", "BNM/MTA prohibit claiming guaranteed investment returns."],
    [/\bdijamin\s+untung\b/gi, "MISLEADING_CLAIM", "BNM/MTA prohibit claiming guaranteed profits ('dijamin untung')."],
    [/\bpasti\s+untung\b/gi, "MISLEADING_CLAIM", "BNM/MTA prohibit claiming certain profits."],
    [/\brisk[-\s]?free\b/gi, "MISLEADING_CLAIM", "Do not claim plans are risk-free."],
    [/\bbebas\s+risiko\b/gi, "MISLEADING_CLAIM", "Do not claim plans are risk-free."],
    [/\b100%\s+cover(?:s|ed)?\s+everything\b/gi, "MISLEADING_CLAIM", "Avoid absolute coverage claims; waiting periods apply."],
    [/\bno\s+exclusions?\b/gi, "MISLEADING_CLAIM", "All plans carry underwriting terms and exclusions."],
    [/\bfree\s+(?:medical\s+card|takaful|insurance|coverage)\b/gi, "MISLEADING_CLAIM", "Avoid misleading 'free' coverage claims."],
    [/\btakaful\s+percuma\b/gi, "MISLEADING_CLAIM", "Avoid misleading 'takaful percuma' claims."],
    [/\b(?:guaranteed|confirm)\s+(?:approval|lulus)\b/gi, "MISLEADING_CLAIM", "Underwriting approval is never guaranteed."],
  ];
  const warnFear: Array<[RegExp, string, string]> = [
    [/\b(?:die\s+tomorrow|mati\s+esok|before\s+it'?s\s+too\s+late|last\s+chance\s+today)\b/gi, "HIGH_PRESSURE_FEAR", "Avoid fear-mongering or high-pressure urgency."],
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
      "warning"
    );
  } else {
    scan(
      [
        [/\bhibah\s+takaful\b/gi, "TAKAFUL_TERM_IN_CONVENTIONAL", "Use nomination/trust terms instead of 'Hibah Takaful' for Conventional Life."],
        [/\bsumbangan\b/gi, "TAKAFUL_TERM_IN_CONVENTIONAL", "Use 'premium' instead of 'sumbangan' for Conventional Life."],
        [/\bsijil\s+takaful\b/gi, "TAKAFUL_TERM_IN_CONVENTIONAL", "Use 'policy' / 'polisi' instead of 'sijil takaful'."],
        [/\b(?:shariah[-\s]?compliant|patuh\s+syariah)\b/gi, "TAKAFUL_TERM_IN_CONVENTIONAL", "Do not label Conventional Life as Shariah-compliant."],
      ],
      "warning"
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
  return !s || s === "-" || /^not\s*included$/i.test(s) || /^tidak\s*termasuk$/i.test(s) || /^no$/i.test(s) || /^none$/i.test(s);
}

function formatMatrixCell(rawVal: unknown, lang: DocLang): string {
  const isBm = lang === "bm";
  const s = String(rawVal === null || rawVal === undefined ? "" : rawVal).trim();
  if (/^n\/?a$/i.test(s) || /^tidak\s*berkenaan$/i.test(s)) {
    return `<span class="gap-pill">${isBm ? "Tidak Berkenaan" : "N/A"}</span>`;
  }
  if (isGapValue(s)) {
    return `<span class="gap-pill">${isBm ? "Tidak Termasuk" : "Not Included"}</span>`;
  }
  if (/^(included|yes|true|termasuk|\u2713)$/i.test(s)) {
    return `<span class="inc-pill">&#10003; ${isBm ? "Termasuk" : "Included"}</span>`;
  }
  return `<span class="val-strong">${escMultiline(s)}</span>`;
}

function shouldMergeRowCells(row: MatrixRow, options: OptionItem[]): boolean {
  if (!options || options.length <= 1) return false;
  const lbl = String(row.label || "");
  const autoMergeEligible =
    /khairat|compassionate|deductible|outpatient|early\s+enhancer|investment\s+booster/i.test(lbl);
  if (!autoMergeEligible && !row.merge_same) return false;
  const vals = options.map((_, i) => String((row.values && row.values[i]) || "").trim());
  if (!vals[0] || isGapValue(vals[0])) return false;
  const norm0 = vals[0].toLowerCase().replace(/\s+/g, " ");
  return vals.every((v) => v.toLowerCase().replace(/\s+/g, " ") === norm0);
}

function translateSectionLabel(section: string, lang: DocLang): string {
  const s = String(section || "Protection & Benefits").trim();
  if (lang !== "bm") return s;
  const map: Record<string, string> = {
    "PLAN OVERVIEW": "RINGKASAN PELAN",
    "PROTECTION & BENEFITS": "PERLINDUNGAN & MANFAAT",
    "BENEFIT & FEATURES": "MANFAAT & CIRI-CIRI",
    "MEDICAL & HOSPITALIZATION": "PERUBATAN & HOSPITAL",
    "PROJECTED CASH VALUE @ 5% P.A. (NON-GUARANTEED)": "NILAI TUNAI DIJANGKA @ 5% SETAHUN (TIDAK DIJAMIN)",
  };
  return map[s.toUpperCase()] || s;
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
    state.plan_name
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
  const visible = raw
    .map((opt, origIdx) => ({ opt, origIdx }))
    .filter((pair) => !pair.opt.hidden);
  return visible.length > 0 ? visible : raw.map((opt, origIdx) => ({ opt, origIdx }));
}

export function buildSummarySheetHtml(state: ProposalState, spotlightColIdx?: number | null): string {
  const terms = getTerminology(state.product_line);
  const isMulti = isMultiPlanState(state);
  const theme = resolvePlanTheme(state);
  const lang: DocLang = String(state.doc_lang || "en").toLowerCase() === "bm" ? "bm" : "en";
  const isBm = lang === "bm";
  const isLandscape = state.orientation === "landscape";
  const visiblePairs = getVisibleOptionPairs(state);
  const options = visiblePairs.map((p) => p.opt);
  const fullMatrixRows = getResolvedMatrixRows(state, state.options || []);
  const matrixRows: MatrixRow[] = fullMatrixRows.map((row) => ({
    ...row,
    values: visiblePairs.map((p) => (Array.isArray(row.values) ? row.values[p.origIdx] ?? "" : "")),
  }));
  const customFields = (state.custom_fields || []).filter((f) => f && (f.label || f.value));
  const hasSpotlight =
    typeof spotlightColIdx === "number" && spotlightColIdx >= 0 && spotlightColIdx < options.length;

  const profileBits = [
    state.age ? `ANB: ${esc(state.age)} ${isBm ? "Tahun" : "Yrs"}` : "ANB: N/A",
    state.gender ? esc(state.gender) : "",
    esc(formatSmokerDisplay(state.smoker, isBm)),
    state.occupation_class ? esc(state.occupation_class) : "",
  ].filter(Boolean);

  const metaBits = [
    state.payment_term ? `${isBm ? "Bayaran" : "Pay Mode"}: ${esc(state.payment_term)}` : "",
    state.illustration_date ? `${isBm ? "Tarikh" : "Date"}: ${esc(state.illustration_date)}` : "",
  ].filter(Boolean);

  const thOptionsHtml = options
    .map((opt, idx) => {
      const isRec = Boolean(opt.recommended);
      const colTheme = resolveOptionTheme(opt, theme, isMulti);
      const colBg = isMulti ? colTheme.bannerBg : isRec ? theme.recHeaderBg : theme.headerBg;
      const colTxt = isMulti ? colTheme.bannerText : theme.headerText;
      const inlineStyle = isMulti ? `style="background:${colBg};color:${colTxt};"` : "";
      const planBadge =
        isMulti && opt.plan_name
          ? `<span class="opt-plan-pill" style="background:${colTheme.headerBg};color:${colTheme.headerText};">${esc(opt.plan_name)}</span>`
          : "";
      const dimClass = hasSpotlight && spotlightColIdx !== idx ? "is-dimmed-col" : "";
      const focusClass = hasSpotlight && spotlightColIdx === idx ? "is-spotlight-col" : "";
      return `<th class="opt-th ${isRec ? "is-rec-col" : ""} ${dimClass} ${focusClass}" data-col-idx="${idx}" ${inlineStyle}>
        <div class="opt-th-top">
          ${planBadge}
          <span class="opt-th-lbl" ${isMulti ? `style="color:${colTxt};"` : ""}>${esc(opt.label || `${isBm ? "Pilihan" : "Option"} ${idx + 1}`)}</span>
          ${isRec ? `<span class="rec-tag">${isBm ? "CADANGAN TERBAIK" : "RECOMMENDED"}</span>` : ""}
        </div>
        <div class="opt-th-price" ${isMulti ? `style="color:${colTxt};"` : ""}>${esc(fmtRm(opt.monthly_myr))}<span>${isBm ? "/bln" : "/mo"}</span></div>
        <div class="opt-th-yr" ${isMulti ? `style="color:${colTxt};"` : ""}>${esc(fmtRm(opt.annual_myr))}${isBm ? "/thn" : "/yr"}</div>
      </th>`;
    })
    .join("");

  let lastSection: string | null = null;
  const totalCols = 1 + Math.max(1, options.length);
  const tbodyRows: string[] = [];

  matrixRows.forEach((row) => {
    const sec = translateSectionLabel(row.section || "Protection & Benefits", lang);
    if (sec !== lastSection) {
      lastSection = sec;
      tbodyRows.push(`<tr class="sec-divider-row"><td colspan="${totalCols}">${esc(sec)}</td></tr>`);
    }
    const isKhairat = /khairat|compassionate/i.test(String(row.label || ""));
    if (shouldMergeRowCells(row, options)) {
      const firstVal = Array.isArray(row.values) ? row.values[0] : "";
      tbodyRows.push(
        `<tr class="${isKhairat ? "khairat-row" : ""}"><td class="feat-col">${escMultiline(row.label || (isBm ? "Manfaat" : "Benefit"))}</td><td colspan="${options.length}" class="merged-cell">${formatMatrixCell(firstVal, lang)}</td></tr>`
      );
      return;
    }
    const cellsHtml = options
      .map((opt, idx) => {
        const isRec = Boolean(opt.recommended);
        const dimClass = hasSpotlight && spotlightColIdx !== idx ? "is-dimmed-col" : "";
        const focusClass = hasSpotlight && spotlightColIdx === idx ? "is-spotlight-col" : "";
        const raw = Array.isArray(row.values) ? row.values[idx] : "";
        return `<td class="${isRec ? "is-rec-col" : ""} ${dimClass} ${focusClass}" data-col-idx="${idx}">${formatMatrixCell(raw, lang)}</td>`;
      })
      .join("");

    tbodyRows.push(
      `<tr class="${isKhairat ? "khairat-row" : ""}"><td class="feat-col">${escMultiline(row.label || (isBm ? "Manfaat" : "Benefit"))}</td>${cellsHtml}</tr>`
    );
  });

  const customHtml =
    customFields.length > 0
      ? `<div class="sheet-notes-strip">${customFields
          .map((f) => `<span><strong>${esc(f.label)}:</strong> ${esc(f.value)}</span>`)
          .join("  |  ")}</div>`
      : "";

  const bannerText = isBm ? state.campaign_banner_bm || state.campaign_banner : state.campaign_banner;
  const promoHtml = bannerText
    ? `<div class="sheet-campaign-strip"><strong>${isBm ? "Info Kempen" : "Campaign"}:</strong> ${esc(bannerText)}</div>`
    : "";

  const advisorName = (state.advisor_name || "Jay").trim() || "Jay";
  const takeawayHtml = state.advisor_note
    ? `<div class="sheet-takeaway-strip"><strong>${isBm ? `Pandangan ${esc(advisorName)}` : `${esc(advisorName)}'s Takeaway`}:</strong> ${esc(state.advisor_note)}</div>`
    : "";

  const pillarsHtml =
    state.show_pillars !== false
      ? `<div class="sheet-pillars-strip">${ADVISORY_PILLARS.map(
          (p) =>
            `<div class="pillar-pill" style="background:${p.bg};border-color:${p.border};">${esc(p.label)}</div>`
        ).join("")}</div>`
      : "";

  const showBrand = state.show_branding !== false;
  const geSrc = state.custom_ge_logo || JPOS_BRAND_ASSETS.greatEasternPng || "";
  const ilSrc = state.custom_il_logo || JPOS_BRAND_ASSETS.iconLegacyPng || "";
  const agPhone = state.agency_phone || JPOS_BRAND_ASSETS.defaultAgencyPhone;
  const agAddr = state.agency_address || JPOS_BRAND_ASSETS.defaultAgencyAddress;

  const brandStripHtml =
    showBrand && (geSrc || ilSrc)
      ? `<div class="sheet-brand-strip">
          <div class="brand-ge-slot">${geSrc ? `<img class="brand-ge-img" src="${geSrc}" alt="Great Eastern" />` : esc(terms.operator)}</div>
          <div class="brand-il-slot">${ilSrc ? `<img class="brand-il-img" src="${ilSrc}" alt="Icon Legacy" />` : "Icon Legacy"}</div>
          <div class="brand-contact-slot">
            <div class="bc-tel">Tel: ${esc(agPhone)}</div>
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

  const featRowBorder = theme.featText.toUpperCase() === "#FFFFFF" ? "rgba(255,255,255,0.42)" : theme.border;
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

  const planHeadline = isMulti
    ? isBm
      ? "PERBANDINGAN PELBAGAI PELAN TAKAFUL"
      : "MULTI-PLAN TAKAFUL COMPARISON"
    : `${state.plan_name || (isBm ? "Perlindungan Peribadi" : "Personal Protection")} - ${isBm ? "PERBANDINGAN PELAN" : "SIDE-BY-SIDE COMPARISON"}`;

  return `
    <div class="proposal-sheet theme-${esc(theme.id)} ${isLandscape ? "is-landscape" : "is-portrait"} cols-${Math.max(1, options.length)}" style="${themeVars}">
      <div class="sheet-top">
        ${brandStripHtml}
        <div class="sheet-client-bar">
          <div class="scb-left">
            <span class="scb-name">${esc(state.client_name || "-")}</span>
            ${profileBits.length ? `<span class="scb-sep">|</span><span class="scb-meta">${profileBits.join("  |  ")}</span>` : ""}
          </div>
          <div class="scb-right">${metaBits.join("  |  ")}</div>
        </div>
        <div class="sheet-plan-banner">
          <div class="spb-title">${esc(planHeadline.toUpperCase())}</div>
          <div class="spb-sub">ICON LEGACY  |  ${esc(terms.operator.toUpperCase())}</div>
        </div>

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
          ${esc((isBm ? terms.disclaimerBm : terms.disclaimerEn).replace(/^(Prepared by|Disediakan oleh) Jay\b/, `$1 ${advisorName}`))}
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

  // 1. If content overflows, tighten padding first, then gently scale font (keeping readable >= 0.78)
  if (sheetEl.scrollHeight - sheetEl.clientHeight > 2) {
    for (let step = 0; step < 22; step++) {
      const overflow = sheetEl.scrollHeight - sheetEl.clientHeight;
      if (overflow <= 2) break;
      if (padScale > 0.62) {
        padScale = Math.max(0.56, Math.round((padScale - 0.04) * 1000) / 1000);
      } else {
        padScale = Math.max(0.52, Math.round((padScale - 0.02) * 1000) / 1000);
        scale = Math.max(0.76, Math.round((scale - 0.02) * 1000) / 1000);
      }
      sheetEl.style.setProperty("--fit-scale", String(scale));
      sheetEl.style.setProperty("--fit-pad", String(padScale));
    }
    return true;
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
        if (sheetEl.scrollHeight - sheetEl.clientHeight > 2) {
          sheetEl.style.setProperty("--fit-scale", String(scale));
          sheetEl.style.setProperty("--fit-pad", String(padScale));
          break;
        }
        scale = nextScale;
        padScale = nextPad;
      }
    }
  }
  return true;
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
  const liveSheet = document.querySelector<HTMLElement>("#tab-sheet .proposal-sheet");
  const printSheet = printRoot.querySelector<HTMLElement>(".proposal-sheet");
  if (printSheet) {
    if (liveSheet && liveSheet.clientHeight > 0) {
      autoFitSheet(liveSheet);
      printSheet.style.setProperty("--fit-scale", liveSheet.style.getPropertyValue("--fit-scale") || "1");
      printSheet.style.setProperty("--fit-pad", liveSheet.style.getPropertyValue("--fit-pad") || "1");
    } else {
      const probe = document.createElement("div");
      probe.style.cssText = "position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none;";
      probe.innerHTML = printRoot.innerHTML;
      document.body.appendChild(probe);
      const probeSheet = probe.querySelector<HTMLElement>(".proposal-sheet");
      if (probeSheet) {
        autoFitSheet(probeSheet);
        printSheet.style.setProperty("--fit-scale", probeSheet.style.getPropertyValue("--fit-scale") || "1");
        printSheet.style.setProperty("--fit-pad", probeSheet.style.getPropertyValue("--fit-pad") || "1");
      }
      probe.remove();
    }
  }
}

export function exportPdf(state: ProposalState): void {
  preparePrintRoot(state);
  setTimeout(() => {
    window.print();
  }, 60);
}

export function buildNanoBananaPrompt(state: ProposalState): string {
  const terms = getTerminology(state.product_line);
  const isLandscape = state.orientation === "landscape";
  const ratioDesc = isLandscape
    ? "16:9 widescreen landscape infographic (1600x900)"
    : "4:5 vertical mobile infographic (1080x1350)";
  const options = Array.isArray(state.options) ? state.options.slice(0, 5) : [];
  const matrixRows = getResolvedMatrixRows(state, options);

  const optLines = options.map((opt, idx) => {
    const rec = opt.recommended ? " [RECOMMENDED GOLD/AMBER HIGHLIGHT]" : "";
    return `Column ${idx + 1}: ${sanitizeNoEmDash(opt.label)}${rec} | ${fmtRm(opt.monthly_myr)}/mo (${fmtRm(opt.annual_myr)}/yr) | ${terms.coverLabel}: ${fmtRm(opt.sum_covered_myr)}`;
  });

  const gapRows: string[] = [];
  matrixRows.slice(0, 6).forEach((row) => {
    const vals = (row.values || [])
      .slice(0, options.length)
      .map((v) => (isGapValue(v) ? "Not Included" : v.replace(/\n/g, " / ")));
    gapRows.push(`- ${sanitizeNoEmDash(row.label).replace(/\n/g, " ")}: ${vals.join(" | ")}`);
  });

  const promoLine = state.campaign_banner ? `\nPromo Banner Strip: "${sanitizeNoEmDash(state.campaign_banner)}"` : "";

  return sanitizeNoEmDash(
    `Create a sleek, modern private-wealth insurance comparison poster in ${ratioDesc}.\n` +
      `Style & Colors: Icon Legacy editorial design on Deep Ocean Teal (#071418) background with crisp hairline borders (#16343E), Icon Legacy Teal (#00A9B5) accents, Warm Amber/Gold (#F5A623) highlight badge on the recommended column, and clean Manrope + JetBrains Mono typography. Keep layout minimal with generous breathing space and zero clutter.\n` +
      `Header: "ICON LEGACY | ${terms.operator.toUpperCase()}" | Title: "${sanitizeNoEmDash(state.client_name || "Client")}'s ${sanitizeNoEmDash(state.plan_name || "Protection")} Options" (${state.age ? `Age ${state.age}, ` : ""}${formatSmokerDisplay(state.smoker, false)}).\n` +
      `Side-by-Side Comparison Columns:\n${optLines.join("\n")}\n` +
      `Key Benefit & Gap Matrix Rows (highlight any "Not Included" cells subtly in muted gray and checkmarks in Teal):\n${gapRows.join("\n")}` +
      promoLine +
      `\nFooter micro-text: "${terms.operator} illustration summary. Actual terms follow underwriting & official PDS."`
  );
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = sanitizeNoEmDash(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  lineWidth?: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth || 2;
    ctx.stroke();
  }
}

export function renderPosterCanvas(canvas: HTMLCanvasElement | null, state: ProposalState): void {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const isLandscape = state.orientation === "landscape";
  const W = isLandscape ? 1600 : 1080;
  const H = isLandscape ? 900 : 1350;
  canvas.width = W;
  canvas.height = H;

  const terms = getTerminology(state.product_line);
  const options = Array.isArray(state.options) ? state.options.slice(0, 5) : [];

  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, "#071418");
  bgGrad.addColorStop(1, "#0B2229");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const radGrad = ctx.createRadialGradient(W * 0.85, H * 0.1, 10, W * 0.85, H * 0.1, W * 0.48);
  radGrad.addColorStop(0, "rgba(0, 169, 181, 0.20)");
  radGrad.addColorStop(1, "rgba(0, 169, 181, 0)");
  ctx.fillStyle = radGrad;
  ctx.fillRect(0, 0, W, H);

  const padX = 56;
  let curY = isLandscape ? 54 : 66;

  ctx.fillStyle = "#00A9B5";
  ctx.font = `700 ${isLandscape ? 17 : 19}px "Manrope", "Segoe UI", sans-serif`;
  ctx.fillText(sanitizeNoEmDash(`ICON LEGACY  |  ${terms.operator.toUpperCase()}`), padX, curY);
  curY += isLandscape ? 44 : 52;

  ctx.fillStyle = "#F4F7F8";
  ctx.font = `700 ${isLandscape ? 42 : 46}px "Manrope", "Segoe UI", sans-serif`;
  ctx.fillText(sanitizeNoEmDash(`${state.client_name || "Client"}'s ${state.plan_name || "Protection"} Options`), padX, curY);
  curY += isLandscape ? 30 : 36;

  ctx.fillStyle = "#8BA4AD";
  ctx.font = `500 ${isLandscape ? 18 : 20}px "Inter", "Segoe UI", sans-serif`;
  ctx.fillText(sanitizeNoEmDash([state.payment_term, state.coverage_term].filter(Boolean).join(" | ")), padX, curY);
  curY += isLandscape ? 34 : 42;

  const count = Math.max(1, options.length);
  if (isLandscape) {
    const gap = 16;
    const cardW = (W - padX * 2 - gap * (count - 1)) / count;
    const cardH = 490;
    options.forEach((opt, i) => {
      const cx = padX + i * (cardW + gap);
      const isRec = Boolean(opt.recommended);
      roundRect(ctx, cx, curY, cardW, cardH, 14, "#0B1D23", isRec ? "#F5A623" : "#16343E", isRec ? 3 : 1.5);
      roundRect(ctx, cx, curY, cardW, 7, 4, isRec ? "#F5A623" : "#00A9B5");

      let iy = curY + 42;
      ctx.fillStyle = isRec ? "#F5A623" : "#F4F7F8";
      ctx.font = `700 ${count > 3 ? 19 : 22}px "Manrope", sans-serif`;
      ctx.fillText(sanitizeNoEmDash(opt.label || `Option ${i + 1}`), cx + 18, iy);
      iy += 46;

      ctx.fillStyle = "#00A9B5";
      ctx.font = `700 ${count > 3 ? 30 : 36}px "Manrope", sans-serif`;
      ctx.fillText(fmtRm(opt.monthly_myr), cx + 18, iy);
      iy += 28;

      ctx.fillStyle = "#8BA4AD";
      ctx.font = '500 15px "JetBrains Mono", monospace';
      ctx.fillText(`${fmtRm(opt.annual_myr)} / yr`, cx + 18, iy);
      iy += 32;

      ctx.fillStyle = "#F4F7F8";
      ctx.font = '600 16px "Inter", sans-serif';
      ctx.fillText(`${terms.coverLabel}: ${fmtRm(opt.sum_covered_myr)}`, cx + 18, iy);
      iy += 32;

      ctx.fillStyle = "#B8CDD4";
      ctx.font = '400 15px "Inter", sans-serif';
      (opt.highlights || []).slice(0, 4).forEach((hl) => {
        wrapLines(ctx, `+ ${hl}`, cardW - 36).slice(0, 2).forEach((ln) => {
          if (iy < curY + cardH - 24) {
            ctx.fillText(ln, cx + 18, iy);
            iy += 22;
          }
        });
        iy += 4;
      });
    });
  } else {
    const gap = 14;
    const availH = 920;
    const cardH = Math.min(240, Math.floor((availH - gap * (count - 1)) / count));
    const cardW = W - padX * 2;
    options.forEach((opt, i) => {
      const isRec = Boolean(opt.recommended);
      roundRect(ctx, padX, curY, cardW, cardH, 16, "#0B1D23", isRec ? "#F5A623" : "#16343E", isRec ? 3 : 1.5);
      roundRect(ctx, padX, curY, 9, cardH, 4, isRec ? "#F5A623" : "#00A9B5");

      ctx.fillStyle = isRec ? "#F5A623" : "#F4F7F8";
      ctx.font = '700 24px "Manrope", sans-serif';
      ctx.fillText(sanitizeNoEmDash(opt.label || `Option ${i + 1}`), padX + 28, curY + 44);

      ctx.fillStyle = "#B8CDD4";
      ctx.font = '600 20px "Inter", sans-serif';
      ctx.fillText(`${terms.coverLabel}: ${fmtRm(opt.sum_covered_myr)}`, padX + 28, curY + 78);

      ctx.textAlign = "right";
      ctx.fillStyle = "#00A9B5";
      ctx.font = '700 34px "Manrope", sans-serif';
      ctx.fillText(`${fmtRm(opt.monthly_myr)}/mo`, padX + cardW - 26, curY + 48);
      ctx.fillStyle = "#8BA4AD";
      ctx.font = '500 17px "JetBrains Mono", monospace';
      ctx.fillText(`${fmtRm(opt.annual_myr)}/yr`, padX + cardW - 26, curY + 76);
      ctx.textAlign = "left";

      const hlStr = (opt.highlights || []).slice(0, 3).join("  |  ");
      ctx.fillStyle = "#8BA4AD";
      ctx.font = '400 16px "Inter", sans-serif';
      let hy = curY + 114;
      wrapLines(ctx, hlStr, cardW - 56).slice(0, 2).forEach((ln) => {
        if (hy < curY + cardH - 16) {
          ctx.fillText(ln, padX + 28, hy);
          hy += 23;
        }
      });
      curY += cardH + gap;
    });
  }

  const footY = H - (isLandscape ? 68 : 96);
  ctx.strokeStyle = "#16343E";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, footY);
  ctx.lineTo(W - padX, footY);
  ctx.stroke();

  const posterAdvisor = (state.advisor_name || "Jay").trim() || "Jay";
  ctx.fillStyle = "#F4F7F8";
  ctx.font = '700 18px "Manrope", sans-serif';
  ctx.fillText(`${posterAdvisor} | Icon Legacy (${terms.operator})`, padX, footY + 34);
  ctx.fillStyle = "#7F9CA6";
  ctx.font = '400 13px "Inter", sans-serif';
  ctx.fillText("For illustration summary only. Actual terms follow underwriting, waiting periods & official PDS.", padX, footY + 56);
}

export function exportPosterPng(state: ProposalState): void {
  const canvas = document.createElement("canvas");
  renderPosterCanvas(canvas, state);
  const dataUrl = canvas.toDataURL("image/png");
  const slug = `${state.client_name || "client"}-${state.plan_name || "proposal"}-${state.orientation || "portrait"}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `${slug}-backup-poster.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function detectGapPitch(state: ProposalState, options: OptionItem[]): { en: string; bm: string } {
  const recIdx = options.findIndex((o) => o.recommended);
  if (recIdx <= 0 || !Array.isArray(state.matrix_rows)) return { en: "", bm: "" };
  const baseLabel = sanitizeNoEmDash((options[0] && options[0].label) || "the lower option").split(" - ")[0];
  const recLabel = sanitizeNoEmDash((options[recIdx] && options[recIdx].label) || "my pick").split(" - ")[0];

  for (const row of state.matrix_rows) {
    const vals = row.values || [];
    if (isGapValue(vals[0]) && !isGapValue(vals[recIdx])) {
      const feat = sanitizeNoEmDash(row.label || "extra protection").replace(/\n/g, " ");
      return {
        en: `\n\nQuick heads-up: ${baseLabel} leaves out ${feat}, whereas ${recLabel} already covers it.`,
        bm: `\n\nSatu perbezaan penting: ${baseLabel} tidak termasuk ${feat}, manakala ${recLabel} sudah lengkap sekali.`,
      };
    }
  }
  return { en: "", bm: "" };
}

export function buildWhatsAppPitches(state: ProposalState) {
  const terms = getTerminology(state.product_line);
  const clientName = sanitizeNoEmDash(state.client_name || "there");
  const planName = sanitizeNoEmDash(state.plan_name || "Protection");
  const options = Array.isArray(state.options) ? state.options.slice(0, 5) : [];
  const slotEn = sanitizeNoEmDash(state.meeting_slot_en || "our upcoming chat");
  const slotBm = sanitizeNoEmDash(state.meeting_slot_bm || "sesi kita nanti");

  const linesEn = options.map((opt) => {
    const tag = opt.recommended ? " (my pick)" : "";
    return `- ${sanitizeNoEmDash(opt.label || "Option")}${tag}: ${fmtRm(opt.sum_covered_myr)} ${terms.coverLabel} | ${fmtRm(opt.monthly_myr)}/mo`;
  });
  const linesBm = options.map((opt, idx) => {
    const lbl = sanitizeNoEmDash(opt.label || `Pilihan ${idx + 1}`).replace(/^Option\b/i, "Pilihan");
    const tag = opt.recommended ? " (cadangan saya)" : "";
    return `- ${lbl}${tag}: Perlindungan ${fmtRm(opt.sum_covered_myr)} | ${fmtRm(opt.monthly_myr)}/bln`;
  });

  const gapCallout = detectGapPitch(state, options);
  const promoEn = state.campaign_banner ? `\n\nPromo note: ${sanitizeNoEmDash(state.campaign_banner)}` : "";
  const promoBm = state.campaign_banner_bm
    ? `\n\nInfo kempen: ${sanitizeNoEmDash(state.campaign_banner_bm)}`
    : state.campaign_banner
      ? `\n\nInfo kempen: ${sanitizeNoEmDash(state.campaign_banner)}`
      : "";

  const en = sanitizeNoEmDash(
    `Hey ${clientName}! Just put your ${planName} options into a clean 1-page comparison so it's super easy to scan:\n\n` +
      linesEn.join("\n") +
      gapCallout.en +
      promoEn +
      `\n\nSending the 1-page summary right after this. Have a quick glance before ${slotEn} and let me know which monthly range feels most comfortable! (Subject to underwriting & official PDS.)`
  );

  const bm = sanitizeNoEmDash(
    `Hai ${clientName}! Saya dah susunkan pilihan ${planName} anda dalam 1 muka surat ringkas supaya senang nak banding terus:\n\n` +
      linesBm.join("\n") +
      gapCallout.bm +
      promoBm +
      `\n\nSaya hantar ringkasan 1 muka surat lepas ni ya. Tengok santai-santai sebelum ${slotBm}, nanti beritahu anggaran bulanan mana yang paling selesa! (Tertakluk kepada pengunderaitan & PDS rasmi.)`
  );

  return {
    en,
    bm,
    complianceEn: checkCompliance(en, terms.line),
    complianceBm: checkCompliance(bm, terms.line),
  };
}
