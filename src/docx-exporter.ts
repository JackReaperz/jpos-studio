import { JPOS_BRAND_ASSETS } from "./brand-assets";
import { isMultiPlanState, resolveOptionTheme, resolvePlanTheme } from "./proposal-renderer";
import type { DocLang, MatrixRow, OptionItem, PlanTheme, ProductLine, ProposalState } from "./types";

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function cleanText(val: unknown): string {
  return String(val === null || val === undefined ? "" : val).replace(/\u2014/g, " - ");
}

function xmlEsc(val: unknown): string {
  return cleanText(val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function readImageDimensions(bytes: Uint8Array, isJpeg: boolean): { width: number; height: number } | null {
  if (!bytes || bytes.length < 24) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (!isJpeg) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      const w = dv.getUint32(16, false);
      const h = dv.getUint32(20, false);
      if (w > 0 && h > 0) return { width: w, height: h };
    }
    return null;
  }
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = bytes[i + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const h = dv.getUint16(i + 5, false);
      const w = dv.getUint16(i + 7, false);
      if (w > 0 && h > 0) return { width: w, height: h };
      return null;
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
    } else {
      const segLen = dv.getUint16(i + 2, false);
      if (segLen < 2) break;
      i += 2 + segLen;
    }
  }
  return null;
}

function parseDataUrlImage(dataUrl: string) {
  if (!dataUrl || typeof dataUrl !== "string") return null;
  const parts = dataUrl.split(",");
  if (parts.length < 2) return null;
  const header = parts[0].toLowerCase();
  try {
    const bin = atob(parts[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const isJpeg =
      header.includes("image/jpeg") ||
      header.includes("image/jpg") ||
      (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8);
    const dims = readImageDimensions(bytes, isJpeg);
    return {
      bytes,
      ext: isJpeg ? "jpg" : "png",
      width: dims ? dims.width : null,
      height: dims ? dims.height : null,
    };
  } catch {
    return null;
  }
}

function hexClean(color: string | undefined, fallback: string): string {
  return String(color || fallback || "1E293B").replace(/^#/, "").toUpperCase();
}

function themeToHex(t: PlanTheme) {
  return {
    bannerBg: hexClean(t.bannerBg, "073B42"),
    bannerText: hexClean(t.bannerText, "FFFFFF"),
    featBg: hexClean(t.featBg, "0A4B54"),
    featText: hexClean(t.featText, "FFFFFF"),
    headerBg: hexClean(t.headerBg, "006D77"),
    headerText: hexClean(t.headerText, "FFFFFF"),
    recHeaderBg: hexClean(t.recHeaderBg, "053B42"),
    secBg: hexClean(t.secBg, "DDF2F4"),
    secText: hexClean(t.secText, "072B30"),
    khairatBg: hexClean(t.khairatBg, "073B42"),
    khairatText: hexClean(t.khairatText, "FFFFFF"),
    rowTint: hexClean(t.rowTint, "F4FAFB"),
    border: hexClean(t.border, "1E293B"),
    accent: hexClean(t.accent, "007C87"),
  };
}

function fmtRm(amount: unknown): string {
  if (amount === null || amount === undefined || amount === "") return "-";
  if (typeof amount === "string") {
    const trimmed = amount.trim();
    if (!trimmed) return "-";
    const cleaned = trimmed.replace(/RM/gi, "").replace(/,/g, "").trim();
    const num = Number(cleaned);
    if (!Number.isFinite(num)) return cleanText(trimmed);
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

function terminology(productLine?: ProductLine) {
  const isConv = String(productLine || "takaful").toLowerCase() === "conventional";
  if (isConv) {
    return {
      operator: "Great Eastern Life Malaysia",
      cost: "Premium",
      costBm: "Premium",
      identity: "Life Insurance Advisor representing Great Eastern Life Malaysia",
      identityBm: "Penasihat Insurans Hayat mewakili Great Eastern Life Malaysia",
      disclaimer:
        "Prepared by Jay | Life Insurance Advisor representing Great Eastern Life Malaysia. For educational and illustration summary purposes only. Actual benefits, waiting periods, exclusions, and premiums depend on individual underwriting and the official Product Disclosure Sheet (PDS) and Sales Illustration. Projected Investment-Linked (ILP) cash values are NOT guaranteed.",
      disclaimerBm:
        "Disediakan oleh Jay | Penasihat Insurans Hayat mewakili Great Eastern Life Malaysia. Untuk tujuan pendidikan dan ringkasan ilustrasi sahaja. Manfaat sebenar, tempoh menunggu, pengecualian dan premium bergantung kepada pengunderaitan individu serta Helaian Pendedahan Produk (PDS) dan Ilustrasi Jualan rasmi. Nilai tunai pelan berkaitan pelaburan (ILP) adalah TIDAK dijamin.",
    };
  }
  return {
    operator: "Great Eastern Takaful",
    cost: "Contribution",
    costBm: "Sumbangan",
    identity: "Registered Takaful Intermediary representing Great Eastern Takaful",
    identityBm: "Perunding Takaful Berdaftar mewakili Great Eastern Takaful",
    disclaimer:
      "Prepared by Jay | Registered Takaful Intermediary representing Great Eastern Takaful. For educational and illustration summary purposes only. Actual benefits, waiting periods, exclusions, and contributions depend on individual underwriting and the official Product Disclosure Sheet (PDS) and Benefit Illustration. Projected ILTP cash values are NOT guaranteed.",
    disclaimerBm:
      "Disediakan oleh Jay | Perunding Takaful Berdaftar mewakili Great Eastern Takaful. Untuk tujuan pendidikan dan ringkasan ilustrasi sahaja. Manfaat sebenar, tempoh menunggu, pengecualian dan sumbangan bergantung kepada pengunderaitan individu serta Helaian Pendedahan Produk (PDS) dan Ilustrasi Manfaat rasmi. Nilai tunai ILTP adalah TIDAK dijamin.",
  };
}

interface RunOpts {
  sz?: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
}

function pRun(text: string, opts?: RunOpts): string {
  const o = opts || {};
  const sz = o.sz || 20;
  const color = o.color || "1F2937";
  const bold = o.bold ? "<w:b/>" : "";
  const italic = o.italic ? "<w:i/>" : "";
  return `<w:r><w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI"/><w:color w:val="${color}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>${bold}${italic}</w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
}

function para(
  runsXml: string,
  opts?: { after?: number; before?: number; align?: string; fill?: string; bottomBorder?: string }
): string {
  const o = opts || {};
  const after = o.after !== undefined ? o.after : 40;
  const before = o.before !== undefined ? o.before : 0;
  const align = o.align ? `<w:jc w:val="${o.align}"/>` : "";
  const shd = o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : "";
  const pBdr = o.bottomBorder
    ? `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${o.bottomBorder}"/></w:pBdr>`
    : "";
  return `<w:p><w:pPr>${pBdr}${shd}<w:spacing w:before="${before}" w:after="${after}" w:line="230" w:lineRule="auto"/>${align}</w:pPr>${runsXml}</w:p>`;
}

function multilineParas(text: string, runOpts: RunOpts, align?: string): string {
  const lines = cleanText(text).split("\n");
  return lines
    .map((line, i) =>
      para(pRun(line, runOpts), {
        align,
        after: i === lines.length - 1 ? 6 : 12,
      })
    )
    .join("");
}

function cell(
  innerXml: string,
  opts?: {
    width?: number;
    gridSpan?: number;
    fill?: string;
    padTB?: number;
    padLR?: number;
    borderColor?: string;
    topAccent?: string;
    noBorders?: boolean;
    borderSize?: number;
    vAlign?: string;
  }
): string {
  const o = opts || {};
  const width = o.width ? `<w:tcW w:w="${o.width}" w:type="dxa"/>` : "";
  const gridSpan = o.gridSpan ? `<w:gridSpan w:val="${o.gridSpan}"/>` : "";
  const fill = o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : "";
  const padTB = o.padTB !== undefined ? o.padTB : 62;
  const padLR = o.padLR !== undefined ? o.padLR : 95;
  const bColor = o.borderColor || "1E293B";
  const bTopSize = o.topAccent ? 24 : o.noBorders ? 0 : o.borderSize || 6;
  const bTopColor = o.topAccent || bColor;
  const borderType = o.noBorders ? "none" : "single";
  const bSize = o.noBorders ? 0 : o.borderSize || 6;
  const borders = `<w:tcBorders>
    <w:top w:val="${o.topAccent ? "single" : borderType}" w:sz="${bTopSize}" w:space="0" w:color="${bTopColor}"/>
    <w:left w:val="${borderType}" w:sz="${bSize}" w:space="0" w:color="${bColor}"/>
    <w:bottom w:val="${borderType}" w:sz="${bSize}" w:space="0" w:color="${bColor}"/>
    <w:right w:val="${borderType}" w:sz="${bSize}" w:space="0" w:color="${bColor}"/>
  </w:tcBorders>`;
  const vAlign = `<w:vAlign w:val="${o.vAlign || "center"}"/>`;
  return `<w:tc><w:tcPr>${width}${gridSpan}${borders}${fill}<w:tcMar><w:top w:w="${padTB}" w:type="dxa"/><w:bottom w:w="${padTB}" w:type="dxa"/><w:left w:w="${padLR}" w:type="dxa"/><w:right w:w="${padLR}" w:type="dxa"/></w:tcMar>${vAlign}</w:tcPr>${innerXml}</w:tc>`;
}

function tableWrap(rowsXml: string, widthDxa: number, colWidths: number[], gapDxa?: number): string {
  const grid = colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join("");
  const cellSpacing = gapDxa ? `<w:tblCellSpacing w:w="${gapDxa}" w:type="dxa"/>` : "";
  return `<w:tbl><w:tblPr><w:tblW w:w="${widthDxa}" w:type="dxa"/>${cellSpacing}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rowsXml}</w:tbl>`;
}

function buildInlineDrawingXml(rId: string, docPrId: number, name: string, cxEmu: number, cyEmu: number): string {
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cxEmu}" cy="${cyEmu}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${docPrId}" name="${xmlEsc(name)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${xmlEsc(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cxEmu}" cy="${cyEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

function isGapVal(val: unknown): boolean {
  const s = String(val === null || val === undefined ? "" : val).trim();
  return !s || s === "-" || /^not\s*included$/i.test(s) || /^tidak\s*termasuk$/i.test(s) || /^no$/i.test(s) || /^none$/i.test(s);
}

function translateSection(sec: string, isBm: boolean): string {
  if (!isBm) return sec;
  const map: Record<string, string> = {
    "PLAN OVERVIEW": "RINGKASAN PELAN",
    "PROTECTION & BENEFITS": "PERLINDUNGAN & MANFAAT",
    "BENEFIT & FEATURES": "MANFAAT & CIRI-CIRI",
    "MEDICAL & HOSPITALIZATION": "PERUBATAN & HOSPITAL",
    "PROJECTED CASH VALUE @ 5% P.A. (NON-GUARANTEED)": "NILAI TUNAI DIJANGKA @ 5% SETAHUN (TIDAK DIJAMIN)",
  };
  return map[String(sec || "").trim().toUpperCase()] || sec;
}

function buildUnifiedMatrixTable(
  options: OptionItem[],
  matrixRows: MatrixRow[],
  terms: ReturnType<typeof terminology>,
  baseTheme: PlanTheme,
  isMulti: boolean,
  contentWidth: number,
  density: {
    hdrSz: number;
    priceSz: number;
    cellSz: number;
    secSz: number;
    microSz: number;
    hdrPad: number;
    cellPad: number;
    padLR: number;
  },
  lang: DocLang
): string {
  const isBm = lang === "bm";
  const theme = themeToHex(baseTheme);
  const n = Math.max(1, options.length);
  const featRatio = n === 1 ? 0.38 : n >= 4 ? 0.25 : 0.28;
  const featW = Math.round(contentWidth * featRatio);
  const optWBase = Math.floor((contentWidth - featW) / n);
  const colWidths = [featW, ...Array.from({ length: n }, () => optWBase)];
  colWidths[colWidths.length - 1] += contentWidth - colWidths.reduce((a, b) => a + b, 0);

  const featHdrCell = cell(
    [
      para(pRun(isBm ? terms.costBm : terms.cost, { sz: density.hdrSz, bold: true, color: theme.featText }), { after: 15 }),
      para(pRun(isBm ? "Perlindungan & Manfaat" : "Protection & Benefits", { sz: density.microSz, color: theme.featText }), { after: 0 }),
    ].join(""),
    { width: colWidths[0], fill: theme.featBg, borderColor: theme.border, borderSize: 6, padTB: density.hdrPad, padLR: density.padLR }
  );

  const optHdrCells = options.map((opt, idx) => {
    const isRec = Boolean(opt.recommended);
    const colTheme = themeToHex(resolveOptionTheme(opt, baseTheme, isMulti));
    const hdrFill = isMulti ? colTheme.bannerBg : isRec ? theme.recHeaderBg : theme.headerBg;
    const hdrColor = isMulti ? colTheme.bannerText : theme.headerText;
    const lbl = cleanText(opt.label || `${isBm ? "Pilihan" : "Option"} ${idx + 1}`);
    const planLine =
      isMulti && opt.plan_name
        ? para(pRun(opt.plan_name.toUpperCase(), { sz: density.microSz - 2, bold: true, color: hdrColor }), { align: "center", after: 6 })
        : "";
    const badgeLine = isRec
      ? para(pRun(isBm ? "* CADANGAN TERBAIK *" : "* RECOMMENDED *", { sz: density.microSz - 2, bold: true, color: hdrColor === "111827" ? "111827" : "FDE047" }), { align: "center", after: 8 })
      : "";
    return cell(
      [
        planLine,
        badgeLine,
        para(pRun(lbl, { sz: density.hdrSz, bold: true, color: hdrColor }), { align: "center", after: 12 }),
        para(
          pRun(fmtRm(opt.monthly_myr), { sz: density.priceSz, bold: true, color: hdrColor }) +
            pRun(isBm ? "/bln" : "/mo", { sz: density.microSz, bold: true, color: hdrColor }),
          { align: "center", after: 8 }
        ),
        para(pRun(`${fmtRm(opt.annual_myr)}${isBm ? "/thn" : "/yr"}`, { sz: density.microSz, bold: true, color: hdrColor }), { align: "center", after: 0 }),
      ].join(""),
      {
        width: colWidths[idx + 1],
        fill: hdrFill,
        borderColor: theme.border,
        borderSize: 6,
        topAccent: isRec ? "D97706" : theme.border,
        padTB: density.hdrPad,
        padLR: density.padLR,
      }
    );
  });

  const rowsXml = [`<w:tr>${featHdrCell}${optHdrCells.join("")}</w:tr>`];
  const totalCols = colWidths.length;
  let lastSection: string | null = null;

  matrixRows.forEach((row) => {
    const sec = translateSection(cleanText(row.section || "Protection & Benefits").trim(), isBm);
    if (sec !== lastSection) {
      lastSection = sec;
      rowsXml.push(
        `<w:tr>${cell(para(pRun(sec.toUpperCase(), { sz: density.secSz, bold: true, color: theme.secText }), { after: 6 }), {
          width: contentWidth,
          gridSpan: totalCols,
          fill: theme.secBg,
          borderColor: theme.border,
          borderSize: 6,
          padTB: 44,
          padLR: density.padLR,
        })}</w:tr>`
      );
    }

    const lblStr = String(row.label || "");
    const isKhairat = /khairat|compassionate/i.test(lblStr);
    const autoMergeEligible =
      /khairat|compassionate|deductible|outpatient|early\s+enhancer|investment\s+booster/i.test(lblStr);

    const labelCell = cell(
      multilineParas(row.label || (isBm ? "Manfaat" : "Benefit"), {
        sz: density.cellSz,
        bold: true,
        color: isKhairat ? theme.khairatText : theme.featText,
      }),
      {
        width: colWidths[0],
        fill: isKhairat ? theme.khairatBg : theme.featBg,
        borderColor: theme.border,
        borderSize: 6,
        padTB: density.cellPad,
        padLR: density.padLR,
      }
    );

    const rowVals = options.map((_, i) => String((row.values && row.values[i]) || "").trim());
    const canMerge =
      options.length > 1 &&
      (autoMergeEligible || row.merge_same) &&
      rowVals[0] &&
      !isGapVal(rowVals[0]) &&
      rowVals.every((v) => v.toLowerCase().replace(/\s+/g, " ") === rowVals[0].toLowerCase().replace(/\s+/g, " "));

    if (canMerge) {
      const mergedFill = isKhairat ? theme.khairatBg : theme.rowTint;
      const mergedColor = isKhairat ? theme.khairatText : "0A0A0A";
      const mergedCell = cell(
        multilineParas(rowVals[0], { sz: density.cellSz, bold: true, color: mergedColor }, "center"),
        {
          width: contentWidth - colWidths[0],
          gridSpan: n,
          fill: mergedFill,
          borderColor: theme.border,
          borderSize: 6,
          padTB: density.cellPad,
          padLR: density.padLR,
        }
      );
      rowsXml.push(`<w:tr>${labelCell}${mergedCell}</w:tr>`);
      return;
    }

    const valCells = options.map((opt, idx) => {
      const isRec = Boolean(opt.recommended);
      const raw = Array.isArray(row.values) ? row.values[idx] : "";
      const rawTrim = String(raw === null || raw === undefined ? "" : raw).trim();
      const fill = isKhairat ? theme.khairatBg : isRec ? theme.rowTint : "FFFFFF";
      const baseColor = isKhairat ? theme.khairatText : "0A0A0A";
      let contentXml: string;
      if (/^n\/?a$/i.test(rawTrim) || /^tidak\s*berkenaan$/i.test(rawTrim)) {
        contentXml = para(pRun(isBm ? "Tidak Berkenaan" : "N/A", { sz: density.cellSz - 2, italic: true, color: "64748B" }), { align: "center", after: 6 });
      } else if (isGapVal(rawTrim)) {
        contentXml = para(pRun(isBm ? "Tidak Termasuk" : "Not Included", { sz: density.cellSz - 2, italic: true, color: "64748B" }), { align: "center", after: 6 });
      } else if (/^(included|yes|true|termasuk|\u2713)$/i.test(rawTrim)) {
        contentXml = para(pRun(isBm ? "\u2713 Termasuk" : "\u2713 Included", { sz: density.cellSz, bold: true, color: isKhairat ? theme.khairatText : "0F172A" }), { align: "center", after: 6 });
      } else {
        contentXml = multilineParas(rawTrim, { sz: density.cellSz, bold: true, color: baseColor }, "center");
      }
      return cell(contentXml, {
        width: colWidths[idx + 1],
        fill,
        borderColor: theme.border,
        borderSize: 6,
        padTB: density.cellPad,
        padLR: density.padLR,
      });
    });

    rowsXml.push(`<w:tr>${labelCell}${valCells.join("")}</w:tr>`);
  });

  return tableWrap(rowsXml.join(""), contentWidth, colWidths, 0);
}

function resolveBrandAssets(state: ProposalState) {
  const show = state.show_branding !== false;
  if (!show) {
    return {
      hasGe: false,
      hasIl: false,
      geBytes: null as Uint8Array | null,
      ilBytes: null as Uint8Array | null,
      geExt: "png",
      ilExt: "png",
      geW: 834,
      geH: 176,
      ilW: 955,
      ilH: 206,
      phone: "",
      address: "",
    };
  }
  const geData = state.custom_ge_logo || JPOS_BRAND_ASSETS.greatEasternPng || "";
  const ilData = state.custom_il_logo || JPOS_BRAND_ASSETS.iconLegacyPng || "";
  const geImg = parseDataUrlImage(geData);
  const ilImg = parseDataUrlImage(ilData);
  return {
    hasGe: Boolean(geImg && geImg.bytes && geImg.bytes.length > 0),
    hasIl: Boolean(ilImg && ilImg.bytes && ilImg.bytes.length > 0),
    geBytes: geImg ? geImg.bytes : null,
    ilBytes: ilImg ? ilImg.bytes : null,
    geExt: geImg ? geImg.ext : "png",
    ilExt: ilImg ? ilImg.ext : "png",
    geW: (geImg && geImg.width) || JPOS_BRAND_ASSETS.greatEasternW || 834,
    geH: (geImg && geImg.height) || JPOS_BRAND_ASSETS.greatEasternH || 176,
    ilW: (ilImg && ilImg.width) || JPOS_BRAND_ASSETS.iconLegacyW || 955,
    ilH: (ilImg && ilImg.height) || JPOS_BRAND_ASSETS.iconLegacyH || 206,
    phone: state.agency_phone || JPOS_BRAND_ASSETS.defaultAgencyPhone,
    address: state.agency_address || JPOS_BRAND_ASSETS.defaultAgencyAddress,
  };
}

function buildPillarsTable(contentWidth: number): string {
  const pillars = [
    { label: "Wealth Distribution Hibah", fill: "DCFCE7", border: "15803D" },
    { label: "Business Insurance", fill: "DBEAFE", border: "1D4ED8" },
    { label: "Savings & Investment", fill: "FEF3C7", border: "B45309" },
    { label: "Retirement Planning", fill: "E5E7EB", border: "374151" },
    { label: "Debt Cancellation", fill: "FFEDD5", border: "C2410C" },
    { label: "Child Education", fill: "E0E7FF", border: "4338CA" },
  ];
  const colW = Math.floor(contentWidth / pillars.length);
  const colWidths = pillars.map(() => colW);
  colWidths[colWidths.length - 1] += contentWidth - colW * pillars.length;
  const cells = pillars
    .map((p, idx) =>
      cell(
        para(pRun(p.label.toUpperCase(), { sz: 13, bold: true, color: "0F172A" }), { align: "center", after: 0 }),
        { width: colWidths[idx], fill: p.fill, borderColor: p.border, borderSize: 8, padTB: 45, padLR: 45 }
      )
    )
    .join("");
  return tableWrap(`<w:tr>${cells}</w:tr>`, contentWidth, colWidths, 40);
}

function formatSmokerText(raw: string, isBm: boolean): string {
  const s = String(raw || "").trim();
  if (!s) return isBm ? "Perokok: N/A" : "Smoker: N/A";
  if (/^(?:yes|smoker|ya|perokok|true)$/i.test(s)) return isBm ? "Perokok" : "Smoker";
  if (/^(?:no|non[-\s]?smoker|tidak|bukan\s*perokok|false)$/i.test(s)) return isBm ? "Bukan Perokok" : "Non-Smoker";
  return s;
}

function buildDocumentXml(state: ProposalState, brand: ReturnType<typeof resolveBrandAssets>): string {
  const isLandscape = state.orientation === "landscape";
  const lang: DocLang = String(state.doc_lang || "en").toLowerCase() === "bm" ? "bm" : "en";
  const isBm = lang === "bm";
  const terms = terminology(state.product_line);
  const isMulti = isMultiPlanState(state);
  const baseTheme = resolvePlanTheme(state);
  const theme = themeToHex(baseTheme);

  const pgW = isLandscape ? 16838 : 11906;
  const pgH = isLandscape ? 11906 : 16838;
  const margin = isLandscape ? 480 : 500;
  const contentWidth = pgW - margin * 2;

  const rawOptions = Array.isArray(state.options) ? state.options.slice(0, 5) : [];
  const visiblePairs = rawOptions
    .map((opt, origIdx) => ({ opt, origIdx }))
    .filter((p) => !p.opt.hidden);
  const activePairs = visiblePairs.length > 0 ? visiblePairs : rawOptions.map((opt, origIdx) => ({ opt, origIdx }));
  const options = activePairs.map((p) => p.opt);
  const rawMatrixRows: MatrixRow[] = Array.isArray(state.matrix_rows)
    ? state.matrix_rows
    : [{ section: "Protection & Benefits", label: isBm ? "Perlindungan Asas" : "Basic Protection", values: rawOptions.map((o) => fmtRm(o.sum_covered_myr)) }];
  const matrixRows: MatrixRow[] = rawMatrixRows.map((row) => ({
    ...row,
    values: activePairs.map((p) => (Array.isArray(row.values) ? row.values[p.origIdx] ?? "" : "")),
  }));

  const customFields = (state.custom_fields || []).filter((f) => f && (f.label || f.value));
  const manyCols = options.length >= 4;

  const density = {
    titleSz: isLandscape ? 28 : 26,
    hdrSz: manyCols ? 17 : 19,
    priceSz: manyCols ? 21 : 26,
    cellSz: manyCols ? 16 : 19,
    secSz: manyCols ? 16 : 18,
    microSz: manyCols ? 14 : 16,
    footerSz: 14,
    hdrPad: manyCols ? 55 : 70,
    cellPad: manyCols ? 42 : 55,
    padLR: manyCols ? 60 : 90,
  };

  const profileParts = [
    state.client_name || "-",
    state.age ? `ANB: ${state.age} ${isBm ? "Tahun" : "Yrs"}` : "ANB: N/A",
    state.gender || "",
    formatSmokerText(state.smoker, isBm),
    state.occupation_class || "",
  ].filter(Boolean);

  const metaParts = [
    state.payment_term ? `${isBm ? "Bayaran" : "Pay Mode"}: ${state.payment_term}` : "",
    state.illustration_date ? `${isBm ? "Tarikh" : "Date"}: ${state.illustration_date}` : "",
  ].filter(Boolean);

  let brandHeaderXml = "";
  if (brand.hasGe || brand.hasIl) {
    const geW = Math.round(contentWidth * 0.28);
    const ilW = Math.round(contentWidth * 0.42);
    const infoW = contentWidth - geW - ilW;

    const geCx = 1950000;
    const geCy = Math.round(geCx * ((brand.geH || 176) / (brand.geW || 834)));
    const ilAspect = (brand.ilW || 955) / (brand.ilH || 206);
    const ilCx = ilAspect > 2.2 ? 2750000 : Math.round(720000 * ilAspect);
    const ilCy = Math.round(ilCx / ilAspect);

    const geInner = brand.hasGe
      ? para(buildInlineDrawingXml("rIdImgGE", 101, "GreatEasternLogo", geCx, geCy), { after: 0 })
      : para(pRun(terms.operator, { sz: 18, bold: true, color: "0F172A" }), { after: 0 });
    const ilInner = brand.hasIl
      ? para(buildInlineDrawingXml("rIdImgIL", 102, "IconLegacyLogo", ilCx, ilCy), { align: "center", after: 0 })
      : para(pRun("Icon Legacy", { sz: 22, bold: true, color: "007C87" }), { align: "center", after: 0 });
    const infoInner = [
      para(pRun(`Tel: ${brand.phone}`, { sz: 16, bold: true, color: "0F172A" }), { align: "right", after: 8 }),
      para(pRun(brand.address, { sz: 14, color: "334155" }), { align: "right", after: 0 }),
    ].join("");

    brandHeaderXml = tableWrap(
      `<w:tr>
        ${cell(geInner, { width: geW, noBorders: true, padTB: 10, padLR: 0 })}
        ${cell(ilInner, { width: ilW, noBorders: true, padTB: 10, padLR: 20 })}
        ${cell(infoInner, { width: infoW, noBorders: true, padTB: 10, padLR: 0 })}
      </w:tr>`,
      contentWidth,
      [geW, ilW, infoW],
      0
    );
  }

  const clientLineXml = para(
    pRun(profileParts.join("   |   "), { sz: 17, bold: true, color: "0F172A" }) +
      (metaParts.length ? pRun(`     (${metaParts.join(" | ")})`, { sz: 15, color: "334155" }) : ""),
    { align: "center", before: 30, after: 35 }
  );

  const planHeadline = (
    isMulti
      ? isBm
        ? "PERBANDINGAN PELBAGAI PELAN TAKAFUL"
        : "MULTI-PLAN TAKAFUL COMPARISON"
      : `${state.plan_name || (isBm ? "Perlindungan Peribadi" : "Personal Protection")} - ${isBm ? "PERBANDINGAN PELAN" : "SIDE-BY-SIDE COMPARISON"}`
  ).toUpperCase();

  const bannerTable = tableWrap(
    `<w:tr>${cell(
      para(pRun(planHeadline, { sz: density.titleSz, bold: true, color: theme.bannerText }), { align: "center", after: 6 }) +
        para(pRun(`ICON LEGACY  |  ${terms.operator.toUpperCase()}`, { sz: 14, bold: true, color: theme.bannerText }), { align: "center", after: 0 }),
      { width: contentWidth, fill: theme.bannerBg, borderColor: theme.border, borderSize: 8, padTB: 70, padLR: 120 }
    )}</w:tr>`,
    contentWidth,
    [contentWidth],
    0
  );

  const matrixXml =
    options.length > 0
      ? buildUnifiedMatrixTable(options, matrixRows, terms, baseTheme, isMulti, contentWidth, density, lang)
      : "";

  let extraXml = "";
  if (customFields.length > 0) {
    const cfText = customFields.map((f) => `${f.label}: ${f.value}`).join("   |   ");
    extraXml += para(pRun(`${isBm ? "Nota Penting" : "Key Notes"}: ${cfText}`, { sz: density.microSz, color: "1E293B" }), { before: 60, after: 20 });
  }
  const bannerText = isBm ? state.campaign_banner_bm || state.campaign_banner : state.campaign_banner;
  if (bannerText) {
    extraXml +=
      para("", { before: 35, after: 0 }) +
      tableWrap(
        `<w:tr>${cell(
          para(pRun(isBm ? "Info Kempen: " : "Campaign Highlight: ", { sz: density.microSz, bold: true, color: theme.bannerText }) + pRun(bannerText, { sz: density.microSz, color: theme.bannerText }), { after: 5 }),
          { width: contentWidth, fill: theme.bannerBg, borderColor: theme.border, borderSize: 6, padTB: 55, padLR: 110 }
        )}</w:tr>`,
        contentWidth,
        [contentWidth],
        0
      );
  }
  const advisorName = (state.advisor_name || "Jay").trim() || "Jay";
  if (state.advisor_note) {
    extraXml +=
      para("", { before: 35, after: 0 }) +
      tableWrap(
        `<w:tr>${cell(
          para(pRun(isBm ? `Pandangan ${advisorName}: ` : `${advisorName}'s Takeaway: `, { sz: density.microSz, bold: true, color: "92400E" }) + pRun(state.advisor_note, { sz: density.microSz, color: "0F172A" }), { after: 5 }),
          { width: contentWidth, fill: "FFFBEB", borderColor: "B45309", borderSize: 6, padTB: 50, padLR: 110 }
        )}</w:tr>`,
        contentWidth,
        [contentWidth],
        0
      );
  }

  const pillarsXml = state.show_pillars !== false ? para("", { before: 45, after: 0 }) + buildPillarsTable(contentWidth) : "";

  const disclaimerText = (isBm ? terms.disclaimerBm : terms.disclaimer).replace(/^(Prepared by|Disediakan oleh) Jay\b/, `$1 ${advisorName}`);
  const footerXml =
    para(pRun(`${advisorName} | ${isBm ? terms.identityBm : terms.identity}`, { sz: density.footerSz, bold: true, color: "0F172A" }), { before: 55, after: 10, bottomBorder: "334155" }) +
    para(pRun(disclaimerText, { sz: density.footerSz - 1, color: "334155" }), { after: 0 });

  const orientAttr = isLandscape ? ` w:orient="landscape"` : "";

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    ${brandHeaderXml}
    ${clientLineXml}
    ${bannerTable}
    ${matrixXml}
    ${extraXml}
    ${pillarsXml}
    ${footerXml}
    <w:sectPr>
      <w:pgSz w:w="${pgW}" w:h="${pgH}"${orientAttr}/>
      <w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="300" w:footer="300" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
}

function buildZipStore(entries: Array<{ name: string; content: string | Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = typeof entry.content === "string" ? encoder.encode(entry.content) : entry.content;
    const crc = crc32(dataBytes);
    const size = dataBytes.length;

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    localHeader.set(nameBytes, 30);

    localChunks.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralChunks.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  let centralSize = 0;
  for (const c of centralChunks) centralSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let pos = 0;
  for (const ch of localChunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  for (const ch of centralChunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  out.set(eocd, pos);
  return out;
}

export function buildDocxUint8Array(state: ProposalState): Uint8Array {
  const brand = resolveBrandAssets(state);

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelItems = [
    `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
  ];
  if (brand.hasGe) {
    docRelItems.push(`<Relationship Id="rIdImgGE" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/ge-logo.${brand.geExt}"/>`);
  }
  if (brand.hasIl) {
    docRelItems.push(`<Relationship Id="rIdImgIL" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/il-logo.${brand.ilExt}"/>`);
  }
  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${docRelItems.join("")}</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI"/>
        <w:sz w:val="20"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
</w:styles>`;

  const docXml = buildDocumentXml(state, brand);

  const zipEntries: Array<{ name: string; content: string | Uint8Array }> = [
    { name: "[Content_Types].xml", content: contentTypes },
    { name: "_rels/.rels", content: rootRels },
    { name: "word/_rels/document.xml.rels", content: docRels },
    { name: "word/styles.xml", content: stylesXml },
    { name: "word/document.xml", content: docXml },
  ];
  if (brand.hasGe && brand.geBytes) {
    zipEntries.push({ name: `word/media/ge-logo.${brand.geExt}`, content: brand.geBytes });
  }
  if (brand.hasIl && brand.ilBytes) {
    zipEntries.push({ name: `word/media/il-logo.${brand.ilExt}`, content: brand.ilBytes });
  }

  return buildZipStore(zipEntries);
}

export function downloadDocx(state: ProposalState): void {
  const bytes = buildDocxUint8Array(state);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  const slug = `${state.client_name || "client"}-${state.plan_name || "proposal"}-${state.orientation || "portrait"}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
