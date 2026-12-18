(function (global) {
  "use strict";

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

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function cleanText(val) {
    return String(val === null || val === undefined ? "" : val).replace(/\u2014/g, " - ");
  }

  function xmlEsc(val) {
    return cleanText(val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }

  function dataUrlToUint8Array(dataUrl) {
    if (!dataUrl || typeof dataUrl !== "string") return null;
    const parts = dataUrl.split(",");
    if (parts.length < 2) return null;
    try {
      const bin = atob(parts[1]);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i);
      }
      return out;
    } catch (_err) {
      return null;
    }
  }

  function fmtRm(amount) {
    if (amount === null || amount === undefined || amount === "") return "-";
    if (typeof amount === "string") {
      const trimmed = amount.trim();
      if (!trimmed) return "-";
      const cleaned = trimmed.replace(/RM/gi, "").replace(/,/g, "").trim();
      const num = Number(cleaned);
      if (!Number.isFinite(num)) return cleanText(trimmed);
      return Number.isInteger(num) ? `RM${num.toLocaleString("en-MY")}` : `RM${num.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    const num = Number(amount);
    if (!Number.isFinite(num)) return "-";
    return Number.isInteger(num) ? `RM${num.toLocaleString("en-MY")}` : `RM${num.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function terminology(productLine) {
    const isConv = String(productLine || "takaful").toLowerCase() === "conventional";
    if (isConv) {
      return {
        operator: "Great Eastern Life Malaysia",
        category: "Personal Life Insurance",
        cost: "Premium",
        costBm: "Premium",
        doc: "Policy",
        cover: "Sum Assured",
        planKind: "ILP",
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
      category: "Personal Takaful",
      cost: "Contribution",
      costBm: "Sumbangan",
      doc: "Certificate",
      cover: "Sum Covered",
      planKind: "ILTP",
      identity: "Registered Takaful Intermediary representing Great Eastern Takaful",
      identityBm: "Perunding Takaful Berdaftar mewakili Great Eastern Takaful",
      disclaimer:
        "Prepared by Jay | Registered Takaful Intermediary representing Great Eastern Takaful. For educational and illustration summary purposes only. Actual benefits, waiting periods, exclusions, and contributions depend on individual underwriting and the official Product Disclosure Sheet (PDS) and Benefit Illustration. Projected ILTP cash values are NOT guaranteed.",
      disclaimerBm:
        "Disediakan oleh Jay | Perunding Takaful Berdaftar mewakili Great Eastern Takaful. Untuk tujuan pendidikan dan ringkasan ilustrasi sahaja. Manfaat sebenar, tempoh menunggu, pengecualian dan sumbangan bergantung kepada pengunderaitan individu serta Helaian Pendedahan Produk (PDS) dan Ilustrasi Manfaat rasmi. Nilai tunai ILTP adalah TIDAK dijamin.",
    };
  }

  function pRun(text, opts) {
    const o = opts || {};
    const sz = o.sz || 20;
    const color = o.color || "1F2937";
    const bold = o.bold ? "<w:b/>" : "";
    const italic = o.italic ? "<w:i/>" : "";
    return `<w:r><w:rPr><w:rFonts w:ascii="Segoe UI" w:hAnsi="Segoe UI" w:cs="Segoe UI"/><w:color w:val="${color}"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>${bold}${italic}</w:rPr><w:t xml:space="preserve">${xmlEsc(text)}</w:t></w:r>`;
  }

  function para(runsXml, opts) {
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

  function cell(innerXml, opts) {
    const o = opts || {};
    const width = o.width ? `<w:tcW w:w="${o.width}" w:type="dxa"/>` : "";
    const gridSpan = o.gridSpan ? `<w:gridSpan w:val="${o.gridSpan}"/>` : "";
    const fill = o.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.fill}"/>` : "";
    const padTB = o.padTB !== undefined ? o.padTB : 62;
    const padLR = o.padLR !== undefined ? o.padLR : 95;
    const bColor = o.borderColor || "D2E3E8";
    const bTopSize = o.topAccent ? 24 : o.noBorders ? 0 : 4;
    const bTopColor = o.topAccent || bColor;
    const borderType = o.noBorders ? "none" : "single";
    const bSize = o.noBorders ? 0 : o.borderSize || 4;
    const borders = `<w:tcBorders>
      <w:top w:val="${o.topAccent ? "single" : borderType}" w:sz="${bTopSize}" w:space="0" w:color="${bTopColor}"/>
      <w:left w:val="${borderType}" w:sz="${bSize}" w:space="0" w:color="${bColor}"/>
      <w:bottom w:val="${borderType}" w:sz="${bSize}" w:space="0" w:color="${bColor}"/>
      <w:right w:val="${borderType}" w:sz="${bSize}" w:space="0" w:color="${bColor}"/>
    </w:tcBorders>`;
    const vAlign = `<w:vAlign w:val="${o.vAlign || "center"}"/>`;
    return `<w:tc><w:tcPr>${width}${gridSpan}${borders}${fill}<w:tcMar><w:top w:w="${padTB}" w:type="dxa"/><w:bottom w:w="${padTB}" w:type="dxa"/><w:left w:w="${padLR}" w:type="dxa"/><w:right w:w="${padLR}" w:type="dxa"/></w:tcMar>${vAlign}</w:tcPr>${innerXml}</w:tc>`;
  }

  function tableWrap(rowsXml, widthDxa, colWidths, gapDxa) {
    const grid = colWidths.map((w) => `<w:gridCol w:w="${w}"/>`).join("");
    const cellSpacing = gapDxa ? `<w:tblCellSpacing w:w="${gapDxa}" w:type="dxa"/>` : "";
    return `<w:tbl><w:tblPr><w:tblW w:w="${widthDxa}" w:type="dxa"/>${cellSpacing}<w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rowsXml}</w:tbl>`;
  }

  function buildInlineDrawingXml(rId, docPrId, name, cxEmu, cyEmu) {
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cxEmu}" cy="${cyEmu}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${docPrId}" name="${xmlEsc(name)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="${xmlEsc(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cxEmu}" cy="${cyEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  function isGapVal(val) {
    const s = String(val === null || val === undefined ? "" : val).trim();
    return !s || s === "-" || /^not\s*included$/i.test(s) || /^tidak\s*termasuk$/i.test(s) || /^no$/i.test(s) || /^none$/i.test(s);
  }

  function translateSection(sec, isBm) {
    if (!isBm) return sec;
    const map = {
      "PLAN OVERVIEW": "RINGKASAN PELAN",
      "PROTECTION & BENEFITS": "PERLINDUNGAN & MANFAAT",
      "MEDICAL & HOSPITALIZATION": "PERUBATAN & HOSPITAL",
      "PROJECTED CASH VALUE @ 5% P.A. (NON-GUARANTEED)": "NILAI TUNAI DIJANGKA @ 5% SETAHUN (TIDAK DIJAMIN)",
    };
    return map[String(sec || "").trim().toUpperCase()] || sec;
  }

  function buildUnifiedMatrixTable(options, matrixRows, terms, contentWidth, density, lang) {
    const isBm = String(lang || "en").toLowerCase() === "bm";
    const n = Math.max(1, options.length);
    const featW = Math.round(contentWidth * (n >= 4 ? 0.25 : 0.28));
    const optWBase = Math.floor((contentWidth - featW) / n);
    const colWidths = [featW, ...Array.from({ length: n }, () => optWBase)];
    const diff = contentWidth - colWidths.reduce((a, b) => a + b, 0);
    colWidths[colWidths.length - 1] += diff;

    const featHdrCell = cell(
      [
        para(pRun(isBm ? "Perlindungan & Manfaat" : "Protection & Benefits", { sz: density.hdrSz, bold: true, color: "FFFFFF" }), { after: 15 }),
        para(pRun(isBm ? `Perbandingan ${terms.costBm}` : `${terms.cost} Comparison`, { sz: density.microSz, color: "B8E4E8" }), { after: 0 }),
      ].join(""),
      { width: colWidths[0], fill: "073B42", borderColor: "073B42", padTB: density.hdrPad, padLR: density.padLR }
    );

    const optHdrCells = options.map((opt, idx) => {
      const isRec = Boolean(opt.recommended);
      const lbl = cleanText(opt.label || `${isBm ? "Pilihan" : "Option"} ${idx + 1}`);
      const badgeLine = isRec
        ? para(pRun(isBm ? "CADANGAN TERBAIK" : "RECOMMENDED", { sz: density.microSz - 1, bold: true, color: "D9820B" }), { align: "center", after: 10 })
        : "";
      return cell(
        [
          badgeLine,
          para(pRun(lbl, { sz: density.hdrSz, bold: true, color: isRec ? "073B42" : "082026" }), { align: "center", after: 15 }),
          para(
            pRun(fmtRm(opt.monthly_myr), { sz: density.priceSz, bold: true, color: isRec ? "007C87" : "073B42" }) +
              pRun(isBm ? "/bln" : "/mo", { sz: density.microSz, color: "52737D" }),
            { align: "center", after: 10 }
          ),
          para(pRun(`${fmtRm(opt.annual_myr)} ${isBm ? "/ thn" : "/ yr"}`, { sz: density.microSz, color: "52737D" }), { align: "center", after: 0 }),
        ].join(""),
        {
          width: colWidths[idx + 1],
          fill: isRec ? "EAF7F8" : "F4F9FA",
          borderColor: isRec ? "008E98" : "D2E3E8",
          topAccent: isRec ? "D9820B" : "073B42",
          padTB: density.hdrPad,
          padLR: density.padLR,
        }
      );
    });

    const rowsXml = [`<w:tr>${featHdrCell}${optHdrCells.join("")}</w:tr>`];
    const totalCols = colWidths.length;
    let lastSection = null;

    matrixRows.forEach((row) => {
      const sec = translateSection(cleanText(row.section || "Protection & Benefits").trim(), isBm);
      if (sec !== lastSection) {
        lastSection = sec;
        rowsXml.push(
          `<w:tr>${cell(para(pRun(sec.toUpperCase(), { sz: density.secSz, bold: true, color: "073B42" }), { after: 8 }), {
            width: contentWidth,
            gridSpan: totalCols,
            fill: "E6F4F6",
            borderColor: "C5E0E5",
            padTB: 48,
            padLR: density.padLR,
          })}</w:tr>`
        );
      }

      const labelCell = cell(
        para(pRun(cleanText(row.label || (isBm ? "Manfaat" : "Benefit")), { sz: density.cellSz, bold: true, color: "082026" }), { after: 8 }),
        { width: colWidths[0], fill: "FFFFFF", borderColor: "DCE8EC", padTB: density.cellPad, padLR: density.padLR }
      );

      // Merge identical cells across columns for Khairat Kematian / Compassionate
      const isKhairat = /khairat|compassionate|death\s*benefit/i.test(String(row.label || ""));
      const rowVals = options.map((_, i) => String((row.values && row.values[i]) || "").trim());
      const canMerge =
        options.length > 1 &&
        (isKhairat || row.merge_same) &&
        rowVals[0] &&
        !isGapVal(rowVals[0]) &&
        rowVals.every((v) => v.toLowerCase().replace(/\s+/g, " ") === rowVals[0].toLowerCase().replace(/\s+/g, " "));

      if (canMerge) {
        const mergedCell = cell(
          para(pRun(cleanText(rowVals[0]), { sz: density.cellSz, bold: true, color: "073B42" }), { align: "center", after: 8 }),
          {
            width: contentWidth - colWidths[0],
            gridSpan: n,
            fill: "F8FCFD",
            borderColor: "DCE8EC",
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
        const fill = isRec ? "F2FAFB" : "FFFFFF";
        let runXml;
        if (/^n\/?a$/i.test(rawTrim) || /^tidak\s*berkenaan$/i.test(rawTrim)) {
          runXml = pRun(isBm ? "Tidak Berkenaan" : "N/A", { sz: density.cellSz - 2, italic: true, color: "94A3B8" });
        } else if (isGapVal(rawTrim)) {
          runXml = pRun(isBm ? "Tidak Termasuk" : "Not Included", { sz: density.cellSz - 2, italic: true, color: "94A3B8" });
        } else if (/^(included|yes|true|termasuk|\u2713)$/i.test(rawTrim)) {
          runXml = pRun(isBm ? "Termasuk" : "Included", { sz: density.cellSz, bold: true, color: "007C87" });
        } else {
          runXml = pRun(cleanText(rawTrim), { sz: density.cellSz, bold: isRec, color: isRec ? "073B42" : "1F2937" });
        }
        return cell(para(runXml, { align: "center", after: 8 }), {
          width: colWidths[idx + 1],
          fill,
          borderColor: isRec ? "B8E0E4" : "DCE8EC",
          padTB: density.cellPad,
          padLR: density.padLR,
        });
      });

      rowsXml.push(`<w:tr>${labelCell}${valCells.join("")}</w:tr>`);
    });

    return tableWrap(rowsXml.join(""), contentWidth, colWidths, 0);
  }

  function resolveBrandAssets(state) {
    const assets = global.JposBrandAssets || {};
    const show = state.show_branding !== false;
    if (!show) return { hasGe: false, hasIl: false, geBytes: null, ilBytes: null, geW: 834, geH: 176, ilW: 360, ilH: 324 };
    const geData = state.custom_ge_logo || assets.greatEasternPng || "";
    const ilData = state.custom_il_logo || assets.iconLegacyPng || "";
    const geBytes = dataUrlToUint8Array(geData);
    const ilBytes = dataUrlToUint8Array(ilData);
    return {
      hasGe: Boolean(geBytes && geBytes.length > 0),
      hasIl: Boolean(ilBytes && ilBytes.length > 0),
      geBytes,
      ilBytes,
      geW: Number(assets.greatEasternW) || 834,
      geH: Number(assets.greatEasternH) || 176,
      ilW: Number(assets.iconLegacyW) || 360,
      ilH: Number(assets.iconLegacyH) || 324,
      phone: state.agency_phone || assets.defaultAgencyPhone || "03-41419960 / 9961",
      address: state.agency_address || assets.defaultAgencyAddress || "L08-10, Wangsa 118, Jalan Wangsa Delima, Wangsa Maju, 53300 Kuala Lumpur",
    };
  }

  function buildDocumentXml(state, brand) {
    const orientation = state.orientation === "landscape" ? "landscape" : "portrait";
    const isLandscape = orientation === "landscape";
    const lang = String(state.doc_lang || "en").toLowerCase() === "bm" ? "bm" : "en";
    const isBm = lang === "bm";
    const terms = terminology(state.product_line);

    const pgW = isLandscape ? 16838 : 11906;
    const pgH = isLandscape ? 11906 : 16838;
    const margin = isLandscape ? 500 : 540;
    const contentWidth = pgW - margin * 2;

    const options = Array.isArray(state.options) ? state.options.slice(0, 5) : [];
    const matrixRows = Array.isArray(state.matrix_rows) && state.matrix_rows.length > 0
      ? state.matrix_rows
      : [{ section: "Protection & Benefits", label: isBm ? "Perlindungan Asas" : "Basic Protection", values: options.map((o) => fmtRm(o.sum_covered_myr)) }];

    const customFields = (state.custom_fields || []).filter((f) => f && (f.label || f.value));
    const manyCols = options.length >= 4;

    const density = {
      titleSz: isLandscape ? 34 : 32,
      hdrSz: manyCols ? 18 : 20,
      priceSz: manyCols ? 22 : 28,
      cellSz: manyCols ? 17 : 20,
      secSz: manyCols ? 16 : 18,
      microSz: manyCols ? 14 : 16,
      footerSz: 15,
      hdrPad: manyCols ? 65 : 80,
      cellPad: manyCols ? 46 : 62,
      padLR: manyCols ? 65 : 95,
    };

    const isSmoker = /yes|smoker|ya|perokok|true/i.test(String(state.smoker || "No"));
    const profileParts = [
      state.age ? `ANB ${state.age}` : "",
      state.gender || "",
      isSmoker ? (isBm ? "Perokok" : "Smoker") : (isBm ? "Bukan Perokok" : "Non-Smoker"),
      state.occupation_class || "",
    ].filter(Boolean);

    const termParts = [
      state.payment_term ? `${isBm ? "Bayaran" : "Pay Mode"}: ${state.payment_term}` : "",
      state.coverage_term ? `${isBm ? "Tempoh" : "Term"}: ${state.coverage_term}` : "",
      state.illustration_date ? `${isBm ? "Tarikh" : "Date"}: ${state.illustration_date}` : "",
    ].filter(Boolean);

    // Optional Print Brand Letterhead Row (Great Eastern + Centered Icon Legacy Lockup + Agency Office Details)
    let brandHeaderXml = "";
    if (brand.hasGe || brand.hasIl) {
      const geW = Math.round(contentWidth * 0.34);
      const ilW = Math.round(contentWidth * 0.34);
      const infoW = contentWidth - geW - ilW;

      const geCx = 2050000;
      const geCy = Math.round(geCx * ((brand.geH || 176) / (brand.geW || 834)));
      const ilAspect = (brand.ilW || 955) / (brand.ilH || 206);
      const ilCx = ilAspect > 2.2 ? 2150000 : Math.round(620000 * ilAspect);
      const ilCy = Math.round(ilCx / ilAspect);

      const geInner = brand.hasGe
        ? para(buildInlineDrawingXml("rIdImgGE", 101, "GreatEasternLogo", geCx, geCy), { after: 0 })
        : para(pRun(terms.operator, { sz: 18, bold: true, color: "073B42" }), { after: 0 });
      const ilInner = brand.hasIl
        ? para(buildInlineDrawingXml("rIdImgIL", 102, "IconLegacyLogo", ilCx, ilCy), { align: "center", after: 0 })
        : para(pRun("Icon Legacy", { sz: 18, bold: true, color: "007C87" }), { align: "center", after: 0 });
      const infoInner = [
        para(pRun(`Tel: ${brand.phone}`, { sz: 16, bold: true, color: "007C87" }), { align: "right", after: 10 }),
        para(pRun(brand.address, { sz: 14, color: "52737D" }), { align: "right", after: 0 }),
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

    const headerLeftW = Math.round(contentWidth * 0.66);
    const headerRightW = contentWidth - headerLeftW;
    const headerTable = tableWrap(
      `<w:tr>
        ${cell(
          [
            para(pRun(`ICON LEGACY  |  ${terms.operator.toUpperCase()}`, { sz: 16, bold: true, color: "007C87" }), { after: 15 }),
            para(pRun(`${state.plan_name || (isBm ? "Perlindungan" : "Protection")} | ${isBm ? "Perbandingan Pelan" : "Side-by-Side Comparison"}`, { sz: density.titleSz, bold: true, color: "073B42" }), { after: 15 }),
            para(pRun(termParts.join("  |  "), { sz: density.microSz, color: "52737D" }), { after: 0 }),
          ].join(""),
          { width: headerLeftW, noBorders: true, padTB: 15, padLR: 0 }
        )}
        ${cell(
          [
            para(pRun(isBm ? "DISEDIAKAN UNTUK" : "PREPARED FOR", { sz: 14, bold: true, color: "F5A623" }), { align: "right", after: 10 }),
            para(pRun(state.client_name || (isBm ? "Prospek" : "Client"), { sz: 24, bold: true, color: "FFFFFF" }), { align: "right", after: 10 }),
            para(pRun(profileParts.join(" | "), { sz: 16, color: "CFE7EA" }), { align: "right", after: 0 }),
          ].join(""),
          { width: headerRightW, fill: "073B42", borderColor: "073B42", padTB: 80, padLR: 130 }
        )}
      </w:tr>`,
      contentWidth,
      [headerLeftW, headerRightW],
      0
    );

    const divider = para("", { bottomBorder: "008E98", after: 80, before: 15 });
    const matrixXml = options.length > 0 ? buildUnifiedMatrixTable(options, matrixRows, terms, contentWidth, density, lang) : "";

    let extraXml = "";
    if (customFields.length > 0) {
      const cfText = customFields.map((f) => `${f.label}: ${f.value}`).join("   |   ");
      extraXml += para(pRun(`${isBm ? "Nota Penting" : "Key Notes"}: ${cfText}`, { sz: density.microSz, color: "2D4D56" }), { before: 70, after: 20 });
    }
    const bannerText = isBm ? (state.campaign_banner_bm || state.campaign_banner) : state.campaign_banner;
    if (bannerText) {
      extraXml +=
        para("", { before: 40, after: 0 }) +
        tableWrap(
          `<w:tr>${cell(
            para(pRun(isBm ? "Info Kempen: " : "Campaign Highlight: ", { sz: density.microSz, bold: true, color: "FDB515" }) + pRun(bannerText, { sz: density.microSz, color: "FFFFFF" }), { after: 5 }),
            { width: contentWidth, fill: "073B42", borderColor: "073B42", padTB: 60, padLR: 110 }
          )}</w:tr>`,
          contentWidth,
          [contentWidth],
          0
        );
    }
    const advisorName = (state.advisor_name || "Jay").trim() || "Jay";
    if (state.advisor_note) {
      extraXml +=
        para("", { before: 40, after: 0 }) +
        tableWrap(
          `<w:tr>${cell(
            para(pRun(isBm ? `Pandangan ${advisorName}: ` : `${advisorName}'s Takeaway: `, { sz: density.microSz, bold: true, color: "B45309" }) + pRun(state.advisor_note, { sz: density.microSz, color: "082026" }), { after: 5 }),
            { width: contentWidth, fill: "FFFBEB", borderColor: "F59E0B", padTB: 55, padLR: 110 }
          )}</w:tr>`,
          contentWidth,
          [contentWidth],
          0
        );
    }

    const disclaimerText = (isBm ? terms.disclaimerBm : terms.disclaimer).replace(/^(Prepared by|Disediakan oleh) Jay\b/, `$1 ${advisorName}`);
    const footerXml =
      para(pRun(`${advisorName} | ${isBm ? terms.identityBm : terms.identity}`, { sz: density.footerSz, bold: true, color: "073B42" }), { before: 75, after: 12, bottomBorder: "D2E3E8" }) +
      para(pRun(disclaimerText, { sz: density.footerSz - 1, color: "52737D" }), { after: 0 });

    const orientAttr = isLandscape ? ` w:orient="landscape"` : "";

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:body>
    ${brandHeaderXml}
    ${headerTable}
    ${divider}
    ${matrixXml}
    ${extraXml}
    ${footerXml}
    <w:sectPr>
      <w:pgSz w:w="${pgW}" w:h="${pgH}"${orientAttr}/>
      <w:pgMar w:top="${margin}" w:right="${margin}" w:bottom="${margin}" w:left="${margin}" w:header="300" w:footer="300" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;
  }

  function buildZipStore(entries) {
    const encoder = new TextEncoder();
    const localChunks = [];
    const centralChunks = [];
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
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      localChunks.push(localHeader, dataBytes);

      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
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
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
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

  function buildDocxUint8Array(state) {
    const brand = resolveBrandAssets(state);

    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

    const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

    const docRelItems = [];
    if (brand.hasGe) {
      docRelItems.push(`<Relationship Id="rIdImgGE" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/ge-logo.png"/>`);
    }
    if (brand.hasIl) {
      docRelItems.push(`<Relationship Id="rIdImgIL" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/il-logo.png"/>`);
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

    const zipEntries = [
      { name: "[Content_Types].xml", content: contentTypes },
      { name: "_rels/.rels", content: rootRels },
      { name: "word/_rels/document.xml.rels", content: docRels },
      { name: "word/styles.xml", content: stylesXml },
      { name: "word/document.xml", content: docXml },
    ];
    if (brand.hasGe) {
      zipEntries.push({ name: "word/media/ge-logo.png", content: brand.geBytes });
    }
    if (brand.hasIl) {
      zipEntries.push({ name: "word/media/il-logo.png", content: brand.ilBytes });
    }

    return buildZipStore(zipEntries);
  }

  function downloadDocx(state) {
    const bytes = buildDocxUint8Array(state);
    const blob = new Blob([bytes], {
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

  global.DocxExporter = {
    buildDocxUint8Array,
    downloadDocx,
  };
})(window);
