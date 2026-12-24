import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import { JPOS_BRAND_ASSETS } from "./brand-assets";
import {
  translate,
  translateCommonPhrase,
  translateCustomLabel,
  translateCustomValue,
  translateMetaValue,
  translateOptionLabel,
  translateRowLabel,
} from "./language";
import { buildComparisonMatrix } from "./mpos-parser";
import {
  ADVISORY_PILLARS,
  buildSummarySheetHtml,
  fmtRm,
  formatAdvisorContact,
  getTerminology,
  isMultiPlanState,
  resolveAdvisorNote,
  resolveOptionTheme,
  resolvePlanTheme,
  sanitizeNoEmDash,
  visibleProposal,
} from "./proposal-renderer";
import { download } from "./download";
import type { DocLang, MatrixRow, OptionItem, ProposalState as Proposal } from "./types";

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
};

function hex(color: string, fallback = "000000"): string {
  const clean = String(color || "").replace(/^#/, "").trim();
  return /^[0-9a-fA-F]{6}$/.test(clean) ? clean.toUpperCase() : fallback;
}

function readPngSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  if (bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  return width > 0 && height > 0 ? { width, height } : null;
}

function fitLogoDimensions(
  bytes: Uint8Array,
  targetHeight: number,
  maxWidth: number,
  fallbackWidth: number,
): { width: number; height: number } {
  const natural = readPngSize(bytes);
  if (!natural) return { width: fallbackWidth, height: targetHeight };
  const ratio = natural.width / natural.height;
  let height = targetHeight;
  let width = Math.round(height * ratio);
  if (width > maxWidth) {
    width = maxWidth;
    height = Math.max(16, Math.round(width / ratio));
  }
  return { width, height };
}

function decodeDataUrl(dataUrl: string): { bytes: Uint8Array; type: "png" | "jpg" } | null {
  const match = String(dataUrl || "").match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i);
  if (!match) return null;
  const kind = match[1].toLowerCase() === "png" ? "png" : "jpg";
  const b64 = match[2];
  try {
    if (typeof Buffer !== "undefined") {
      return { bytes: new Uint8Array(Buffer.from(b64, "base64")), type: kind };
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, type: kind };
  } catch {
    return null;
  }
}

export function computeMatrixColumnWidths(optionCount: number, landscape: boolean): number[] {
  const usable = landscape ? 15200 : 10080;
  const count = Math.max(1, optionCount);
  const featRatio = count >= 4 ? 0.24 : 0.28;
  const featWidth = Math.round(usable * featRatio);
  const remaining = usable - featWidth;
  const baseOptWidth = Math.floor(remaining / count);
  const remainder = remaining - baseOptWidth * count;
  const widths = [featWidth];
  for (let i = 0; i < count; i++) {
    widths.push(baseOptWidth + (i < remainder ? 1 : 0));
  }
  return widths;
}

function linesToParagraphs(
  text: string,
  opts: {
    size: number;
    color: string;
    bold?: boolean;
    italics?: boolean;
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spacingAfter?: number;
  },
): Paragraph[] {
  const lines = sanitizeNoEmDash(text).split(/\n/);
  return lines.map(
    (line, idx) =>
      new Paragraph({
        alignment: opts.alignment ?? AlignmentType.CENTER,
        spacing: { before: 0, after: idx === lines.length - 1 ? (opts.spacingAfter ?? 0) : 20, line: 220 },
        children: [
          new TextRun({
            text: line,
            font: "Arial",
            size: opts.size,
            color: hex(opts.color),
            bold: opts.bold,
            italics: opts.italics,
          }),
        ],
      }),
  );
}

function isGapVal(val: unknown): boolean {
  const s = String(val === null || val === undefined ? "" : val).trim();
  return !s || s === "-" || /^(?:not\s*included|tidak\s*termasuk|no|none)$/i.test(s);
}

function shouldMergeRow(row: MatrixRow, options: OptionItem[]): boolean {
  if (!options || options.length <= 1) return false;
  const lbl = String(row.label || "");
  const autoMergeEligible = /khairat|compassionate|deductible|outpatient|early\s+enhancer|investment\s+booster/i.test(
    lbl,
  );
  if (!autoMergeEligible && !row.merge_same) return false;
  const vals = options.map((_, i) => String((row.values && row.values[i]) || "").trim());
  if (!vals[0] || isGapVal(vals[0])) return false;
  const norm0 = vals[0].toLowerCase().replace(/\s+/g, " ");
  return vals.every((v) => v.toLowerCase().replace(/\s+/g, " ") === norm0);
}

function formatCellValue(rawVal: unknown, lang: DocLang): { text: string; muted?: boolean; included?: boolean } {
  const isBm = lang === "bm";
  const s = String(rawVal === null || rawVal === undefined ? "" : rawVal).trim();
  if (/^n\/?a$/i.test(s) || /^tidak\s*berkenaan$/i.test(s)) {
    return { text: isBm ? "Tidak Berkenaan" : "N/A", muted: true };
  }
  if (!s || s === "-") return { text: "-", muted: true };
  if (isGapVal(s)) return { text: isBm ? "Tidak Termasuk" : "Not Included", muted: true };
  if (/^(included|yes|true|termasuk|\u2713)$/i.test(s)) {
    return { text: isBm ? "✓ Termasuk" : "✓ Included", included: true };
  }
  return { text: sanitizeNoEmDash(isBm ? translateCommonPhrase(s, lang) : s) };
}

function formatSmoker(raw: string, isBm: boolean): string {
  const s = String(raw || "").trim();
  if (!s) return isBm ? "Perokok: N/A" : "Smoker: N/A";
  if (/^(?:yes|smoker|ya|perokok|true)$/i.test(s)) return isBm ? "Perokok" : "Smoker";
  if (/^(?:no|non[-\s]?smoker|tidak|bukan\s*perokok|false)$/i.test(s)) return isBm ? "Bukan Perokok" : "Non-Smoker";
  return sanitizeNoEmDash(s);
}

export function buildDocxStylesheet(state: Proposal): string {
  const theme = resolvePlanTheme(state);
  const landscape = state.orientation === "landscape";
  const bodySize = landscape ? 7.5 : 8.5;
  return `
      .proposal-sheet {font:${bodySize}pt Arial;color:#152732}
      table {width:100%;border-collapse:collapse;table-layout:fixed}
      .docx-brand-table td {border:0;padding:2pt 3pt;vertical-align:middle}
      .docx-brand-ge {width:28%;text-align:left}
      .docx-brand-il {width:38%;text-align:center}
      .docx-brand-contact {width:34%;text-align:right;font-size:7pt;color:#1E293B}
      .bc-tel {font-weight:bold;font-size:7.5pt;color:#0F172A}
      .bc-addr {font-size:6.5pt;color:#334155}
      .docx-client-table td {border:0;padding:2pt 2pt;font-size:8pt;color:#0F172A}
      .docx-client-left {width:65%;text-align:left}
      .docx-client-right {width:35%;text-align:right;font-size:7.5pt;color:#334155}
      .scb-name {font-weight:bold;font-size:9.5pt;color:#0A0A0A}
      .scb-meta {font-weight:bold;font-size:8pt;color:#1E293B}
      .docx-banner-table td {border:0.5pt solid ${theme.border};padding:4pt 6pt;text-align:center}
      .sheet-plan-banner {background-color:${theme.bannerBg};color:${theme.bannerText};font-weight:bold;text-align:center}
      .spb-title {font-weight:bold;font-size:${landscape ? 10.5 : 11}pt;color:${theme.bannerText}}
      .spb-sub {font-size:7pt;font-weight:bold;color:${theme.bannerText}}
      .matrix-table th,.matrix-table td {text-align:center;padding:2.5pt 3pt;border:0.5pt solid ${theme.border};font-size:${bodySize}pt}
      .matrix-table th {background-color:${theme.headerBg};color:${theme.headerText}}
      .matrix-table th.feat-th {background-color:${theme.featBg};color:${theme.featText};text-align:left}
      .matrix-table th.is-rec-col {background-color:${theme.recHeaderBg};color:${theme.headerText}}
      .matrix-table td.is-rec-col {background-color:${theme.rowTint}}
      .feat-col {text-align:left;font-weight:bold;background-color:${theme.featBg};color:${theme.featText}}
      .sec-divider-row td {text-align:left;font-weight:bold;background-color:${theme.secBg};color:${theme.secText};font-size:${landscape ? 7 : 7.5}pt}
      .khairat-row td,.khairat-row td.feat-col,.khairat-row td.merged-cell {background-color:${theme.khairatBg};color:${theme.khairatText};font-weight:bold}
      .rec-tag {font-size:6.5pt;font-weight:bold;color:#F59E0B}
      .opt-th-lbl {font-size:${bodySize}pt;font-weight:bold}
      .opt-th-price {font-size:${landscape ? 10 : 11}pt;font-weight:bold}
      .opt-th-yr {font-size:7.5pt;font-weight:bold}
      .sheet-notes-strip {font-size:7.5pt;color:#0F172A;background-color:#F8FAFC;padding:3pt 5pt;margin-top:3pt}
      .sheet-campaign-strip {font-size:7.5pt;background-color:${theme.bannerBg};color:${theme.bannerText};padding:3pt 5pt;margin-top:3pt}
      .sheet-takeaway-strip {font-size:7.5pt;font-weight:bold;color:#834107;background-color:#FFFBEB;padding:3pt 5pt;margin-top:3pt}
      .docx-pillars-table {margin-top:4pt}
      .docx-pillars-table td {padding:2.5pt 2pt;text-align:center;font-size:6.5pt;font-weight:bold;color:#0F172A}
      .sheet-footer {font-size:6.5pt;color:#334155;margin-top:3pt}
    `;
}

export function buildDocxHtml(state: Proposal): string {
  return buildSummarySheetHtml(state, { forWord: true });
}

export function wordBlob(rawState: Proposal) {
  const state = visibleProposal(rawState);
  const terms = getTerminology(state.product_line);
  const theme = resolvePlanTheme(state);
  const isMulti = isMultiPlanState(state);
  const lang: DocLang = String(state.doc_lang || "en").toLowerCase() === "bm" ? "bm" : "en";
  const isBm = lang === "bm";
  const landscape = state.orientation === "landscape";
  const usableWidth = landscape ? 15200 : 10080;
  const sideMargin = landscape ? 819 : 913;
  const bodySize = landscape ? 15 : 16; // half-points (7.5pt / 8pt)
  const smallSize = landscape ? 13 : 14; // 6.5pt / 7pt
  const gridBorderColor = "CBD5DF";
  const cellBorder = { style: BorderStyle.SINGLE, size: 4, color: gridBorderColor };
  const cellBorders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };
  const cellMargins = { top: 45, bottom: 45, left: 75, right: 75 };

  const options = state.options;
  const matrixRows = Array.isArray(state.matrix_rows)
    ? state.matrix_rows
    : buildComparisonMatrix(options, state.product_line, state.coverage_term, state.show_cash_value, null, state.plan_name);

  const children: Array<Paragraph | Table> = [];

  // 1. Top 3-column branding strip (fixed table layout)
  const showBrand = state.show_branding !== false;
  const geSrc = state.custom_ge_logo || JPOS_BRAND_ASSETS.greatEasternPng || "";
  const ilSrc = state.custom_il_logo || JPOS_BRAND_ASSETS.iconLegacyPng || "";
  const agAddr = state.agency_address || JPOS_BRAND_ASSETS.defaultAgencyAddress;
  const contactLine = formatAdvisorContact(state, lang);

  if (showBrand && (geSrc || ilSrc)) {
    const geColW = Math.round(usableWidth * 0.27);
    const ilColW = Math.round(usableWidth * 0.43);
    const brandWidths = [geColW, ilColW, usableWidth - geColW - ilColW];
    const geImg = decodeDataUrl(geSrc);
    const ilImg = decodeDataUrl(ilSrc);
    const geDim = geImg ? fitLogoDimensions(geImg.bytes, landscape ? 40 : 36, landscape ? 185 : 155, 118) : null;
    const ilDim = ilImg ? fitLogoDimensions(ilImg.bytes, landscape ? 52 : 46, landscape ? 240 : 200, 148) : null;
    const bottomRule = { style: BorderStyle.SINGLE, size: 8, color: "334155" };
    const brandCellBorders = { top: NO_BORDER, left: NO_BORDER, right: NO_BORDER, bottom: bottomRule };

    children.push(
      new Table({
        width: { size: usableWidth, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        columnWidths: brandWidths,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: brandWidths[0], type: WidthType.DXA },
                borders: brandCellBorders,
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 20, bottom: 60, left: 0, right: 60 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    children: geImg && geDim
                      ? [new ImageRun({ data: geImg.bytes, type: geImg.type, transformation: geDim })]
                      : [new TextRun({ text: terms.operator, font: "Arial", size: 18, bold: true, color: "0F172A" })],
                  }),
                ],
              }),
              new TableCell({
                width: { size: brandWidths[1], type: WidthType.DXA },
                borders: brandCellBorders,
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 20, bottom: 60, left: 40, right: 40 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: ilImg && ilDim
                      ? [new ImageRun({ data: ilImg.bytes, type: ilImg.type, transformation: ilDim })]
                      : [new TextRun({ text: "ICON LEGACY", font: "Arial", size: 18, bold: true, color: "0F172A" })],
                  }),
                ],
              }),
              new TableCell({
                width: { size: brandWidths[2], type: WidthType.DXA },
                borders: brandCellBorders,
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 20, bottom: 60, left: 60, right: 0 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { before: 0, after: 24 },
                    children: [new TextRun({ text: contactLine, font: "Arial", size: 15, bold: true, color: "0F172A" })],
                  }),
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { before: 0, after: 0 },
                    children: [new TextRun({ text: sanitizeNoEmDash(agAddr), font: "Arial", size: 13, color: "1E293B" })],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    );
  }

  // 2. 2-column client metadata bar (fixed table layout)
  const profileBits = [
    state.age ? `ANB: ${sanitizeNoEmDash(state.age)} ${isBm ? "Tahun" : "Yrs"}` : "ANB: N/A",
    state.gender ? sanitizeNoEmDash(translateMetaValue(state.gender, lang)) : "",
    formatSmoker(state.smoker, isBm),
    state.occupation_class ? sanitizeNoEmDash(translateMetaValue(state.occupation_class, lang)) : "",
  ].filter(Boolean);

  const metaBits = [
    state.payment_term ? `${isBm ? "Bayaran" : "Pay Mode"}: ${sanitizeNoEmDash(translateMetaValue(state.payment_term, lang))}` : "",
    state.illustration_date ? `${isBm ? "Tarikh" : "Date"}: ${sanitizeNoEmDash(state.illustration_date)}` : "",
  ].filter(Boolean);

  const clientLeftW = Math.round(usableWidth * 0.65);
  const clientRightW = usableWidth - clientLeftW;
  children.push(
    new Table({
      width: { size: usableWidth, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: [clientLeftW, clientRightW],
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: clientLeftW, type: WidthType.DXA },
              borders: NO_BORDERS,
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 55, bottom: 55, left: 0, right: 60 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  children: [
                    new TextRun({
                      text: sanitizeNoEmDash(state.client_name || "-").toUpperCase(),
                      font: "Arial",
                      size: 18,
                      bold: true,
                      color: "0A0A0A",
                    }),
                    ...(profileBits.length
                      ? [
                          new TextRun({
                            text: `  |  ${profileBits.join("  |  ")}`,
                            font: "Arial",
                            size: 15,
                            bold: true,
                            color: "1E293B",
                          }),
                        ]
                      : []),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: clientRightW, type: WidthType.DXA },
              borders: NO_BORDERS,
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 55, bottom: 55, left: 60, right: 0 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: metaBits.join("  |  "),
                      font: "Arial",
                      size: 14,
                      bold: true,
                      color: "334155",
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  );

  // 3. Full-width shaded plan banner (1-col fixed table)
  const comparisonHeading =
    isBm && !state.comparison_title
      ? state.product_line === "conventional"
        ? "PERBANDINGAN PELBAGAI PELAN INSURANS"
        : "PERBANDINGAN PELBAGAI PELAN TAKAFUL"
      : state.plan_name;
  const planHeadline = isMulti
    ? comparisonHeading
    : `${state.plan_name || (isBm ? "Perlindungan Peribadi" : "Personal Protection")} - ${isBm ? "PERBANDINGAN PELAN" : "SIDE-BY-SIDE COMPARISON"}`;

  const bannerBorder = { style: BorderStyle.SINGLE, size: 6, color: hex(theme.border) };
  children.push(
    new Table({
      width: { size: usableWidth, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: [usableWidth],
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: usableWidth, type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(theme.bannerBg) },
              borders: { top: bannerBorder, left: bannerBorder, right: bannerBorder, bottom: NO_BORDER },
              margins: { top: 75, bottom: 75, left: 100, right: 100 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 20 },
                  children: [
                    new TextRun({
                      text: sanitizeNoEmDash(planHeadline).toUpperCase(),
                      font: "Arial",
                      size: landscape ? 21 : 22,
                      bold: true,
                      color: hex(theme.bannerText, "FFFFFF"),
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 0 },
                  children: [
                    new TextRun({
                      text: `ICON LEGACY  |  ${terms.operator.toUpperCase()}`,
                      font: "Arial",
                      size: 13,
                      bold: true,
                      color: hex(theme.bannerText, "FFFFFF"),
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  );

  // 4. Main Comparison Matrix Table (native OOXML fixed layout + explicit columnWidths & tcW)
  const colWidths = computeMatrixColumnWidths(options.length, landscape);
  const totalCols = colWidths.length;
  const usePerColColors = theme.id === "multi";
  const matrixTableRows: TableRow[] = [];

  // Header row
  const headerCells: TableCell[] = [
    new TableCell({
      width: { size: colWidths[0], type: WidthType.DXA },
      shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(theme.featBg) },
      borders: cellBorders,
      verticalAlign: VerticalAlign.CENTER,
      margins: cellMargins,
      children: [
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { before: 0, after: 20 },
          children: [
            new TextRun({
              text: isBm ? terms.costBm : terms.costEn,
              font: "Arial",
              size: 18,
              bold: true,
              color: hex(theme.featText, "FFFFFF"),
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.LEFT,
          spacing: { before: 0, after: 0 },
          children: [
            new TextRun({
              text: isBm ? "Perlindungan & Manfaat" : "Protection & Benefits",
              font: "Arial",
              size: 14,
              bold: true,
              color: hex(theme.featText, "FFFFFF"),
            }),
          ],
        }),
      ],
    }),
  ];

  options.forEach((opt, idx) => {
    const isRec = Boolean(opt.recommended);
    const colTheme = resolveOptionTheme(opt, theme, usePerColColors);
    const colBg = usePerColColors ? colTheme.bannerBg : isRec ? theme.recHeaderBg : theme.headerBg;
    const colTxt = usePerColColors ? colTheme.bannerText : theme.headerText;
    const optLabel = translateOptionLabel(opt.label || `${isBm ? "Pilihan" : "Option"} ${idx + 1}`, lang);
    const cellParas: Paragraph[] = [];

    if (isMulti && opt.plan_name) {
      cellParas.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 15 },
          children: [
            new TextRun({
              text: sanitizeNoEmDash(opt.plan_name).toUpperCase(),
              font: "Arial",
              size: 12,
              bold: true,
              color: hex(colTxt, "FFFFFF"),
            }),
          ],
        }),
      );
    }

    cellParas.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 15 },
        children: [
          new TextRun({
            text: sanitizeNoEmDash(optLabel),
            font: "Arial",
            size: bodySize,
            bold: true,
            color: hex(colTxt, "FFFFFF"),
          }),
        ],
      }),
    );

    if (isRec) {
      cellParas.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 15 },
          children: [
            new TextRun({
              text: isBm ? "CADANGAN TERBAIK" : "RECOMMENDED",
              font: "Arial",
              size: 12,
              bold: true,
              color: "F59E0B",
            }),
          ],
        }),
      );
    }

    cellParas.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 24, after: 20, line: 240 },
        children: [
          new TextRun({
            text: `${fmtRm(opt.monthly_myr)}${isBm ? "/bln" : "/mo"}`,
            font: "Arial",
            size: landscape ? 18 : 19,
            bold: true,
            color: hex(colTxt, "FFFFFF"),
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0, line: 220 },
        children: [
          new TextRun({
            text: `${fmtRm(opt.annual_myr)}${isBm ? "/thn" : "/yr"}`,
            font: "Arial",
            size: 14,
            bold: true,
            color: hex(colTxt, "FFFFFF"),
          }),
        ],
      }),
    );

    headerCells.push(
      new TableCell({
        width: { size: colWidths[idx + 1], type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(colBg) },
        borders: {
          ...cellBorders,
          top: isRec ? { style: BorderStyle.SINGLE, size: 18, color: "F59E0B" } : cellBorder,
        },
        verticalAlign: VerticalAlign.CENTER,
        margins: cellMargins,
        children: cellParas,
      }),
    );
  });

  matrixTableRows.push(new TableRow({ tableHeader: true, children: headerCells }));

  // Body rows
  let lastSection: string | null = null;
  const mergedOptionsWidth = colWidths.slice(1).reduce((a, b) => a + b, 0);

  for (const row of matrixRows) {
    const rawSec = String(row.section || "Protection & Benefits").trim();
    const sec =
      lang === "bm"
        ? translate(lang)("sections." + rawSec.toUpperCase().replaceAll(".", "_"), { defaultValue: rawSec })
        : rawSec;

    if (sec !== lastSection) {
      lastSection = sec;
      matrixTableRows.push(
        new TableRow({
          children: [
            new TableCell({
              columnSpan: totalCols,
              width: { size: usableWidth, type: WidthType.DXA },
              shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(theme.secBg) },
              borders: cellBorders,
              margins: { top: 38, bottom: 38, left: 80, right: 80 },
              children: linesToParagraphs(sec.toUpperCase(), {
                size: 13,
                color: theme.secText,
                bold: true,
                alignment: AlignmentType.LEFT,
              }),
            }),
          ],
        }),
      );
    }

    const isKhairat = /khairat|compassionate/i.test(String(row.label || ""));
    const displayLabel = translateRowLabel(row.label || (isBm ? "Manfaat" : "Benefit"), lang);
    const featCell = new TableCell({
      width: { size: colWidths[0], type: WidthType.DXA },
      shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(isKhairat ? theme.khairatBg : theme.featBg) },
      borders: cellBorders,
      verticalAlign: VerticalAlign.CENTER,
      margins: cellMargins,
      children: linesToParagraphs(displayLabel, {
        size: bodySize,
        color: isKhairat ? theme.khairatText : theme.featText,
        bold: true,
        alignment: AlignmentType.LEFT,
      }),
    });

    if (shouldMergeRow(row, options)) {
      const formatted = formatCellValue(Array.isArray(row.values) ? row.values[0] : "", lang);
      matrixTableRows.push(
        new TableRow({
          children: [
            featCell,
            new TableCell({
              columnSpan: options.length,
              width: { size: mergedOptionsWidth, type: WidthType.DXA },
              shading: {
                type: ShadingType.CLEAR,
                color: "auto",
                fill: hex(isKhairat ? theme.khairatBg : theme.rowTint),
              },
              borders: cellBorders,
              verticalAlign: VerticalAlign.CENTER,
              margins: cellMargins,
              children: linesToParagraphs(formatted.text, {
                size: bodySize,
                color: isKhairat ? theme.khairatText : formatted.muted ? "475569" : "0A0A0A",
                bold: !formatted.muted,
                italics: formatted.muted,
                alignment: AlignmentType.CENTER,
              }),
            }),
          ],
        }),
      );
      continue;
    }

    const valueCells = options.map((opt, idx) => {
      const isRec = Boolean(opt.recommended);
      const formatted = formatCellValue(Array.isArray(row.values) ? row.values[idx] : "", lang);
      const fillHex = isKhairat
        ? hex(theme.khairatBg)
        : isRec
          ? hex(theme.rowTint)
          : "FFFFFF";
      const textHex = isKhairat
        ? theme.khairatText
        : formatted.included
          ? "15803D"
          : formatted.muted
            ? "475569"
            : "0A0A0A";
      return new TableCell({
        width: { size: colWidths[idx + 1], type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: fillHex },
        borders: cellBorders,
        verticalAlign: VerticalAlign.CENTER,
        margins: cellMargins,
        children: linesToParagraphs(formatted.text, {
          size: bodySize,
          color: textHex,
          bold: !formatted.muted,
          italics: formatted.muted,
          alignment: AlignmentType.CENTER,
        }),
      });
    });

    matrixTableRows.push(new TableRow({ children: [featCell, ...valueCells] }));
  }

  children.push(
    new Table({
      width: { size: usableWidth, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: colWidths,
      rows: matrixTableRows,
    }),
  );

  // 5. Custom Notes, Campaign Banner, and Best Advice strips
  const customFields = (state.custom_fields || []).filter((f) => f && (f.label || f.value));
  if (customFields.length > 0) {
    const runs: TextRun[] = [];
    customFields.forEach((f, idx) => {
      if (idx > 0) runs.push(new TextRun({ text: "  |  ", font: "Arial", size: smallSize, color: "64748B" }));
      runs.push(
        new TextRun({
          text: `${sanitizeNoEmDash(translateCustomLabel(f.label, lang))}: `,
          font: "Arial",
          size: smallSize,
          bold: true,
          color: "0F172A",
        }),
        new TextRun({
          text: sanitizeNoEmDash(translateCustomValue(f.value, lang)),
          font: "Arial",
          size: smallSize,
          color: "0F172A",
        }),
      );
    });
    children.push(
      new Paragraph({
        spacing: { before: 70, after: 40 },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: "F8FAFC" },
        border: { left: { style: BorderStyle.SINGLE, size: 18, color: hex(theme.accent) } },
        children: runs,
      }),
    );
  }

  const bannerText = isBm ? state.campaign_banner_bm || state.campaign_banner : state.campaign_banner;
  if (bannerText) {
    children.push(
      new Paragraph({
        spacing: { before: 50, after: 40 },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(theme.bannerBg) },
        children: [
          new TextRun({
            text: `${isBm ? "Info Kempen" : "Campaign"}: `,
            font: "Arial",
            size: smallSize,
            bold: true,
            color: hex(theme.bannerText, "FFFFFF"),
          }),
          new TextRun({
            text: sanitizeNoEmDash(bannerText),
            font: "Arial",
            size: smallSize,
            color: hex(theme.bannerText, "FFFFFF"),
          }),
        ],
      }),
    );
  }

  const resolvedAdvice = resolveAdvisorNote(state, lang);
  if (resolvedAdvice) {
    children.push(
      new Paragraph({
        spacing: { before: 50, after: 50 },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: "FFFBEB" },
        border: { left: { style: BorderStyle.SINGLE, size: 14, color: "B45309" } },
        children: [
          new TextRun({
            text: `${isBm ? "Nasihat Terbaik" : "Best Advice"}: `,
            font: "Arial",
            size: smallSize,
            bold: true,
            color: "834107",
          }),
          new TextRun({
            text: sanitizeNoEmDash(resolvedAdvice),
            font: "Arial",
            size: smallSize,
            color: "0F172A",
          }),
        ],
      }),
    );
  }

  // 6. Horizontal 6-column Advisory Pillars table (fixed layout, every col >= 1680 dxa)
  if (state.show_pillars !== false) {
    const basePillarW = Math.floor(usableWidth / ADVISORY_PILLARS.length);
    const pillarRem = usableWidth - basePillarW * ADVISORY_PILLARS.length;
    const pillarWidths = ADVISORY_PILLARS.map((_, i) => basePillarW + (i < pillarRem ? 1 : 0));

    children.push(
      new Paragraph({ spacing: { before: 60, after: 0 }, children: [] }),
      new Table({
        width: { size: usableWidth, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        columnWidths: pillarWidths,
        rows: [
          new TableRow({
            children: ADVISORY_PILLARS.map((p, i) => {
              const pBorder = { style: BorderStyle.SINGLE, size: 8, color: hex(p.border) };
              return new TableCell({
                width: { size: pillarWidths[i], type: WidthType.DXA },
                shading: { type: ShadingType.CLEAR, color: "auto", fill: hex(p.bg) },
                borders: { top: pBorder, bottom: pBorder, left: pBorder, right: pBorder },
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 40, bottom: 40, left: 30, right: 30 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: [
                      new TextRun({
                        text: p.label,
                        font: "Arial",
                        size: 12,
                        bold: true,
                        color: "0F172A",
                      }),
                    ],
                  }),
                ],
              });
            }),
          }),
        ],
      }),
    );
  }

  // 7. Footer disclaimer
  const advisorName = (state.advisor_name || "").trim() || (isBm ? "Perunding Icon Legacy" : "Icon Legacy Advisor");
  const disclaimer = (isBm ? terms.disclaimerBm : terms.disclaimerEn).replace(
    /^(Prepared by|Disediakan oleh) (?:Icon Legacy Advisor|Perunding Icon Legacy|Jay)\b/,
    `$1 ${advisorName}`,
  );
  children.push(
    new Paragraph({
      spacing: { before: 70, after: 0 },
      border: { top: { style: BorderStyle.SINGLE, size: 6, color: "334155" } },
      children: [
        new TextRun({
          text: sanitizeNoEmDash(disclaimer),
          font: "Arial",
          size: 12,
          color: "334155",
        }),
      ],
    }),
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906,
              height: 16838,
              orientation: landscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
            },
            margin: { top: 360, right: sideMargin, bottom: 360, left: sideMargin },
          },
        },
        children,
      },
    ],
  });
  return Packer.toBlob(doc);
}

export async function downloadDocx(state: Proposal, share = false) {
  const blob = await wordBlob(state);
  if (share) {
    const file = new File([blob], (state.client_name || "Client") + " proposal.docx", { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
  }
  download(blob, state, "docx");
}
