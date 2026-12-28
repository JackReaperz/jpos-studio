import { combined, multiply } from "./money";
import { formatCatalogError } from "./error-catalog";
import { openPdfWithOxide, PdfPasswordError, redactNric, type PdfTextItem, type PdfDocumentReader } from "./pdf-engine";
import { defaultKeywordScanner } from "./keyword-scanner";
import {
  getCatalogRiderById,
  matchPlanFromCatalog,
  matchRiderFromCatalog,
  type CatalogRider,
} from "./product-catalog";
import type {
  CashValueMilestone,
  CashValueRow,
  CustomField,
  DebugLayoutHeaderMeta,
  DetectedRuleSummary,
  MajestikMeta,
  MatrixRow,
  OptionItem,
  ParsedQuotation,
  PlanThemeId,
  ProductLine,
  ProposalState,
  RiderItem,
  SurrenderAccounts,
} from "./types";

export { redactNric };

type SinglePlanTheme = Exclude<PlanThemeId, "auto" | "multi">;

interface YRow {
  y: number;
  items: PdfTextItem[];
}

interface CashValueLayout {
  mode: "megaplus" | "split_pia_pua" | "standard";
  allowPlainYear: boolean;
  annualPaidRange: [number, number];
  lowX?: number;
  highX?: number;
  piaLowX?: number;
  piaHighX?: number;
  puaLowX?: number;
  puaHighX?: number;
  colTol: number;
}

export function cleanNumber(str: unknown): number | null {
  if (str === null || str === undefined) return null;
  const cleaned = String(str)
    .replace(/RM/gi, "")
    .replace(/,/g, "")
    .replace(/[*^\u2020\u2021\s]+$/g, "")
    .trim();
  if (!cleaned || cleaned === "-" || cleaned.toLowerCase() === "n/a") return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

const LOWERCASE_NAME_PARTICLES = new Set(["bin", "binti", "bt", "bt.", "a/l", "a/p", "s/o", "d/o"]);

const HONORIFIC_RE =
  /^(?:mr|mrs|ms|miss|encik|en|puan|pn|cik|dr|dato|dato'|datuk|haji|hj|hajah|hjh|prof|ir|ustaz|ustazah)\.?$/i;

function titleCaseToken(token: string): string {
  return token
    .split(/([-'])/)
    .map((part) => {
      if (part === "-" || part === "'" || !part) return part;
      return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
    })
    .join("");
}

export function formatClientName(raw: string): string {
  const cleaned = String(raw || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";

  return cleaned
    .split(" ")
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && LOWERCASE_NAME_PARTICLES.has(lower)) {
        return lower;
      }
      if (HONORIFIC_RE.test(word)) {
        return titleCaseToken(word);
      }
      const hasUpper = /[A-Z]/.test(word);
      const hasLower = /[a-z]/.test(word);
      // Preserve intentional mixed-case surnames like McDonald or DeSilva
      if (hasUpper && hasLower && /^[A-Z]/.test(word)) {
        return word;
      }
      return titleCaseToken(word);
    })
    .join(" ");
}

export function shortProductLabel(planName: string): string {
  const cleaned = String(planName || "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "Plan";

  const stripped = cleaned
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/^(?:i-?Great|Great\s+Eastern(?:\s+Takaful|\s+Life)?)\s+/i, "")
    .replace(/\s+Basic$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return stripped || cleaned;
}

export function buildProductOptionLabels(items: Array<{ plan_name?: string }>): string[] {
  const bases = items.map((it) => shortProductLabel(it.plan_name || ""));
  const totals = new Map<string, number>();
  for (const base of bases) {
    const key = base.toLowerCase();
    totals.set(key, (totals.get(key) || 0) + 1);
  }
  const seen = new Map<string, number>();
  return bases.map((base) => {
    const key = base.toLowerCase();
    if ((totals.get(key) || 0) <= 1) return base;
    const count = (seen.get(key) || 0) + 1;
    seen.set(key, count);
    return `${base} ${count}`;
  });
}

const GENERIC_OPTION_LABEL_RE = /^(?:Option|Pilihan)\s+[A-E1-5](?:\s*-\s*(.*))?$/i;
const GENERIC_TIER_SUFFIX_RE = /^(?:Core|Plus|Balanced|Enhanced|Max\s*Shield|Teras|Seimbang|Lanjutan|Perisai\s*Maksimum|Plan)$/i;

/**
 * Resolves concise product-name display labels (e.g. "Evo 1", "Evo 2", "Nova 1", "Chinta")
 * for Comparison Matrix headers, Present Mode, DOCX export, and WhatsApp Pitches.
 * Automatically upgrades legacy "Option A - ..." labels from saved drafts while keeping
 * intentional custom advisor names intact.
 */
export function resolveOptionDisplayLabels(
  options: Array<{ label?: string; plan_name?: string }>,
  fallbackPlanName = "",
): string[] {
  const cleanFallback =
    fallbackPlanName && !/multi-?plan/i.test(fallbackPlanName) ? fallbackPlanName.trim() : "";

  const resolvedBases: Array<{ isCustom: boolean; text: string }> = options.map((opt, idx) => {
    const rawLabel = String(opt.label || "").trim();
    const legacyMatch = rawLabel.match(GENERIC_OPTION_LABEL_RE);

    if (rawLabel && !legacyMatch) {
      return { isCustom: true, text: rawLabel };
    }

    const suffix = legacyMatch?.[1]?.trim() || "";
    const candidatePlan =
      String(opt.plan_name || "").trim() ||
      (suffix && !GENERIC_TIER_SUFFIX_RE.test(suffix) ? suffix : "") ||
      cleanFallback;

    if (candidatePlan) {
      return { isCustom: false, text: shortProductLabel(candidatePlan) };
    }

    return { isCustom: true, text: rawLabel || `Plan ${idx + 1}` };
  });

  const totals = new Map<string, number>();
  for (const item of resolvedBases) {
    if (item.isCustom) continue;
    const key = item.text.toLowerCase();
    totals.set(key, (totals.get(key) || 0) + 1);
  }

  const seen = new Map<string, number>();
  return resolvedBases.map((item) => {
    if (item.isCustom) return item.text;
    const key = item.text.toLowerCase();
    if ((totals.get(key) || 0) <= 1) return item.text;
    const count = (seen.get(key) || 0) + 1;
    seen.set(key, count);
    return `${item.text} ${count}`;
  });
}

function titleCasePhrase(str: string): string {
  return String(str || "")
    .trim()
    .replace(/\b([a-z])([a-z]*)/gi, (_m, first: string, rest: string) => {
      const word = first + rest;
      if (/^(?:of|in|at|to|or|and|per|on|for|the|by)$/i.test(word)) return word.toLowerCase();
      if (/^(?:RM|TPD|CI|TGJ|PA|MY|YR|MTH|PIA|PUA|IB|ANB|ILTP|ILP|PDS|R&B|GE)$/i.test(word)) {
        return word.toUpperCase();
      }
      return first.toUpperCase() + rest.toLowerCase();
    });
}

function groupRowsByY(items: PdfTextItem[], tolerance = 4.5): YRow[] {
  const sorted = [...items].sort((a, b) => (b.y !== a.y ? b.y - a.y : a.x - b.x));
  const rows: YRow[] = [];
  for (const item of sorted) {
    let target: YRow | null = null;
    for (const row of rows) {
      if (Math.abs(row.y - item.y) <= tolerance) {
        target = row;
        break;
      }
    }
    if (!target) {
      target = { y: item.y, items: [] };
      rows.push(target);
    }
    target.items.push(item);
  }
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
  }
  return rows;
}

function getFieldAfterLabel(rows: YRow[], labelRegex: RegExp, maxX = 300): string {
  const rightColStopRe = /^(?:Contribution|Premium)\s*Mode|^Term\s+of\s+Certificate/i;
  for (const row of rows) {
    const idx = row.items.findIndex((it) => labelRegex.test(it.text));
    if (idx === -1) continue;
    const labelItem = row.items[idx];
    const sameItemColon = labelItem.text.match(/:\s*(.+)$/);
    if (sameItemColon && sameItemColon[1].trim()) {
      return sameItemColon[1].trim();
    }
    const rest: string[] = [];
    for (const it of row.items.slice(idx + 1)) {
      if (it.x >= maxX || rightColStopRe.test(it.text.trim())) break;
      if (it.x <= labelItem.x) continue;
      const cleaned = it.text.replace(/^:\s*/, "").trim();
      if (cleaned) rest.push(cleaned);
    }
    if (rest.length > 0) return rest.join(" ").replace(/^:\s*/, "").trim();

    const rightAny = row.items
      .slice(idx + 1)
      .filter((it) => it.x < maxX && !rightColStopRe.test(it.text.trim()))
      .map((it) => it.text.replace(/^:\s*/, "").trim())
      .filter(Boolean);
    if (rightAny.length > 0) return rightAny[0];
  }
  return "";
}

export function extractClientProfile(page2Items: PdfTextItem[]) {
  const tableHdr = page2Items.find((it) => /BENEFIT\s*TABLE/i.test(it.text));
  const topItems = tableHdr ? page2Items.filter((it) => it.y > tableHdr.y) : page2Items;
  const p2Rows = groupRowsByY(page2Items, 4.5);

  const personCoveredHdr = topItems.find((it) => /Person\s+Covered/i.test(it.text));
  const participantHdr = topItems.find(
    (it) =>
      /\bParticipant\b/i.test(it.text) &&
      !/Investment|Account|Fund|Contribution|Benefit|Summary|Illustration|Person\s+Covered/i.test(it.text),
  );

  let profileRows = p2Rows;
  let profileMaxX = 300;

  if (personCoveredHdr && participantHdr) {
    const sideBySide =
      Math.abs(personCoveredHdr.y - participantHdr.y) <= 20 &&
      Math.abs(personCoveredHdr.x - participantHdr.x) > 80;
    if (sideBySide) {
      if (personCoveredHdr.x < participantHdr.x) {
        const splitX = participantHdr.x - 10;
        const slice = topItems.filter((it) => it.y <= personCoveredHdr.y + 4 && it.x < splitX);
        profileRows = groupRowsByY(slice, 4.5);
        profileMaxX = splitX;
      } else {
        const splitX = personCoveredHdr.x - 10;
        const slice = topItems.filter((it) => it.y <= personCoveredHdr.y + 4 && it.x >= splitX);
        profileRows = groupRowsByY(slice, 4.5);
        profileMaxX = Infinity;
      }
    } else if (personCoveredHdr.y > participantHdr.y) {
      const slice = topItems.filter((it) => it.y <= personCoveredHdr.y + 4 && it.y > participantHdr.y + 4);
      profileRows = groupRowsByY(slice, 4.5);
      profileMaxX = 300;
    } else {
      const slice = topItems.filter((it) => it.y <= personCoveredHdr.y + 4);
      profileRows = groupRowsByY(slice, 4.5);
      profileMaxX = 300;
    }
  }

  const readProfileField = (re: RegExp) =>
    getFieldAfterLabel(profileRows, re, profileMaxX) || getFieldAfterLabel(p2Rows, re, 300);

  const clientName = formatClientName(readProfileField(/^Name(?:\s*:|$)/i));
  const gender = readProfileField(/^Gender/i);
  const ageStr = readProfileField(/^Age Next Birthday/i);
  const ageNum: number | "" = Number(ageStr) || "";
  const status = readProfileField(/^Smoker/i);
  const smoker = /^(yes|smoker|ya|perokok|true)$/i.test(status)
    ? "Yes"
    : /^(no|non[- ]?smoker|tidak|bukan perokok|false)$/i.test(status)
      ? "No"
      : "";
  const occRaw = readProfileField(/^Occupation Class/i);
  const occClass = occRaw ? (/class/i.test(occRaw) ? titleCasePhrase(occRaw) : `Class ${occRaw}`) : "";

  return { clientName, gender, ageNum, smoker, occClass };
}

function getRightColumnField(rows: YRow[], labelRegex: RegExp): string {
  for (const row of rows) {
    const idx = row.items.findIndex((it) => labelRegex.test(it.text));
    if (idx === -1) continue;
    const labelItem = row.items[idx];
    const sameColon = labelItem.text.match(/:\s*(.+)$/);
    if (sameColon && sameColon[1].trim()) return sameColon[1].trim();
    const rest = row.items
      .slice(idx + 1)
      .filter((it) => it.x > labelItem.x)
      .map((it) => it.text.replace(/^:\s*/, "").trim())
      .filter(Boolean);
    if (rest.length > 0) return rest.join(" ").replace(/^:\s*/, "").trim();
  }
  return "";
}

function parseNotesLegend(items: PdfTextItem[], page3Items: PdfTextItem[]): Record<string, string> {
  const map: Record<string, string> = {};
  const notesItem = items.find((it) => /^NOTES?:/i.test(it.text));
  if (notesItem) {
    const rows = groupRowsByY(
      items.filter((it) => it.y < notesItem.y && it.y > notesItem.y - 90),
      4.5,
    );
    for (const row of rows) {
      const joined = row.items.map((i) => i.text).join(" ");
      const m = joined.match(/^([A-Z][A-Z0-9\s-]{1,14}?)\s*:\s*(.+)$/);
      if (m) {
        map[m[1].replace(/\s+/g, " ").trim()] = m[2].trim();
      }
    }
  }
  if (Array.isArray(page3Items) && page3Items.length > 0) {
    const p3Rows = groupRowsByY(page3Items, 4.5);
    for (const row of p3Rows) {
      const joined = row.items
        .map((i) => i.text)
        .join(" ")
        .trim();
      if (/^\^|^\*|Subject to terms|PIDM|PRODUCT DISCLOSURE/i.test(joined)) break;
      const m = joined.match(/^([A-Z][A-Z0-9\s-]{1,14}?)\s*:\s*(.+)$/);
      if (m) {
        const key = m[1].replace(/\s+/g, " ").trim();
        if (!map[key]) map[key] = m[2].trim();
      }
    }
  }
  return map;
}

function formatIsoDate(dateStr: string): string {
  const m = String(dateStr || "").match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (!m) return "";
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

export function fmtRmSimple(amount: unknown): string {
  if (amount === null || amount === undefined || amount === "") return "";
  if (typeof amount === "string") {
    const t = amount.trim();
    if (!t || /^included$/i.test(t) || /^yes$/i.test(t)) return /^included$/i.test(t) ? "Included" : t;
    const num = cleanNumber(t);
    if (num === null) return t;
    return Number.isInteger(num)
      ? `RM${num.toLocaleString("en-MY")}`
      : `RM${num.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return "";
  return Number.isInteger(num)
    ? `RM${num.toLocaleString("en-MY")}`
    : `RM${num.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function inRange(item: PdfTextItem, range: [number, number] | null): boolean {
  return Boolean(range && item.x >= range[0] && item.x < range[1]);
}

function pickNumericItem(items: PdfTextItem[], range: [number, number] | null) {
  return items.find((i) => inRange(i, range) && cleanNumber(i.text) !== null);
}

// PDF Oxide can split "1,081.55" into "1," and "081.55". Never accept just the suffix.
function benefitAmount(
  items: PdfTextItem[],
  range: [number, number] | null,
  field: "monthly contribution" | "annual contribution" | "benefit amount",
  issues: string[],
) {
  const parts = items.filter((i) => inRange(i, range) && i.text !== "-");
  if (!parts.some((i) => /\d/.test(i.text))) return null;

  const invalid = () => {
    issues.push("Unclear " + field + " in the Benefit Table");
    return null;
  };
  // Reject a number cut by a column boundary instead of accepting the portion inside it.
  const before = items[items.indexOf(parts[0]) - 1];
  const after = items[items.indexOf(parts[parts.length - 1]) + 1];
  if (/[,.]$/.test(before?.text ?? "") || /^[,.]/.test(after?.text ?? "")) return invalid();
  for (let i = 1; i < parts.length; i++) {
    const prev = parts[i - 1];
    if (prev.width == null || !prev.height) return invalid();
    // Allow small typesetting gaps, not a jump to a different cell or baseline.
    const gap = parts[i].x - (prev.x + prev.width);
    if (Math.abs(gap) > prev.height / 2 || Math.abs(parts[i].y - prev.y) > prev.height / 4) return invalid();
  }

  // Keep gaps between bare digits: two independent numbers must not become one.
  const amount = parts
    .map((i) => i.text)
    .join(" ")
    .replace(/^RM\s*/i, "")
    .replace(/[\s*^†‡]+$/, "")
    .replace(/\s*([,.])\s*/g, "$1");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(amount)) return invalid();
  return cleanNumber(amount) ?? invalid();
}

export function parseBenefitTable(items: PdfTextItem[], legendMap: Record<string, string>, planName: string) {
  const issues: string[] = [];
  const tableHdr = items.find((it) => /BENEFIT\s*TABLE/i.test(it.text));
  const totalItem = items.find((it) => /^Total\s*\(RM\)/i.test(it.text));
  if (!tableHdr) {
    return {
      issues,
      benefitHeaders: [] as DebugLayoutHeaderMeta[],
      riders: [] as RiderItem[],
      basicSumCovered: null as number | null,
      basicAnnual: null as number | null,
      totalMonthly: null as number | null,
      totalAnnual: null as number | null,
      coverageTermYears: null as number | null,
      paymentTermYears: null as number | null,
    };
  }

  const basicPlanRow =
    items.find((it) => it.y < tableHdr.y && /^\d{4}\s*-\s*Basic Plan/i.test(it.text)) ||
    items.find((it) => it.y < tableHdr.y && it.x < 50 && /^Basic Plan\*?$/i.test(it.text.trim()));
  const headerBottomY = basicPlanRow ? basicPlanRow.y + 4 : tableHdr.y - 75;
  const lowerY = totalItem ? totalItem.y - 5 : 40;

  const headerItems = items.filter((it) => it.y < tableHdr.y && it.y > headerBottomY);
  const benefitHeaders: DebugLayoutHeaderMeta[] = headerItems
    .filter((i) => /Basic\s*Plan|Rider|Payment\s*Term|Coverage|Benefit|Annual|Monthly|Loading|Tax/i.test(i.text))
    .map((i) => ({ label: i.text.trim(), x: i.x, y: i.y }));
  const payTermHdr = headerItems.find((i) => /Payment\s*Term/i.test(i.text));
  const covTermHdr = headerItems.find(
    (i) =>
      ((/^Coverage(?:\s*Term)?$/i.test(i.text.trim()) || /Coverage\s*Term/i.test(i.text.trim())) &&
        (!payTermHdr || i.x > payTermHdr.x + 20)) ||
      (!payTermHdr && /^Term$/i.test(i.text.trim()) && i.x > 110),
  );
  const benefitHdr = headerItems.find(
    (i) => /Benefit\s*Amount|^Benefit$/i.test(i.text.trim()) && (!covTermHdr || i.x > covTermHdr.x + 20),
  );
  const annualHdr = headerItems.find((i) => /^Annualised/i.test(i.text.trim()) || /^Annual$/i.test(i.text.trim()));
  const loadingHdrs = headerItems
    .filter((i) => /Extra\s+Loading|Extra\s+Mortality|Extra\s+Contribution|^Loading$/i.test(i.text.trim()))
    .sort((a, b) => a.x - b.x);
  const monthlyHdr = headerItems.find((i) => /^Monthly/i.test(i.text.trim()));

  const leftColMaxX = payTermHdr
    ? Math.max(100, payTermHdr.x - 10)
    : covTermHdr
      ? Math.max(95, covTermHdr.x - 10)
      : 125;
  const payTermRange: [number, number] | null = payTermHdr && covTermHdr ? [leftColMaxX, covTermHdr.x + 12] : null;
  const covTermRange: [number, number] =
    covTermHdr && benefitHdr ? [payTermRange ? payTermRange[1] : leftColMaxX, benefitHdr.x + 10] : [125, 172];
  const benefitAmtRange: [number, number] = benefitHdr && annualHdr ? [covTermRange[1], annualHdr.x - 20] : [172, 235];
  const annualUpperX = loadingHdrs.length > 0 ? loadingHdrs[0].x - 10 : monthlyHdr ? monthlyHdr.x - 50 : 315;
  const annualRange: [number, number] = [benefitAmtRange[1], Math.max(benefitAmtRange[1] + 40, annualUpperX)];
  const monthlyMinX = monthlyHdr
    ? Math.max(monthlyHdr.x - 15, loadingHdrs.length > 0 ? loadingHdrs[loadingHdrs.length - 1].x + 75 : 0)
    : 490;
  const monthlyRange: [number, number] | null = monthlyHdr ? [monthlyMinX, Infinity] : null;
  // Some MPOS layouts put a separate Tax subcolumn just before each charge.
  // Its header can start slightly left of the broader annual/monthly range.
  for (const range of [annualRange, monthlyRange]) {
    if (!range) continue;
    const tax = headerItems.find((i) => /^Tax$/i.test(i.text) && i.x < range[1] && i.x + (i.width ?? 0) >= range[0]);
    if (tax?.width) range[0] = tax.x + tax.width;
  }

  const tableItems = items.filter((it) => it.y <= headerBottomY && it.y >= lowerY);
  const rows = groupRowsByY(tableItems, 4.5);

  const pendingLeft: string[] = [];
  let deathLabelY: number | undefined;
  let basicSectionCovTerm: number | null = null;
  let basicSectionPayTerm: number | null = null;
  let pendingCovTerm: number | null = null;
  let pendingPayTerm: number | null = null;
  const riders: RiderItem[] = [];
  let currentSection = "";
  let totalMonthly: number | null = null;
  let totalAnnual: number | null = null;
  let basicSumCovered: number | null = null;
  let basicAnnual: number | null = null;
  let coverageTermYears: number | null = null;
  let paymentTermYears: number | null = null;

  for (const row of rows) {
    const leftTexts = row.items.filter((i) => i.x < leftColMaxX).map((i) => i.text);
    const rightItems = row.items.filter((i) => i.x >= leftColMaxX);
    const leftJoined = leftTexts.join(" ").replace(/\s+/g, " ").trim();
    if (/^Death\s*\/\s*TPD/i.test(leftJoined)) deathLabelY = row.y;

    if (/^Total\s*\(RM\)/i.test(leftJoined)) {
      totalAnnual = benefitAmount(rightItems, annualRange, "annual contribution", issues);
      totalMonthly = benefitAmount(rightItems, monthlyRange, "monthly contribution", issues);
      continue;
    }

    if (/^\d{4}\s*-\s*Basic Plan/i.test(leftJoined) || /^Basic Plan\*?$/i.test(leftJoined)) {
      currentSection = "Basic Plan";
      pendingLeft.length = 0;
      pendingCovTerm = null;
      pendingPayTerm = null;
      continue;
    }
    if (/^(?:Unit\s+deduction\s+)?Rider(?:\(s\))?\**$/i.test(leftJoined)) {
      currentSection = "Rider";
      pendingLeft.length = 0;
      pendingCovTerm = null;
      pendingPayTerm = null;
      continue;
    }

    if (
      /Basic Plan and|Annualised|Monthly|Contribution\^|Extra Loading|\(Years\)|\(RM\)|^Tax$|Covered$/i.test(
        leftJoined,
      ) &&
      rightItems.every((i) => cleanNumber(i.text) === null)
    ) {
      continue;
    }

    const payTermItem = pickNumericItem(rightItems, payTermRange);
    const covTermItem = pickNumericItem(rightItems, covTermRange);
    const sumCov = benefitAmount(rightItems, benefitAmtRange, "benefit amount", issues);
    const ann = benefitAmount(rightItems, annualRange, "annual contribution", issues);
    const mo = benefitAmount(rightItems, monthlyRange, "monthly contribution", issues);
    const payTermNum = payTermItem ? cleanNumber(payTermItem.text) : null;
    const covTermNum = covTermItem ? cleanNumber(covTermItem.text) : null;

    if (currentSection === "Basic Plan") {
      if (covTermNum && !basicSectionCovTerm) basicSectionCovTerm = covTermNum;
      if (payTermNum && !basicSectionPayTerm) basicSectionPayTerm = payTermNum;
    }

    const hasNumericRow = sumCov !== null || ann !== null || mo !== null;
    if (!hasNumericRow) {
      if (covTermNum !== null) pendingCovTerm = covTermNum;
      if (payTermNum !== null) pendingPayTerm = payTermNum;
      if (leftJoined) {
        if (
          riders.length > 0 &&
          (/^(Covered\)|Benefit|\(On Death\))$/i.test(leftJoined) || /^[^()]*\)$/.test(leftJoined))
        ) {
          const last = riders[riders.length - 1];
          if (/Compassionate$/i.test(last.name) && /^Benefit$/i.test(leftJoined)) {
            last.name = "Compassionate Benefit (On Death)";
          } else if (!/^Covered\)$/i.test(leftJoined)) {
            last.name = `${last.name} ${leftJoined}`.replace(/\s+/g, " ").trim();
          }
          if (covTermNum !== null && !last.coverage_term_years) {
            last.coverage_term_years = covTermNum;
          }
        } else if (!/Additional Accidental Death Benefit/i.test(leftJoined)) {
          pendingLeft.push(leftJoined);
        }
      }
      continue;
    }

    const effectiveCovTerm = covTermNum ?? pendingCovTerm;
    const effectivePayTerm = payTermNum ?? pendingPayTerm;
    pendingCovTerm = null;
    pendingPayTerm = null;

    let name = [...pendingLeft, leftJoined].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    pendingLeft.length = 0;
    name = name
      .replace(/\s*\(Basic Sum(?:\s*Covered\)?)?/gi, "")
      .replace(/\s*\(Prevailing Sum(?:\s*Covered\)?)?/gi, "")
      .replace(/^Covered\)\s*/i, "")
      .trim();

    for (const [code, fullDesc] of Object.entries(legendMap)) {
      const normalizedCode = code.replace(/\s+/g, " ");
      if (name.includes(normalizedCode)) {
        name = `${name} - ${fullDesc}`;
        break;
      }
    }

    // The Basic Plan section also contains compassionate and accidental benefits.
    // Never substitute another benefit or a rider's term for the base certificate.
    if (
      currentSection === "Basic Plan" &&
      deathLabelY !== undefined &&
      deathLabelY - row.y <= 24 &&
      (!leftJoined || /^(?:Death\s*\/\s*TPD|\(|Covered\))/i.test(leftJoined))
    ) {
      name = `Basic Plan - ${planName || "Basic"} (${name})`;
      basicSumCovered = sumCov;
      basicAnnual = ann;
      paymentTermYears = effectivePayTerm;
      coverageTermYears = effectiveCovTerm;
    } else if (
      currentSection === "Basic Plan" &&
      basicSumCovered === null &&
      sumCov !== null &&
      sumCov > 0 &&
      !/Compassionate|Accidental/i.test(name)
    ) {
      name = `Basic Plan - ${planName || "Basic"} (${name})`;
      basicSumCovered = sumCov;
      basicAnnual = ann;
      paymentTermYears = effectivePayTerm;
      coverageTermYears = effectiveCovTerm;
    }
    deathLabelY = undefined;

    const isCompassionate = /Compassionate/i.test(name) && ann === null && mo === null;
    const isBasicRow = /^Basic Plan\b/i.test(name);
    const catalogMatch = isBasicRow ? null : matchRiderFromCatalog(name);
    riders.push({
      name: name || "Benefit",
      sum_covered_myr: sumCov !== null ? sumCov : "",
      monthly_myr: isCompassionate ? "Included" : mo !== null ? mo : "",
      annual_myr: isCompassionate ? "Included" : ann !== null ? ann : "",
      ...(effectiveCovTerm !== null ? { coverage_term_years: effectiveCovTerm } : {}),
      ...(catalogMatch?.matched && catalogMatch.entry ? { catalogId: catalogMatch.entry.id } : {}),
      ...(catalogMatch && catalogMatch.matchType === "unmapped" ? { unmapped: true } : {}),
    });
  }

  if (!coverageTermYears && basicSectionCovTerm) {
    coverageTermYears = basicSectionCovTerm;
  }
  if (!paymentTermYears && basicSectionPayTerm) {
    paymentTermYears = basicSectionPayTerm;
  }

  return {
    issues,
    benefitHeaders,
    riders,
    basicSumCovered,
    basicAnnual,
    totalMonthly,
    totalAnnual,
    coverageTermYears,
    paymentTermYears,
  };
}

function detectCashValueLayout(items: PdfTextItem[]): CashValueLayout {
  const fullHeaderText = items
    .slice(0, 120)
    .map((i) => i.text)
    .join(" ");

  if (
    /Table\s*1\s*:.*Mega\s*Plus/i.test(fullHeaderText) ||
    (/Table\s*1\s*:/i.test(fullHeaderText) && /Cash Value/i.test(fullHeaderText))
  ) {
    const cashHdr = items.find((it) => it.x > 400 && /^Cash\s*Value$/i.test(it.text.trim()));
    const deathHdr = items.find(
      (it) => it.x > 500 && /Death Benefits?/i.test(it.text) && (!cashHdr || it.x > cashHdr.x + 20),
    );
    const minX = cashHdr ? cashHdr.x - 35 : 540;
    const maxX = deathHdr ? deathHdr.x - 8 : 665;
    const scens = items
      .filter((it) => it.x >= minX && it.x <= maxX && /^Scenario(?:\s+[XY])?$/i.test(it.text.trim()))
      .sort((a, b) => a.x - b.x);
    let lowX = 584;
    let highX = 633;
    if (scens.length >= 2) {
      lowX = scens[0].x + 16;
      highX = scens[1].x + 16;
    }
    const colA = items.find((it) => /^\(a\)$/i.test(it.text.trim()));
    const annCenter = colA ? colA.x : 72;
    return {
      mode: "megaplus",
      allowPlainYear: true,
      annualPaidRange: [Math.max(45, annCenter - 25), annCenter + 38],
      lowX,
      highX,
      colTol: 26,
    };
  }

  const deathHdr = items.find((it) => /Death\/TPD Benefit|^Guaranteed$/i.test(it.text.trim()) && it.x > 350);
  const deathBoundaryX = deathHdr ? deathHdr.x : 433;
  const piaHdr = items.find((it) => /^PIA$/i.test(it.text.trim()) && it.x < deathBoundaryX);
  const puaHdr = items.find((it) => /^PUA$/i.test(it.text.trim()) && it.x < deathBoundaryX);

  const scenarios = items
    .filter((it) => it.x < deathBoundaryX - 10 && /^Scenario(?:\s+[XY])?$/i.test(it.text.trim()))
    .sort((a, b) => (a.x !== b.x ? a.x - b.x : b.y - a.y));

  const colB = items.find((it) => /^\(B\)$/i.test(it.text.trim()));
  const annualCenter = colB ? colB.x : 85;

  // PDF Oxide can combine the two scenario headings into a single run.
  // Locate the printed totals from the first year row below the group header.
  const total = items.find((t) => /^Total Surrender Value$/i.test(t.text.trim()));
  if (total) {
    const row = groupRowsByY(items, 3.5).find(
      (r) => r.items[0]?.y < total.y && /^\d{1,2}\s*\/\s*\d{1,3}$/.test(r.items[0].text),
    );
    const cells = row?.items.filter((t) => t.x >= total.x - 5 && cleanNumber(t.text) !== null);
    if (cells && cells.length >= 2) {
      const [low, high] = cells;
      return {
        mode: "standard",
        allowPlainYear: false,
        annualPaidRange: [Math.max(48, annualCenter - 25), annualCenter + 35],
        lowX: low.x,
        highX: high.x,
        colTol: (high.x - low.x) * 0.45,
      };
    }
  }

  if (piaHdr && puaHdr && scenarios.length >= 4) {
    const last4 = scenarios.slice(-4);
    return {
      mode: "split_pia_pua",
      allowPlainYear: false,
      annualPaidRange: [Math.max(48, annualCenter - 25), annualCenter + 35],
      piaLowX: last4[0].x + 18,
      piaHighX: last4[1].x + 18,
      puaLowX: last4[2].x + 18,
      puaHighX: last4[3].x + 18,
      colTol: 28,
    };
  }

  let lowX = 365;
  let highX = 405;
  if (scenarios.length >= 2) {
    const sLow = scenarios[scenarios.length - 2];
    const sHigh = scenarios[scenarios.length - 1];
    lowX = sLow.x + 18;
    highX = sHigh.x + 18;
  }

  return {
    mode: "standard",
    allowPlainYear: false,
    annualPaidRange: [Math.max(48, annualCenter - 25), annualCenter + 35],
    lowX,
    highX,
    colTol: 34,
  };
}

function pickClosestNumeric(
  rowItems: PdfTextItem[],
  targetX: number,
  colTol: number,
  minX?: number,
): { x: number; val: number } | null {
  let best: { x: number; val: number } | null = null;
  let bestDist = Infinity;
  for (const it of rowItems) {
    if (minX !== undefined && it.x <= minX) continue;
    const val = cleanNumber(it.text);
    if (val === null) continue;
    const dist = Math.abs(it.x - targetX);
    if (dist <= colTol && dist < bestDist) {
      bestDist = dist;
      best = { x: it.x, val };
    }
  }
  return best;
}

export function extractCashValueRows(
  items: PdfTextItem[],
  layout: CashValueLayout,
  ageNum: number | "",
  paymentTermYears: number | null,
  baseAnnual: number,
  missing: string[],
): CashValueRow[] {
  const rows = groupRowsByY(items, 3.5);
  const dataRows: CashValueRow[] = [];
  for (const row of rows) {
    const first = row.items[0];
    if (!first) continue;
    let year: number | null = null;
    let age = 0;
    const ym = first.text.match(/^(\d{1,2})\s*\/\s*(\d{1,3})$/);
    if (ym) {
      year = Number(ym[1]);
      age = Number(ym[2]);
    } else if (layout.allowPlainYear && first.x < 55 && /^(\d{1,2})$/.test(first.text.trim())) {
      year = Number(first.text.trim());
      age = ageNum ? Number(ageNum) + year : 0;
    } else {
      continue;
    }

    const annualPaidItem = pickNumericItem(row.items, layout.annualPaidRange);
    const annualPaid = annualPaidItem ? cleanNumber(annualPaidItem.text) : null;
    const effectiveAnnual = annualPaid && annualPaid > 0 ? annualPaid : baseAnnual || 0;
    const paidYears = paymentTermYears ? Math.min(year, paymentTermYears) : year;
    const totalPaid =
      annualPaid !== null && annualPaid > 0
        ? multiply(annualPaid, paidYears)
        : effectiveAnnual > 0
          ? multiply(effectiveAnnual, paidYears)
          : 0;

    if (layout.mode === "split_pia_pua") {
      const piaL = pickClosestNumeric(row.items, layout.piaLowX || 0, layout.colTol);
      const piaH = pickClosestNumeric(row.items, layout.piaHighX || 0, layout.colTol, piaL ? piaL.x + 8 : undefined);
      const puaL = pickClosestNumeric(row.items, layout.puaLowX || 0, layout.colTol, piaH ? piaH.x + 8 : undefined);
      const puaH = pickClosestNumeric(row.items, layout.puaHighX || 0, layout.colTol, puaL ? puaL.x + 8 : undefined);
      if (piaL && piaH && puaL && puaH) {
        dataRows.push({
          year,
          age,
          total_paid_myr: totalPaid,
          low_scenario_myr: combined(piaL.val, puaL.val),
          high_scenario_myr: combined(piaH.val, puaH.val),
          pia_high_myr: piaH.val,
          pua_high_myr: puaH.val,
        });
      } else if (piaL || piaH || puaL || puaH) {
        missing.push("Incomplete PIA/PUA cash value at year " + year);
      }
      continue;
    }

    const lowItem = pickClosestNumeric(row.items, layout.lowX || 0, layout.colTol);
    const highItem = pickClosestNumeric(
      row.items,
      layout.highX || 0,
      layout.colTol,
      lowItem ? lowItem.x + 10 : undefined,
    );

    if (lowItem !== null && highItem !== null) {
      dataRows.push({
        year,
        age,
        total_paid_myr: totalPaid,
        low_scenario_myr: lowItem.val,
        high_scenario_myr: highItem.val,
      });
    }
  }
  return dataRows;
}

// The scenario headings sometimes share a PDF text run. The printed column
// letters remain separate, including for the two accounts and their totals.
export function readMajestikIllustration(
  reader: Pick<PdfDocumentReader, "readPageItems" | "pageCount">,
  start: number,
  missing: string[],
) {
  const rows: SurrenderAccounts[] = [];
  const columns = new Map<string, number>();
  let previousYear = 0;
  const maturity: Pick<MajestikMeta, "maturity_booster_myr" | "maturity_total_low_myr" | "maturity_total_high_myr"> = {
    maturity_booster_myr: null,
    maturity_total_low_myr: null,
    maturity_total_high_myr: null,
  };
  function value(row: YRow, x: number) {
    const matches = row.items.filter((t) => Math.abs(t.x - x) < 19 && cleanNumber(t.text) !== null);
    return matches.length === 1 ? cleanNumber(matches[0].text) : null;
  }
  for (let p = start; p < reader.pageCount; p++) {
    const items = reader.readPageItems(p);
    const lines = groupRowsByY(items, 3.5);
    const header = lines.find((r) => r.items.some((t) => t.text === "(K)"));
    if (header) {
      const names = items.map((t) => t.text).join(" ");
      if (
        !/Surrender Value/i.test(names) ||
        !items.some((t) => t.text === "PIA") ||
        !items.some((t) => t.text === "PUA")
      )
        break;
      columns.clear();
      for (const t of header.items) if (/^\([A-N]\)$/.test(t.text)) columns.set(t.text[1], t.x);
    }
    if (!["A", "H", "I", "J", "K"].every((k) => columns.has(k))) break;
    let continued = false;
    for (const [i, row] of lines.entries()) {
      const labels = row.items.map((t) => t.text.replace(/\s/g, ""));
      if (labels.includes("(A+C+E)") && labels.includes("(A+B+D)") && labels.includes("A")) {
        const next = lines[i + 1];
        if (
          next &&
          items.some((t) => /Total Maturity Benefit/i.test(t.text)) &&
          items.some((t) => /Maturity Booster/i.test(t.text))
        ) {
          const at = (key: string) => value(next, row.items[labels.indexOf(key)].x);
          maturity.maturity_booster_myr = at("A");
          maturity.maturity_total_low_myr = at("(A+B+D)");
          maturity.maturity_total_high_myr = at("(A+C+E)");
        }
        return { rows, maturity };
      }
      const first = row.items[0];
      const match = first?.text.match(/^(\d{1,2})\s*\/\s*(\d{1,3})$/);
      if (!match || Math.abs(first.x - columns.get("A")!) > 18) continue;
      continued = true;
      const year = Number(match[1]);
      const [px, py, ux, uy] = ["H", "I", "J", "K"].map((k) => value(row, columns.get(k)!));
      if (year !== previousYear + 1) missing.push("Majestik illustration year sequence");
      previousYear = year;
      if (px === null || py === null || ux === null || uy === null) {
        missing.push("Majestik illustration year " + year);
        continue;
      }
      rows.push({ year, piaX: px, piaY: py, puaX: ux, puaY: uy });
    }
    if (!continued) break;
  }
  return { rows, maturity };
}

// Cross-check a wrapped result against the separate cumulative contribution table.
// Neither the sum nor an unreadable component is calculated here.
function paidToDate(reader: Pick<PdfDocumentReader, "pageCount" | "readPageItems">, years: number) {
  for (let p = 2; p < reader.pageCount; p++) {
    const items = reader.readPageItems(p);
    const header = items.find((t) => /^Paid to Date$/i.test(t.text));
    if (!header || !items.some((t) => /^Contribution$/i.test(t.text) && Math.abs(t.x - header.x) < 4)) continue;
    const year = items.find(
      (t) => t.x < header.x && t.y < header.y && Number(t.text.match(/^(\d+)\s*\/\s*\d+$/)?.[1]) === years,
    );
    if (!year) continue;
    const values = items.filter((t) => Math.abs(t.y - year.y) < 3 && t.x >= header.x - 10 && t.x < header.x + 45);
    if (values.length === 1) return cleanNumber(values[0].text);
  }
}

export function printedBasicTotal(
  reader: Pick<PdfDocumentReader, "pageCount" | "readPageItems">,
  basic: number | null,
  years: number | null,
) {
  if (!basic || !years) return;
  for (let p = 2; p < reader.pageCount; p++) {
    const items = reader.readPageItems(p);
    for (const t of items) {
      const eq = t.text.match(/^RM\s*([\d,.]+)\s*[x×]\s*(\d+)\s*years?\s*=\s*RM\s*([\d,.]*)$/i);
      if (!eq || cleanNumber(eq[1]) !== basic || Number(eq[2]) !== years) continue;
      let printed = eq[3];
      if (!printed) {
        // The result wraps below the equation, with two other columns interleaved in reading order.
        const below = items.filter((i) => Math.abs(i.x - t.x) < 3 && t.y - i.y > 3 && t.y - i.y <= 18);
        if (below.length !== 1) return;
        printed = below[0].text;
        if (cleanNumber(printed) !== paidToDate(reader, years)) return;
        if (
          items.some((i) => i !== below[0] && Math.abs(i.y - below[0].y) < 3 && i.x > t.x && i.x < t.x + (t.width ?? 0))
        )
          return;
      }
      if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{2})?$/.test(printed)) return;
      return cleanNumber(printed) ?? undefined;
    }
  }
}

function pickCashValueMilestones(dataRows: CashValueRow[]): CashValueMilestone[] {
  if (!Array.isArray(dataRows) || dataRows.length === 0) return [];
  const wantedYears = new Set([5, 10, 20, 30]);
  const finalRow = dataRows[dataRows.length - 1];
  const picked: CashValueMilestone[] = [];
  for (const r of dataRows) {
    if (wantedYears.has(r.year) || r === finalRow) {
      const isFinal = r === finalRow;
      picked.push({
        milestone: isFinal ? `Year ${r.year} (Age ${r.age} Maturity)` : `Year ${r.year} (Age ${r.age})`,
        total_paid_myr: r.total_paid_myr,
        low_scenario_myr: r.low_scenario_myr,
        high_scenario_myr: r.high_scenario_myr,
      });
    }
  }
  return picked.slice(0, 6);
}

function extractMajestikBoosters(reader: { pageCount: number; readPageItems(p: number): PdfTextItem[] }) {
  const ibBands: Array<{ start: number; end: number; amount: number }> = [];
  const eebBands: Array<{ year: number; amount: number }> = [];
  const maxP = Math.min(reader.pageCount, 8);
  for (let p = 3; p < maxP; p++) {
    const items = reader.readPageItems(p);
    const full = items.map((i) => i.text).join(" ");
    if (!/Investment\s+Booster\s+every\s+year|Early\s+Enhancer\s+Bonus/i.test(full)) continue;
    const ibHdr = items.find((i) => /Investment\s+Booster\s+every\s+year/i.test(i.text));
    const eebHdr = items.find((i) => /Early\s+Enhancer\s+Bonus/i.test(i.text));
    if (ibHdr) {
      const bandItems = items.filter((i) => i.x < 180 && i.y <= ibHdr.y + 12 && i.y >= ibHdr.y - 60);
      for (const bi of bandItems) {
        const m = bi.text.match(/Year\s+(\d+)\s+to\s+(\d+)\s*:\s*RM\s*([\d,]+(?:\.\d+)?)/i);
        if (m) {
          const amt = cleanNumber(m[3]);
          if (amt !== null) ibBands.push({ start: Number(m[1]), end: Number(m[2]), amount: amt });
        }
      }
    }
    if (eebHdr) {
      const eebItems = items.filter((i) => i.x < 180 && i.y <= eebHdr.y + 15 && i.y >= eebHdr.y - 40);
      for (const ei of eebItems) {
        const m = ei.text.match(/Year\s+(\d+)\s*:\s*RM\s*([\d,]+(?:\.\d+)?)/i);
        if (m) {
          const amt = cleanNumber(m[2]);
          if (amt !== null) eebBands.push({ year: Number(m[1]), amount: amt });
        }
      }
    }
    if (ibBands.length > 0 || eebBands.length > 0) break;
  }
  return { ibBands, eebBands };
}

export function detectPlanTheme(planName?: string, riders?: RiderItem[], extraText?: string): SinglePlanTheme {
  const p = String(planName || "").toLowerCase();
  const riderStr = (Array.isArray(riders) ? riders : [])
    .map((r) => String(r && r.name ? r.name : ""))
    .join(" ")
    .toLowerCase();
  const combined = `${p} ${riderStr} ${String(extraText || "").toLowerCase()}`;
  if (/chinta/i.test(p)) return "chinta";
  if (/mega\s*plus/i.test(p)) return "megaplus";
  if (/nova/i.test(p)) return "nova";
  if (/majestik/i.test(p)) return "majestik";
  if (/i-?medi\s*signature|\bsignature\b|\bmesi\d*\b/i.test(combined)) return "signature";
  if (/i-?medi\s*evolusi|\bevolusi\b|\bmevo\d*\b|\bmeev\d*\b|\bmev\d*\b/i.test(combined)) return "evolusi";
  return "shield";
}

// Some layouts omit a payment-term column. Require an explicit illustration
// calculation or a contribution-duration statement for the base certificate.
function paymentYears(reader: PdfDocumentReader, plan: string, age: number | "", basic: number | null, charge: number) {
  for (let page = 2; page < reader.pageCount; page++) {
    const items = reader.readPageItems(page);
    for (const item of items) {
      const equation = item.text.match(/^RM\s*([\d,.]+)\s*x\s*(\d+)\s*years?\s*=\s*RM\s*([\d,.]+)/i);
      if (
        equation &&
        basic &&
        cleanNumber(equation[1]) === basic &&
        (/majestik/i.test(plan) || multiply(basic, Number(equation[2])) === cleanNumber(equation[3]))
      )
        return Number(equation[2]);
      if (!age || !/mega\s*plus/i.test(plan) || !/^Duration:\s*Until the age of/i.test(item.text)) continue;
      const above = items.filter((t) => t.y > item.y && t.y <= item.y + 30 && t.x >= item.x - 2);
      if (
        !above.some((t) => /^Contribution$/i.test(t.text)) ||
        !above.some((t) => cleanNumber(t.text.match(/RM\s*([\d,.]+)/i)?.[1]) === charge)
      )
        continue;
      const line = items
        .filter((t) => Math.abs(t.y - item.y) < 3)
        .map((t) => t.text)
        .join(" ");
      const end = line.match(/Until the age of\s*(\d+)\s*years/i);
      if (end && Number(end[1]) > age) return Number(end[1]) - age;
    }
  }
  return null;
}

export function formatDeductibleClean(rawText: string): string {
  const txt = String(rawText || "");
  if (/\b(?:zero|no)\s+deductible\b/i.test(txt)) return "Zero Deductible";

  // Check for TGJ vs Non-TGJ dual deductible (common on i-Medi Signature)
  const tgjMatch =
    txt.match(/RM\s*([\d,]+)(?:(?!Non[-\s]?TGJ|RM\s*\d)[^.\n]){0,90}?(?:TGJ|The\s+Great\s+Journey)/i) ||
    txt.match(/(?:^|[^\w-])(?:TGJ|The\s+Great\s+Journey)(?:(?!Non[-\s]?TGJ|RM\s*\d)[^.\n]){0,90}?RM\s*([\d,]+)/i);
  const nonTgjMatch =
    txt.match(/RM\s*([\d,]+)(?:(?!RM\s*\d)[^.\n]){0,90}?Non[-\s]?TGJ/i) ||
    txt.match(/Non[-\s]?TGJ(?:(?!RM\s*\d)[^.\n]){0,90}?RM\s*([\d,]+)/i);
  if (tgjMatch && nonTgjMatch) {
    return `RM${tgjMatch[1]} @ TGJ Hospital\nRM${nonTgjMatch[1]} @ Non-TGJ Hospital`;
  }

  // Amount first, with optional qualifier words, e.g. "RM20,000 with retirement option deductible per certificate year"
  const dedMatch = txt.match(
    /RM\s*([\d,]+)((?:(?!RM\s*\d|co-?takaful)[^.\n]){0,40}?)\s*deductible(?:\s+per\s+(certificate\s+year|policy\s+year|disability|annum))?/i,
  );
  if (dedMatch) {
    const isRetirement = /retirement/i.test(dedMatch[2] || "");
    const perRaw = dedMatch[3] || (isRetirement ? "certificate year" : "");
    const per = perRaw ? ` / ${titleCasePhrase(perRaw)}` : "";
    return `RM${dedMatch[1]}${per}${isRetirement ? " (Retirement Option)" : ""}`;
  }
  // Label first, e.g. "Deductible RM500 per certificate year" or "Deductible of RM1,000"
  const dedLabelFirst = txt.match(
    /deductible\s*(?:of|:|-)?\s*RM\s*([\d,]+)(?:\s+per\s+(certificate\s+year|policy\s+year|disability|annum))?/i,
  );
  if (dedLabelFirst) {
    const per = dedLabelFirst[2] ? ` / ${titleCasePhrase(dedLabelFirst[2])}` : "";
    return `RM${dedLabelFirst[1]}${per}`;
  }
  // Co-takaful only plans with no fixed RM deductible
  const coTak = txt.match(/(\d{1,2})%\s*co-?takaful(?:\s+up\s+to\s+RM\s*([\d,]+))?/i);
  if (coTak) {
    return `${coTak[1]}% Co-Takaful${coTak[2] ? ` (up to RM${coTak[2]})` : ""}`;
  }
  return "";
}

export function normalizeSignatureDeductible(deductible: string, planTheme: SinglePlanTheme): string {
  const cleaned = String(deductible || "").trim();
  if (!cleaned || planTheme !== "signature") return cleaned;
  if (/\b(?:zero|no)\s+deductible\b/i.test(cleaned)) return "Zero Deductible";
  if (/TGJ/i.test(cleaned)) return cleaned;
  if (/^RM\s*500(?:\b|[^\d,])/i.test(cleaned)) {
    return "RM500 @ TGJ Hospital\nRM1,000 @ Non-TGJ Hospital";
  }
  return cleaned;
}

export async function parsePdfArrayBuffer(
  arrayBuffer: ArrayBuffer,
  filename?: string,
  password: string | null = null,
): Promise<ParsedQuotation> {
  let reader: PdfDocumentReader;
  try {
    reader = await openPdfWithOxide(arrayBuffer, password);
  } catch (err) {
    if (err instanceof PdfPasswordError) throw err;
    throw new Error(formatCatalogError("JPOS-PDF-003", filename || "file"));
  }
  try {
    if (reader.pageCount === 0) {
      throw new Error(formatCatalogError("JPOS-PDF-003", filename || "file"));
    }

    const page1Items = reader.readPageItems(0);
    const page2Items = reader.readPageItems(1);
    if (page1Items.length + page2Items.length === 0) {
      throw new Error(formatCatalogError("JPOS-PDF-002", filename || "file"));
    }
    const page3Items = reader.readPageItems(2);
    const p1Text = page1Items.map((i) => i.text).join("\n");
    const p2Text = page2Items.map((i) => i.text).join("\n");
    const combinedIntro = `${p1Text}\n${p2Text}`;

    const isConventional = /Great Eastern Life/i.test(combinedIntro) && !/Great Eastern Takaful/i.test(combinedIntro);
    const productLine: ProductLine = isConventional ? "conventional" : "takaful";

    const p2Rows = groupRowsByY(page2Items, 4.5);
    const rawPlan = getFieldAfterLabel(p2Rows, /^Product Name/i);
    const extractedPlan =
      rawPlan.replace(/^\d{4}\s+/, "").trim() || (p1Text.match(/Plan Name\s*:?\s*(.+)/i)?.[1] || "").trim();
    const catalogPlan = !isConventional ? matchPlanFromCatalog(rawPlan || extractedPlan) : null;
    const planName =
      catalogPlan?.matched && catalogPlan.entry ? catalogPlan.entry.name : extractedPlan;
    const typeOfPlan = getFieldAfterLabel(p2Rows, /^Type Of Plan/i);
    const paymentMode = getRightColumnField(p2Rows, /^(Contribution|Premium) Mode/i);
    const { clientName, gender, ageNum, smoker, occClass } = extractClientProfile(page2Items);

    let dateRaw = "";
    const dateItem =
      page2Items.find((i) => /:\s*\d{1,2}\/\d{1,2}\/\d{4}/.test(i.text)) ||
      page1Items.find((i) => /DATE PREPARED:\s*\d{1,2}\/\d{1,2}\/\d{4}/i.test(i.text));
    if (dateItem) dateRaw = dateItem.text;
    const illustrationDate = formatIsoDate(dateRaw);

    const missingFields: string[] = [];
    if (!isConventional && !/Great Eastern Takaful/i.test(combinedIntro)) missingFields.push("Product line");
    if (!planName) missingFields.push("Plan Name");
    if (!clientName) missingFields.push("Client Name");
    if (!ageNum) missingFields.push("Age (ANB)");
    if (!gender) missingFields.push("Gender");
    if (!smoker) missingFields.push("Smoker Status");
    if (!occClass) missingFields.push("Occupation Class");
    if (!paymentMode) missingFields.push("Payment Mode");

    let planTypeLabel = "ILTP";
    if (/Term Takaful/i.test(typeOfPlan)) planTypeLabel = "Term Takaful PIA";
    else if (productLine === "conventional" && /Investment/i.test(typeOfPlan)) planTypeLabel = "ILP";
    else if (typeOfPlan) planTypeLabel = typeOfPlan;

    const isMajestik = /majestik/i.test(planName);
    const legendMap = parseNotesLegend(page2Items, page3Items);
    const benefitParsed = parseBenefitTable(page2Items, legendMap, planName);
    missingFields.push(...benefitParsed.issues);

    const certTermRaw = getRightColumnField(p2Rows, /^Term\s+of\s+Certificate/i);
    const certTermNum = cleanNumber(certTermRaw);
    const coverageTermYears = benefitParsed.coverageTermYears || certTermNum || null;
    const paymentTermYears =
      benefitParsed.paymentTermYears ??
      paymentYears(reader, planName, ageNum, benefitParsed.basicAnnual, benefitParsed.totalMonthly ?? 0);
    if (paymentTermYears && coverageTermYears && paymentTermYears > coverageTermYears)
      missingFields.push("Payment term");

    const monthlyResolved = benefitParsed.totalMonthly ?? 0;
    const annualResolved = benefitParsed.totalAnnual ?? 0;
    let coverageTerm = "";
    if (coverageTermYears) {
      if (ageNum) {
        const endAge = Number(ageNum) + coverageTermYears;
        coverageTerm = `${coverageTermYears} Years (Up to Age ${endAge})`;
      } else {
        coverageTerm = `${coverageTermYears} Years`;
      }
    }

    const modeLabel = paymentMode ? titleCasePhrase(paymentMode) : "";
    const paymentTermText =
      paymentTermYears && coverageTermYears && paymentTermYears !== coverageTermYears
        ? modeLabel
          ? `${paymentTermYears}-Year Pay (${modeLabel})`
          : `${paymentTermYears}-Year Pay`
        : modeLabel
          ? `Regular ${modeLabel}`
          : "";

    // Scan pages 3..22 for Summary Marketing Illustration Table (Basic + Riders) first, then Mega Plus Table 1
    let cashProjection: CashValueMilestone[] = [];
    let allCashValues: CashValueRow[] = [];
    let majestikMeta: MajestikMeta | null = null;
    const maxScan = isMajestik ? reader.pageCount : Math.min(reader.pageCount, 22);
    const candidatePages: Array<{ p: number; items: PdfTextItem[]; priority: number }> = [];
    for (let p = 2; p < maxScan; p++) {
      const items = reader.readPageItems(p);
      const head = items
        .slice(0, 35)
        .map((i) => i.text)
        .join(" ");
      if (/SUMMARY MARKETING ILLUSTRATION TABLE OF BASIC PLAN AND RIDERS/i.test(head)) {
        candidatePages.unshift({ p, items, priority: 1 });
        break;
      }
      if (isMajestik) continue;
      if (/Table\s*1\s*:/i.test(head) && /Certificate/i.test(head)) {
        candidatePages.push({ p, items, priority: 2 });
      } else if (/Surrender Value/i.test(head) && /Scenario X/i.test(head)) {
        candidatePages.push({ p, items, priority: 3 });
      }
    }
    candidatePages.sort((a, b) => a.priority - b.priority);

    for (const cand of candidatePages) {
      const { p, items } = cand;
      if (isMajestik) {
        const { rows, maturity } = readMajestikIllustration(reader, p, missingFields);
        majestikMeta = {
          surrender: rows,
          ...maturity,
          basic_annual_myr: benefitParsed.basicAnnual ?? 0,
          basic_total_myr: printedBasicTotal(reader, benefitParsed.basicAnnual, paymentTermYears),
        };
        break;
      }
      const layout = detectCashValueLayout(items);
      const collected = extractCashValueRows(items, layout, ageNum, paymentTermYears, annualResolved, missingFields);
      if (collected.length > 0) {
        const seenYears = new Set(collected.map((r) => r.year));
        const maxCont = Math.min(reader.pageCount, p + 4);
        for (let cp = p + 1; cp < maxCont; cp++) {
          const cpItems = reader.readPageItems(cp);
          const cpHead = cpItems
            .slice(0, 15)
            .map((i) => i.text)
            .join(" ");
          if (/PRODUCT DISCLOSURE SHEET|BENEFIT TABLE/i.test(cpHead)) break;
          const moreRows = extractCashValueRows(
            cpItems,
            layout,
            ageNum,
            paymentTermYears,
            annualResolved,
            missingFields,
          );
          if (moreRows.length === 0) break;
          for (const mr of moreRows) {
            if (!seenYears.has(mr.year)) {
              seenYears.add(mr.year);
              collected.push(mr);
            }
          }
        }
        allCashValues = collected;
        cashProjection = pickCashValueMilestones(collected);
        break;
      }
    }

    if (isMajestik) {
      if (!majestikMeta?.surrender?.length || majestikMeta.surrender.at(-1)?.year !== coverageTermYears)
        missingFields.push("Basic Plan and Riders illustration");
      if (!majestikMeta?.basic_total_myr) missingFields.push("Total basic contribution");
      if (
        majestikMeta?.maturity_total_high_myr == null ||
        majestikMeta.maturity_total_low_myr == null ||
        majestikMeta.maturity_booster_myr == null
      )
        missingFields.push("Maturity benefit");
      if (majestikMeta) {
        const { ibBands, eebBands } = extractMajestikBoosters(reader);
        majestikMeta.ib_bands = ibBands;
        majestikMeta.eeb_bands = eebBands;
        if (!ibBands.length) missingFields.push("Investment Booster");
        if (!eebBands.length) missingFields.push("Early Enhancer Bonus");
      }
    }

    // Scan Medical Card PDS pages (pages 4..end) for Annual Limit, Deductible, and exact Medical Rider variant name
    let medicalAnnualLimit = "";
    let medicalDeductible = "";
    let detectedMedVariant = "";
    let signatureDualFound = false;
    const hasMedicalRider = benefitParsed.riders.some((r) =>
      /i-?medi|medishield|mevo|meev|mev|mesi|evolusi|signature|medical card/i.test(r.name),
    );
    if (hasMedicalRider) {
      for (let p = 3; p < reader.pageCount; p++) {
        const pItems = reader.readPageItems(p);
        const fullTxt = pItems.map((i) => i.text).join("\n");
        if (!detectedMedVariant) {
          if (/i-?Medi\s+Signature/i.test(fullTxt)) detectedMedVariant = "i-Medi Signature";
          else if (/i-?Medi\s+Evolusi/i.test(fullTxt)) detectedMedVariant = "i-Medi Evolusi";
          else if (/i-?Medi\s+Shield/i.test(fullTxt)) detectedMedVariant = "i-Medi Shield";
        }
        if (!medicalAnnualLimit) {
          const alMatch = fullTxt.match(/Overall\s+Annual\s+Limit\s*:\s*RM\s*([\d,]+)/i);
          if (alMatch) medicalAnnualLimit = `RM${alMatch[1]}`;
        }
        if (!signatureDualFound) {
          const fullPageDed = formatDeductibleClean(fullTxt);
          if (/TGJ\s+Hospital/i.test(fullPageDed) && /Non-TGJ\s+Hospital/i.test(fullPageDed)) {
            medicalDeductible = fullPageDed;
            signatureDualFound = true;
          }
        }
        if (!signatureDualFound && /Recommended Product/i.test(fullTxt)) {
          const recHdr = pItems.find((i) => /^Recommended\s+Product$/i.test(i.text.trim()));
          if (recHdr) {
            const colItems = pItems.filter((i) => i.x >= Math.max(95, recHdr.x - 30) && i.x < recHdr.x + 115);
            const colTxt = colItems.map((i) => i.text).join(" ");
            const colDed = formatDeductibleClean(colTxt);
            if (colDed) {
              medicalDeductible = colDed;
              if (/TGJ\s+Hospital/i.test(colDed) && /Non-TGJ\s+Hospital/i.test(colDed)) {
                signatureDualFound = true;
              }
            }
          }
        }
        const isSigCandidate =
          /signature/i.test(detectedMedVariant) ||
          benefitParsed.riders.some((r) => /signature|mesi|j200|j201/i.test(r.name));
        if (
          medicalAnnualLimit &&
          medicalDeductible &&
          detectedMedVariant &&
          (!isSigCandidate || signatureDualFound || /Zero\s+Deductible/i.test(medicalDeductible))
        ) {
          break;
        }
      }
      if (!medicalAnnualLimit) missingFields.push("Medical annual limit");
      if (!medicalDeductible) missingFields.push("Medical Deductible");
    }

    const planTheme = detectPlanTheme(planName, benefitParsed.riders, detectedMedVariant);
    medicalDeductible = normalizeSignatureDeductible(medicalDeductible, planTheme);
    let resolvedPlanName = planName;
    if (/^i-?Great\s+Evo$/i.test(resolvedPlanName)) {
      if (planTheme === "signature") resolvedPlanName = "i-Great Evo (i-Medi Signature)";
      else if (planTheme === "evolusi") resolvedPlanName = "i-Great Evo (i-Medi Evolusi)";
      else if (detectedMedVariant) resolvedPlanName = `i-Great Evo (${detectedMedVariant})`;
    }

    const ridersWithTotal: RiderItem[] = [...benefitParsed.riders];
    if (monthlyResolved > 0 || annualResolved > 0) {
      ridersWithTotal.push({
        name: `Total (${resolvedPlanName || "Plan"})`,
        sum_covered_myr: benefitParsed.basicSumCovered || "",
        monthly_myr: monthlyResolved || "",
        annual_myr: annualResolved || "",
      });
    }

    const highlights: string[] = [];
    if (benefitParsed.basicSumCovered) {
      highlights.push(`RM${Number(benefitParsed.basicSumCovered).toLocaleString("en-MY")} Basic Protection`);
    } else if (/majestik/i.test(planName)) {
      highlights.push("Prevailing Sum Covered (105% Paid less IB)");
    }
    for (const r of benefitParsed.riders) {
      if (!r.sum_covered_myr && /Compassionate|T ALCI|T LCI|Lifetime Critical|T ELCI|Early Lifetime/i.test(r.name))
        missingFields.push(r.name + " amount");
      if (/Compassionate/i.test(r.name)) {
        highlights.push(`RM${Number(r.sum_covered_myr).toLocaleString("en-MY")} Compassionate Benefit`);
      } else if (/T ALCI|T LCI|Lifetime Critical/i.test(r.name) && !/Early/i.test(r.name)) {
        highlights.push(`RM${Number(r.sum_covered_myr).toLocaleString("en-MY")} Lifetime Critical Illness`);
      } else if (/T ELCI|Early Lifetime/i.test(r.name)) {
        highlights.push(`RM${Number(r.sum_covered_myr).toLocaleString("en-MY")} Early-Stage CI (Multi-Claim)`);
      } else if (/\bT\s*P(?:CI|P)\b|\bIL\s*PDD\b|Provider|Waiver|Payor/i.test(r.name)) {
        highlights.push("Waiver of Contribution Included");
      } else if (/i-?medi|medishield|mevo|mesi|evolusi|signature|medical card/i.test(r.name)) {
        const rb = Number(r.sum_covered_myr)
          ? `RM${Number(r.sum_covered_myr).toLocaleString("en-MY")}/day R&B`
          : "Medical Card";
        highlights.push(medicalAnnualLimit ? `${rb} (${medicalAnnualLimit}/yr)` : rb);
      }
    }
    if (coverageTerm) highlights.push(`Coverage: ${coverageTerm}`);

    // Layer 3: Single-pass Aho-Corasick keyword & trap scanner across all PDF pages
    const allPageTexts: string[] = [];
    const cashValueHeaders: DebugLayoutHeaderMeta[] = [];
    for (let p = 0; p < reader.pageCount; p++) {
      const pItems = reader.readPageItems(p);
      allPageTexts.push(pItems.map((i) => i.text).join(" "));
      if (cashValueHeaders.length === 0) {
        const cvHdrs = pItems
          .filter((i) => /Scenario\s*[XY]|Surrender\s*Value|End\s*of\s*Cert|Account\s*Value/i.test(i.text))
          .slice(0, 8)
          .map((i) => ({ label: i.text.trim(), x: i.x, y: i.y }));
        if (cvHdrs.length > 0) cashValueHeaders.push(...cvHdrs);
      }
    }
    const detectedRules: DetectedRuleSummary[] = defaultKeywordScanner.scanPages(allPageTexts);

    return {
      filename: filename || "mpos.pdf",
      client_name: clientName,
      age: ageNum,
      gender,
      smoker,
      occupation_class: occClass,
      product_line: productLine,
      plan_name: resolvedPlanName,
      plan_theme: planTheme,
      plan_type_label: planTypeLabel,
      payment_term: paymentTermText,
      payment_term_years: paymentTermYears,
      coverage_term: coverageTerm,
      coverage_term_years: coverageTermYears,
      illustration_date: illustrationDate,
      sum_covered_myr: benefitParsed.basicSumCovered || 0,
      monthly_myr: monthlyResolved,
      annual_myr: annualResolved,
      medical_annual_limit: medicalAnnualLimit,
      medical_deductible: medicalDeductible,
      majestik_meta: majestikMeta,
      highlights: highlights.slice(0, 4),
      riders: ridersWithTotal,
      cash_value_projection: cashProjection,
      all_cash_values: allCashValues,
      missing_fields: missingFields,
      raw_preview: `--- PAGE 1 ---\n${p1Text}\n\n--- PAGE 2 ---\n${p2Text}`,
      detected_rules: detectedRules,
      debug_meta: {
        pageCount: reader.pageCount,
        benefitHeaders: benefitParsed.benefitHeaders || [],
        cashValueHeaders,
      },
    };
  } finally {
    reader.close();
  }
}

function simplifyRiderDisplayName(rawName: string): string {
  let s = String(rawName || "Benefit").trim();
  const dashParts = s.split(/\s+-\s+/);
  if (dashParts.length >= 2 && /^(?:J\d+\s+)?T\s+[A-Z0-9]+$/i.test(dashParts[0].trim())) {
    s = dashParts.slice(1).join(" - ").trim();
  }
  s = s
    .replace(/^J\d+\s+/i, "")
    .replace(/^T\s+[A-Z0-9]+\s*-\s*/i, "")
    .replace(/\bBenefit\s+Term\s+Rider\b/gi, "")
    .replace(/\bTerm\s+Rider\b/gi, "")
    .replace(/\bRider\b/gi, "")
    .replace(/^i-(?!Medi|Great)/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return s || "Benefit";
}

function classifyRiderBucket(
  name: string,
  isConv: boolean,
): { key: string; label: string; catalogId?: string; unmapped?: boolean } | null {
  const n = String(name || "").toLowerCase();
  if (/^total\b|^basic plan\b|\bbalancer\b/i.test(n)) return null;
  if (/early\s+lifetime|\bt\s*elci\b|early\s+critical/i.test(n)) {
    return { key: "early_ci", label: "Early Critical Illness (Multi-Claim)", catalogId: "early_lci" };
  }
  if (
    /\bt\s*p(?:ci|p)\b|\bil\s*pdd\b|provider\s*(?:plus|critical|on\s*dd)|i-?provider|waiver|contributor|payor/i.test(n)
  ) {
    return {
      key: "waiver",
      label: isConv ? "Waiver of Premium (CI / TPD)" : "Waiver of Contribution (CI / TPD)",
      catalogId: "waiver_ci_tpd",
    };
  }
  if (/additional\s+lifetime|\bt\s*alci\b|lifetime\s+critical|\bt\s*lci\b|critical\s+illness/i.test(n)) {
    const isNonAccel = /additional\s+lifetime|\bt\s*alci\b/i.test(n);
    return {
      key: isNonAccel ? "additional_ci" : "ci_50",
      label: isNonAccel
        ? "Critical Illness (50 Illnesses, Non-Accelerating)"
        : "Critical Illness Coverage (50 Illnesses)",
      catalogId: isNonAccel ? "ci_non_accelerating" : "ci_accelerating",
    };
  }
  if (
    /i-?medi|medishield|\bt\s*mevo|\bmevo\d*|\bt\s*meev|\bmeev\d*|\bt\s*mev|\bmev\d*|\bt\s*mesi|\bmesi\d*|evolusi|signature|medical card/i.test(
      n,
    )
  ) {
    return { key: "medical_card", label: "Room & Board", catalogId: "medical_evolusi" };
  }
  if (/\bt\s*hb\b|hospitali[sz]ation\s+benefit|hospital\s+cash/i.test(n)) {
    return { key: "hospital_cash", label: "Hospital Cash Allowance", catalogId: "hospital_cash" };
  }
  if (/\bt\s*cabx?\b|comprehensive\s+accident|accident\s+benefit/i.test(n)) {
    return { key: "accident", label: "Accident Protection (PA)", catalogId: "accident_pa" };
  }
  if (/nova\s*saver|i-?saver|\bt\s*saver\b/i.test(n)) {
    return {
      key: "saver",
      label: /nova\s*saver/i.test(n) ? "Nova Saver (Investment Rider)" : "Saver Rider",
      catalogId: "saver_investment",
    };
  }
  if (/compassionate|khairat/i.test(n)) {
    return {
      key: "khairat",
      label: isConv ? "Compassionate Death Benefit" : "Khairat Kematian / Compassionate",
      catalogId: "khairat_compassionate",
    };
  }

  // Layer 2: Fuzzy catalog lookup for new/variant codes before falling back to zero-drop unmapped pass-through
  const catMatch = matchRiderFromCatalog(name);
  if (catMatch.matched && catMatch.entry) {
    return {
      key: `catalog:${catMatch.entry.id}`,
      label: catMatch.entry.label_en,
      catalogId: catMatch.entry.id,
    };
  }

  const clean = simplifyRiderDisplayName(name);
  return { key: `extra:${clean.toLowerCase()}`, label: clean, unmapped: true };
}

export function parseYearList(str: string): number[] {
  const seen = new Set<number>();
  for (const token of String(str || "").split(/[\s,/]+/)) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    if (!/^\d+$/.test(trimmed)) continue;
    const n = Number(trimmed);
    if (Number.isInteger(n) && n >= 1 && n <= 100) {
      seen.add(n);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function getAvailableCashValueYears(options: OptionItem[]): number[] {
  const years = new Set<number>();
  for (const opt of Array.isArray(options) ? options.slice(0, 5) : []) {
    opt.majestik_meta?.surrender?.forEach((r) => {
      if (Number.isInteger(r.year) && r.year >= 1) years.add(r.year);
    });
    (opt.all_cash_values || []).forEach((r) => {
      const y = Number(r?.year);
      if (Number.isInteger(y) && y >= 1) years.add(y);
    });
    (opt.cash_value_projection || []).forEach((cv) => {
      const ym = String(cv.milestone || "").match(/Year\s+(\d+)/i);
      if (ym) {
        const y = Number(ym[1]);
        if (Number.isInteger(y) && y >= 1) years.add(y);
      }
    });
  }
  return Array.from(years).sort((a, b) => a - b);
}

export function validateCashValueYearsInput(
  rawInput: string,
  options: OptionItem[],
  lang: "en" | "bm" = "en",
): { validYears: number[]; invalidTokens: string[]; missingYears: number[]; availableYears: number[]; message: string; isError: boolean } {
  const isBm = lang === "bm";
  const tokens = String(rawInput || "")
    .split(/[\s,/]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const validSet = new Set<number>();
  const invalidTokens: string[] = [];

  for (const t of tokens) {
    if (!/^\d+$/.test(t)) {
      invalidTokens.push(t);
      continue;
    }
    const n = Number(t);
    if (!Number.isInteger(n) || n < 1 || n > 100) {
      invalidTokens.push(t);
      continue;
    }
    validSet.add(n);
  }

  const validYears = Array.from(validSet).sort((a, b) => a - b);
  const availableYears = getAvailableCashValueYears(options);
  const availSet = new Set(availableYears);
  const missingYears = validYears.filter((y) => !availSet.has(y));

  const formatRange = (yrs: number[]) => {
    if (yrs.length === 0) return "";
    if (yrs.length <= 8) return yrs.join(", ");
    return `${yrs[0]}-${yrs[yrs.length - 1]} (${yrs.length} ${isBm ? "tahun" : "years"})`;
  };

  if (validYears.length === 0) {
    const message = isBm
      ? "Sila masukkan nombor tahun yang sah antara 1 hingga 100 (cth. 5, 10, 20)."
      : "Enter valid integer years between 1 and 100 (e.g. 5, 10, 20).";
    return { validYears, invalidTokens, missingYears, availableYears, message, isError: true };
  }

  const parts: string[] = [];
  if (invalidTokens.length > 0) {
    parts.push(
      isBm
        ? `Input tidak sah diabaikan: ${invalidTokens.join(", ")} (guna tahun 1-100).`
        : `Ignored invalid input: ${invalidTokens.join(", ")} (use years 1-100).`,
    );
  }
  if (missingYears.length > 0) {
    if (availableYears.length === 0) {
      parts.push(
        isBm
          ? `Tiada data nilai tunai diekstrak daripada PDF. Tahun ${missingYears.join(", ")} ditunjukkan sebagai "-".`
          : `No cash value data found in loaded PDF(s). Year(s) ${missingYears.join(", ")} shown as "-".`,
      );
    } else {
      parts.push(
        isBm
          ? `Tahun ${missingYears.join(", ")} tiada dalam PDF (ditunjukkan sebagai "-"). Tahun tersedia: ${formatRange(availableYears)}.`
          : `Year(s) ${missingYears.join(", ")} not found in loaded PDF(s) (shown as "-"). Available years: ${formatRange(availableYears)}.`,
      );
    }
  }

  return {
    validYears,
    invalidTokens,
    missingYears,
    availableYears,
    message: parts.join(" "),
    isError: false,
  };
}

export function isCashValueMatrixRow(row: { section?: string; label?: string }): boolean {
  const sec = String(row.section || "");
  const lbl = String(row.label || "");
  return (
    /cash\s*value|nilai\s*tunai|surrender\s*value|nilai\s*serahan|maturity\s*benefit|manfaat\s*matang/i.test(sec) ||
    /^(?:Year|Tahun)\s+\d+\s+(?:Cash\s+Value|Surrender\s+Value|Nilai\s+Tunai|Nilai\s+Serahan)/i.test(lbl) ||
    /^Total\s+Maturity\s+Benefit|^Jumlah\s+Manfaat\s+Matang/i.test(lbl)
  );
}

function cashValueRowKey(label: string): string {
  const s = String(label || "").trim().toLowerCase();
  const cvM = s.match(/^(?:year|tahun)\s+(\d+)\s+(?:cash\s+value|nilai\s+tunai)/i);
  if (cvM) return `cv:${cvM[1]}`;
  const survM = s.match(/^(?:year|tahun)\s+(\d+)\s+(?:surrender\s+value|nilai\s+serahan)\s*\(([^)]+)\)/i);
  if (survM) return `surv:${survM[1]}:${survM[2].trim().toLowerCase()}`;
  if (/^(?:total\s+maturity\s+benefit|jumlah\s+manfaat\s+matang)/i.test(s)) return "maturity";
  return s;
}

export function applyCashValueYearsToMatrix(
  existingRows: MatrixRow[],
  options: OptionItem[],
  years: number[],
): MatrixRow[] {
  const existingCvValues = new Map<string, string[]>();
  const nonCvRows = (existingRows || []).filter((r) => {
    if (isCashValueMatrixRow(r)) {
      existingCvValues.set(cashValueRowKey(r.label), [...(r.values || [])]);
      return false;
    }
    return true;
  });

  let newCvRows = buildCashValueRowsForYears(options, years);
  if (newCvRows.length === 0) {
    const n = (options || []).length;
    newCvRows = years.map((yr) => ({
      section: "Projected Cash Value (Scenario Y) (Non-Guaranteed)",
      label: `Year ${yr} Cash Value`,
      values: Array(n).fill("-"),
    }));
  }

  newCvRows = newCvRows.map((row) => {
    const prev = existingCvValues.get(cashValueRowKey(row.label));
    if (!prev) return row;
    return {
      ...row,
      values: row.values.map((val, idx) => {
        const oldVal = (prev[idx] || "").trim();
        return oldVal && oldVal !== "-" ? oldVal : val;
      }),
    };
  });

  return [...nonCvRows, ...newCvRows];
}

export function buildCashValueRowsForYears(options: OptionItem[], selectedYears?: number[] | null): MatrixRow[] {
  const opts = Array.isArray(options) ? options.slice(0, 5) : [];
  if (opts.length === 0) return [];

  const cleanYears = Array.from(
    new Set(
      (Array.isArray(selectedYears) ? selectedYears : [])
        .map((y) => Number(y))
        .filter((y) => Number.isInteger(y) && y >= 1 && y <= 100),
    ),
  ).sort((a, b) => a - b);

  const optYearMaps = opts.map((opt) => {
    const mp = new Map<number, number>();
    if (opt.plan_theme === "majestik" || opt.majestik_meta) return mp;
    (opt.all_cash_values || []).forEach((r) => {
      if (r && Number.isFinite(Number(r.year))) {
        mp.set(Number(r.year), r.high_scenario_myr);
      }
    });
    (opt.cash_value_projection || []).forEach((cv) => {
      const ym = String(cv.milestone || "").match(/Year\s+(\d+)/i);
      if (ym && !mp.has(Number(ym[1]))) {
        mp.set(Number(ym[1]), cv.high_scenario_myr);
      }
    });
    return mp;
  });

  const unionYears = new Set<number>();
  opts.forEach((o) => o.majestik_meta?.surrender?.forEach((r) => unionYears.add(r.year)));
  optYearMaps.forEach((mp) => mp.forEach((_, yr) => unionYears.add(yr)));
  if (unionYears.size === 0 && cleanYears.length === 0) return [];

  let yearsToUse = cleanYears;
  if (yearsToUse.length === 0) {
    const sortedAvail = Array.from(unionYears).sort((a, b) => a - b);
    const preferred = [10, 20, 30].filter((y) => unionYears.has(y));
    yearsToUse = preferred.length >= 2 ? preferred : sortedAvail.slice(0, 3);
  }

  const allMajestik = opts.every((o) => o.plan_theme === "majestik" || Boolean(o.majestik_meta));
  const section = "Projected Cash Value (Scenario Y) (Non-Guaranteed)";
  const result: MatrixRow[] = [];
  const amounts = (n: number | null | undefined) => (n === 0 ? "RM0" : fmtRmSimple(n) || "-");
  for (const year of yearsToUse) {
    const accounts = opts.map((o) => o.majestik_meta?.surrender?.find((r) => r.year === year));
    const hasMajestikYear = accounts.some(Boolean);
    const hasStandardYear = optYearMaps.some((m) => m.has(year));

    if (!allMajestik && (hasStandardYear || !hasMajestikYear)) {
      result.push({
        section,
        label: "Year " + year + " Cash Value",
        values: optYearMaps.map((m) => amounts(m.get(year))),
      });
    }
    if (hasMajestikYear || allMajestik) {
      for (const [name, key] of [
        ["PIA", "piaY"],
        ["PUA", "puaY"],
      ] as const) {
        result.push({
          section,
          label: "Year " + year + " Surrender Value (" + name + ")",
          values: accounts.map((a) => amounts(a?.[key])),
        });
      }
    }
  }
  if (opts.some((o) => o.majestik_meta?.maturity_total_high_myr != null)) {
    result.push({
      section,
      label: "Total Maturity Benefit (incl. Maturity Booster)",
      values: opts.map((o) => amounts(o.majestik_meta?.maturity_total_high_myr)),
    });
  }
  return result;
}

export function buildComparisonMatrix(
  options: OptionItem[],
  productLine?: ProductLine,
  coverageTerm?: string,
  showCashValue?: boolean,
  selectedYears?: number[] | null,
  planName?: string,
): MatrixRow[] {
  const opts = Array.isArray(options) ? options.slice(0, 5) : [];
  const n = opts.length;
  if (n === 0) return [];
  const isConv = String(productLine || "takaful").toLowerCase() === "conventional";

  // Determine each column's individual plan theme accurately (crucial for multi-plan comparisons!)
  const optThemes: SinglePlanTheme[] = opts.map(
    (o) => o.plan_theme || detectPlanTheme(o.plan_name || planName, o.riders),
  );
  const anyMajestik = optThemes.includes("majestik");
  const anyMegaPlus = optThemes.includes("megaplus");
  const anyNovaOrChinta = optThemes.some((t) => t === "nova" || t === "chinta");
  const hasLimitedPay = opts.some(
    (o) => o.payment_term_years && o.coverage_term_years && o.payment_term_years !== o.coverage_term_years,
  );
  const rows: MatrixRow[] = [];

  // 1. Plan Overview rows
  if (anyMajestik || anyMegaPlus || anyNovaOrChinta || hasLimitedPay) {
    rows.push({
      section: "Plan Overview",
      label: "Term of Contribution",
      values: opts.map((o) => {
        if (o.payment_term_years) return `${o.payment_term_years} Years`;
        if (o.coverage_term_years) return `${o.coverage_term_years} Years`;
        return o.payment_term || "-";
      }),
    });
    rows.push({
      section: "Plan Overview",
      label:
        anyMajestik && optThemes.every((t) => t === "majestik") ? "Total Basic Contribution" : "Total Contribution",
      values: opts.map((o, idx) => {
        const payYrs = o.payment_term_years || o.coverage_term_years || 0;
        if (optThemes[idx] === "majestik") {
          const total = fmtRmSimple(o.majestik_meta?.basic_total_myr);
          return total && !optThemes.every((t) => t === "majestik") ? total + " (basic only)" : total;
        }
        const ann = Number(o.annual_myr) || 0;
        return payYrs && ann ? fmtRmSimple(multiply(ann, payYrs)) : "-";
      }),
    });
  }

  rows.push({
    section: "Plan Overview",
    label: "Plan Maturity Age",
    values: opts.map((o, idx) => {
      const base = o.coverage_term || coverageTerm || "-";
      const isSigOrEvo = optThemes[idx] === "signature" || optThemes[idx] === "evolusi";
      if (isSigOrEvo && /\bAge\s+80\b/i.test(base) && !/Auto[-\s]?Ext/i.test(base)) {
        return `${base}\n(Auto Extension Until Age 100)`;
      }
      return base;
    }),
  });

  // 2. Collect unique riders across all options (zero-drop pass-through for unmapped riders)
  const bucketMap = new Map<string, { label: string; values: string[]; catalogId?: string; unmapped?: boolean }>();
  const colMedCatalog: Array<CatalogRider | undefined> = Array(n).fill(undefined);
  opts.forEach((opt, optIdx) => {
    (opt.riders || []).forEach((r) => {
      const b = classifyRiderBucket(r.name, isConv);
      if (!b) return;
      if (!bucketMap.has(b.key)) {
        bucketMap.set(b.key, {
          label: b.label,
          values: Array(n).fill(""),
          ...(b.catalogId || r.catalogId ? { catalogId: b.catalogId || r.catalogId } : {}),
          ...(b.unmapped || r.unmapped ? { unmapped: true } : {}),
        });
      }
      const entry = bucketMap.get(b.key)!;
      const sumNum = cleanNumber(r.sum_covered_myr);
      const moNum = cleanNumber(r.monthly_myr);
      let val = "Included";
      if (b.key === "waiver") {
        val = "Included";
      } else if (b.key === "hospital_cash") {
        val = sumNum !== null && sumNum > 0 ? `${fmtRmSimple(sumNum)}/Day` : "Included";
      } else if (b.key === "medical_card") {
        const medCatalogId =
          b.catalogId ||
          r.catalogId ||
          (optThemes[optIdx] === "signature"
            ? "medical_signature"
            : optThemes[optIdx] === "evolusi"
              ? "medical_evolusi"
              : "");
        const medEntry = medCatalogId ? getCatalogRiderById(medCatalogId) : undefined;
        if (medEntry) colMedCatalog[optIdx] = medEntry;

        if (sumNum !== null && sumNum > 0 && sumNum <= 2000) {
          val = fmtRmSimple(sumNum) + " R&B/Day";
          if (medEntry?.rb_escalator_en) {
            val += `\n(${medEntry.rb_escalator_en})`;
            if (medEntry.rb_max_multiplier) {
              val += `\nMax R&B = ${fmtRmSimple(multiply(sumNum, medEntry.rb_max_multiplier, 0))}/Day`;
            }
          }
        } else {
          val = fmtRmSimple(sumNum) || "Included";
        }
        const riderTerm = r.coverage_term_years;
        const basicTerm = opt.coverage_term_years;
        if (riderTerm && basicTerm && riderTerm < basicTerm) {
          const termStr = opt.coverage_term || coverageTerm || "";
          const endAgeMatch = termStr.match(/Up\s+to\s+Age\s+(\d+)/i);
          if (endAgeMatch) {
            const inferredAge = Number(endAgeMatch[1]) - basicTerm;
            if (inferredAge >= 0) {
              val += `\n(Up to Age ${inferredAge + riderTerm})`;
            } else {
              val += `\n(${riderTerm} Years Term)`;
            }
          } else {
            val += `\n(${riderTerm} Years Term)`;
          }
        }
      } else if (sumNum !== null && sumNum > 0) {
        val = fmtRmSimple(sumNum);
        if (entry.unmapped && moNum !== null && moNum > 0) {
          val += ` (${fmtRmSimple(moNum)}/mo)`;
        }
        if (entry.unmapped && r.coverage_term_years) {
          val += `\n(${r.coverage_term_years} Years)`;
        }
      } else if (moNum !== null && moNum > 0) {
        val = `${fmtRmSimple(moNum)}/mo`;
        if (entry.unmapped && r.coverage_term_years) {
          val += ` (${r.coverage_term_years} Years)`;
        }
      }
      if (!entry.values[optIdx]) {
        entry.values[optIdx] = val;
      } else if (!entry.values[optIdx].includes(val)) {
        entry.values[optIdx] = `${entry.values[optIdx]} + ${val}`;
      }
    });
  });

  // 3. Per-column accurate Protection & Benefits rows (plain English, crystal clear for prospects)
  rows.push({
    section: "Protection & Benefits",
    label: anyNovaOrChinta || anyMegaPlus ? "Death or TPD (Hibah)" : "Death or Total Permanent Disability",
    values: opts.map((o, idx) => {
      if (optThemes[idx] === "majestik") {
        return "Yr 1 - 2: Full Refund of Contributions Paid\nYr 3+: 105% of Contributions Paid or Cash Value (whichever is higher)";
      }
      return fmtRmSimple(o.sum_covered_myr) || "-";
    }),
  });

  if (anyNovaOrChinta) {
    rows.push({
      section: "Protection & Benefits",
      label: "Death - During Hajj / Umrah (200%)",
      values: opts.map((o, idx) => {
        if (optThemes[idx] !== "nova" && optThemes[idx] !== "chinta") return "";
        const sc = Number(o.sum_covered_myr) || 0;
        return sc > 0 ? fmtRmSimple(multiply(sc, 2)) : "";
      }),
    });
  }

  if (anyMegaPlus || anyMajestik) {
    rows.push({
      section: "Protection & Benefits",
      label: "Accidental Death - Malaysia",
      values: opts.map((o, idx) => {
        if (optThemes[idx] === "megaplus") {
          const sc = Number(o.sum_covered_myr) || 0;
          return sc > 0 ? `${fmtRmSimple(sc)} (100%)` : "";
        }
        if (optThemes[idx] === "majestik") return "2x Death Benefit (100% Extra)";
        return "";
      }),
    });
    rows.push({
      section: "Protection & Benefits",
      label: "Accidental Death - Public Conveyance",
      values: opts.map((o, idx) => {
        if (optThemes[idx] === "megaplus") {
          const sc = Number(o.sum_covered_myr) || 0;
          return sc > 0 ? `${fmtRmSimple(multiply(sc, 2))} (200%)` : "";
        }
        if (optThemes[idx] === "majestik") return "4x Death Benefit (300% Extra)";
        return "";
      }),
    });
    rows.push({
      section: "Protection & Benefits",
      label: "Accidental Death - Outside Malaysia",
      values: opts.map((o, idx) => {
        if (optThemes[idx] === "megaplus") {
          const sc = Number(o.sum_covered_myr) || 0;
          return sc > 0 ? `${fmtRmSimple(multiply(sc, 3))} (300%)` : "";
        }
        if (optThemes[idx] === "majestik") return "4x Death Benefit (300% Extra)";
        return "";
      }),
    });
  }

  if (anyMajestik) {
    rows.push({
      section: "Protection & Benefits",
      label: "Yearly Cash Payouts (Investment Booster)",
      values: opts.map((o, idx) => {
        if (optThemes[idx] !== "majestik") return "";
        const bands = o.majestik_meta?.ib_bands || [];
        return bands.map((b) => "Yr " + b.start + " - " + b.end + ": " + fmtRmSimple(b.amount) + "/yr").join("\n");
      }),
    });
    rows.push({
      section: "Protection & Benefits",
      label: "Early Enhancer Bonus (Yr 1 - 2)",
      values: opts.map((o, idx) => {
        if (optThemes[idx] !== "majestik") return "";
        const eebs = o.majestik_meta?.eeb_bands || [];
        return eebs.map((e) => "Yr " + e.year + ": " + fmtRmSimple(e.amount)).join("\n");
      }),
    });
    if (opts.some((o) => o.majestik_meta?.maturity_booster_myr)) {
      rows.push({
        section: "Protection & Benefits",
        label: "Additional Maturity Booster",
        values: opts.map((o, idx) =>
          optThemes[idx] === "majestik" && o.majestik_meta?.maturity_booster_myr
            ? `${fmtRmSimple(o.majestik_meta.maturity_booster_myr)} payable upon maturity (Non-Guaranteed)`
            : "",
        ),
      });
    }
  }

  const orderKeys = [
    "ci_50",
    "additional_ci",
    "early_ci",
    "medical_card",
    "hospital_cash",
    "accident",
    "waiver",
    "saver",
    "khairat",
  ];
  orderKeys.forEach((k) => {
    if (bucketMap.has(k)) {
      const item = bucketMap.get(k)!;
      rows.push({
        section: "Protection & Benefits",
        label: item.label,
        values: item.values,
        ...(item.catalogId ? { catalogId: item.catalogId } : {}),
        ...(item.unmapped ? { unmapped: true } : {}),
      });
      if (k === "medical_card") {
        const hasMedCol = opts.map((_, idx) => Boolean(item.values[idx]));
        rows.push({
          section: "Protection & Benefits",
          label: "Deductible",
          values: opts.map((o, idx) =>
            hasMedCol[idx] ? normalizeSignatureDeductible(o.medical_deductible || "", optThemes[idx]) || "N/A" : "",
          ),
        });
        if (colMedCatalog.some((c) => Boolean(c?.outpatient_note_en))) {
          rows.push({
            section: "Protection & Benefits",
            label: "Outpatient Benefits",
            values: opts.map((_, idx) =>
              hasMedCol[idx] && colMedCatalog[idx]?.outpatient_note_en ? colMedCatalog[idx]!.outpatient_note_en! : "",
            ),
          });
        }
        rows.push({
          section: "Protection & Benefits",
          label: "Annual Limit",
          values: opts.map((o, i) => {
            if (!hasMedCol[i]) return "";
            const base = o.medical_annual_limit || "N/A";
            if (base !== "N/A" && colMedCatalog[i]?.no_lifetime_limit && !/No\s+Lifetime\s+Limit/i.test(base)) {
              return `${base}\nNo Lifetime Limit`;
            }
            return base;
          }),
        });
      }
      bucketMap.delete(k);
    }
  });
  bucketMap.forEach((item) => {
    rows.push({
      section: "Protection & Benefits",
      label: item.label,
      values: item.values,
      ...(item.catalogId ? { catalogId: item.catalogId } : {}),
      ...(item.unmapped ? { unmapped: true } : {}),
    });
  });

  // 4. Projected Cash Value (Scenario Y) (Non-Guaranteed)
  if (showCashValue !== false) {
    const cvRows = buildCashValueRowsForYears(opts, selectedYears);
    cvRows.forEach((r) => rows.push(r));
  }

  return rows;
}

export function sortQuotations(parsedList: ParsedQuotation[]) {
  return parsedList.slice(0, 5).sort((a, b) => a.sum_covered_myr - b.sum_covered_myr || a.monthly_myr - b.monthly_myr);
}

export function hasMultiplePlans(options: Pick<OptionItem, "plan_name" | "plan_theme">[]) {
  return (
    new Set(
      options.filter((o) => o.plan_name).map((o) => o.plan_name!.toLowerCase().trim() + "::" + (o.plan_theme ?? "")),
    ).size > 1
  );
}

export function mergeParsedFiles(parsedList: ParsedQuotation[]): ProposalState | null {
  if (!Array.isArray(parsedList) || parsedList.length === 0) return null;
  const sorted = sortQuotations(parsedList);
  const isMultiPlan = hasMultiplePlans(sorted);

  const optionLabels = buildProductOptionLabels(sorted);
  const recIdx = sorted.length === 1 ? 0 : sorted.length <= 3 ? 1 : 2;

  const options: OptionItem[] = sorted.map((item, idx) => ({
    label: optionLabels[idx] || `Plan ${idx + 1}`,
    plan_name: item.plan_name || "",
    plan_theme: item.plan_theme,
    sum_covered_myr: item.sum_covered_myr,
    monthly_myr: item.monthly_myr,
    annual_myr: item.annual_myr,
    payment_term: item.payment_term || "",
    payment_term_years: item.payment_term_years || null,
    coverage_term: item.coverage_term || "",
    coverage_term_years: item.coverage_term_years || null,
    medical_annual_limit: item.medical_annual_limit || "",
    medical_deductible: item.medical_deductible || "",
    majestik_meta: item.majestik_meta || null,
    recommended: false,
    highlights: item.highlights || [],
    promo_note: "",
    riders: item.riders || [],
    cash_value_projection: item.cash_value_projection || [],
    all_cash_values: item.all_cash_values || [],
    source_filename: item.filename,
  }));

  // Parse Sanity Check warnings (missing fields + cross-file client/age/smoker mismatches)
  const warnings: string[] = [];
  const names = new Set(sorted.map((s) => s.client_name.toLowerCase().trim()).filter(Boolean));
  const ages = new Set(sorted.map((s) => String(s.age)).filter(Boolean));
  const smokers = new Set(sorted.map((s) => s.smoker.toLowerCase().trim()).filter(Boolean));
  if (names.size > 1) warnings.push(`Different client names detected across PDFs (${Array.from(names).join(" vs ")}).`);
  if (ages.size > 1) warnings.push(`Different ages (ANB) detected across PDFs (${Array.from(ages).join(" vs ")}).`);
  if (smokers.size > 1) warnings.push(`Different smoker statuses detected across PDFs.`);
  sorted.forEach((s) => {
    if (s.missing_fields.length > 0) {
      warnings.push(`${s.filename}: Missing ${s.missing_fields.join(", ")} (shown as N/A - please verify).`);
    }
    if (!s.majestik_meta?.surrender?.length && s.all_cash_values.length === 0) {
      warnings.push(`${s.filename}: No cash value rows extracted.`);
    }
  });

  const primary = sorted[recIdx] || sorted[0];
  const recOption = options[recIdx];
  const recRiders = (primary.riders || []).map((r) =>
    /^Total\s*\(/i.test(r.name) ? { ...r, name: `Total (${recOption.label})` } : { ...r },
  );
  const showCv = options.some(
    (o) => o.majestik_meta?.surrender?.length || o.all_cash_values?.length || o.cash_value_projection?.length,
  );
  const theme: PlanThemeId = isMultiPlan
    ? "multi"
    : primary.plan_theme || detectPlanTheme(primary.plan_name, primary.riders);
  const defaultYears =
    isMultiPlan || theme === "majestik" || theme === "megaplus" || theme === "chinta" || theme === "nova"
      ? [5, 10, 20]
      : [10, 20, 30];
  const resolvedPlanTitle = isMultiPlan
    ? primary.product_line === "takaful"
      ? "Multi-Plan Takaful Comparison"
      : "Multi-Plan Insurance Comparison"
    : primary.plan_name;
  const matrixRows = buildComparisonMatrix(
    options,
    primary.product_line,
    primary.coverage_term,
    showCv,
    defaultYears,
    resolvedPlanTitle,
  );

  // Aggregate deduplicated keyword/trap rules across all uploaded PDFs and auto-populate Step 5 notes
  const detectedRuleMap = new Map<string, DetectedRuleSummary>();
  for (const s of sorted) {
    for (const rule of s.detected_rules || []) {
      if (!detectedRuleMap.has(rule.ruleId)) {
        detectedRuleMap.set(rule.ruleId, rule);
      }
    }
  }
  const detectedRules = Array.from(detectedRuleMap.values());
  const autoCustomFields: CustomField[] = [];
  const seenNoteTitles = new Set<string>();
  for (const rule of detectedRules) {
    if (rule.severity === "promo") continue;
    const key = rule.title_en.trim().toLowerCase();
    if (seenNoteTitles.has(key)) continue;
    seenNoteTitles.add(key);
    autoCustomFields.push({ label: rule.title_en, value: rule.body_en });
  }

  return {
    orientation: "portrait",
    client_name: primary.client_name,
    age: primary.age,
    gender: primary.gender,
    smoker: primary.smoker,
    occupation_class: primary.occupation_class,
    product_line: primary.product_line,
    plan_name: resolvedPlanTitle,
    plan_theme: theme,
    is_multi_plan: isMultiPlan,
    plan_type_label: primary.plan_type_label,
    payment_term: sorted.every((q) => q.payment_term === primary.payment_term) ? primary.payment_term : "",
    coverage_term: sorted.every((q) => q.coverage_term === primary.coverage_term) ? primary.coverage_term : "",
    illustration_date: primary.illustration_date,
    meeting_slot_en: "our next chat",
    meeting_slot_bm: "sesi perbincangan kita nanti",
    advisor_note: "",
    campaign_banner: "",
    campaign_banner_bm: "",
    show_cash_value: showCv,
    show_pillars: true,
    cash_value_years: defaultYears.join(", "),
    custom_fields: autoCustomFields,
    options,
    matrix_rows: matrixRows,
    riders: recRiders,
    cash_value_projection: primary.cash_value_projection || [],
    parse_warnings: warnings,
    detected_rules: detectedRules,
    raw_preview: sorted.map((s) => `=== ${s.filename} ===\n${s.raw_preview}`).join("\n\n"),
  };
}
