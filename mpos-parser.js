(function (global) {
  "use strict";

  const SHIFT_KEYWORDS = [
    "great eastern",
    "takaful",
    "life",
    "benefit",
    "product",
    "plan",
    "contribution",
    "premium",
    "surrender",
    "participant",
    "policy",
    "certificate",
    "rider",
    "age",
    "smoker",
  ];

  function bytesToLatin1(bytes) {
    const chunkSize = 0x8000;
    const parts = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
    }
    return parts.join("");
  }

  function redactNric(text) {
    return String(text || "").replace(/\b\d{6}-?\d{2}-?\d{4}\b/g, "[NRIC-REDACTED-PDPA]");
  }

  function cleanNumber(str) {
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

  async function decompressBytes(sliceBytes) {
    if (typeof DecompressionStream === "undefined") {
      return sliceBytes;
    }
    for (const algo of ["deflate", "deflate-raw"]) {
      try {
        const ds = new DecompressionStream(algo);
        const writer = ds.writable.getWriter();
        const writePromise = writer.write(sliceBytes).then(() => writer.close());
        const outBuf = await new Response(ds.readable).arrayBuffer();
        await writePromise;
        return new Uint8Array(outBuf);
      } catch (_err) {
        // Try next compression mode or raw fallback
      }
    }
    return sliceBytes;
  }

  function extractObjectMap(pdfBytes, pdfLatin1) {
    const objs = new Map();
    const objRegex = /(\d+)\s+(\d+)\s+obj\b/g;
    let m;
    while ((m = objRegex.exec(pdfLatin1)) !== null) {
      const objNum = Number(m[1]);
      const bodyStart = m.index + m[0].length;
      const endIdx = pdfLatin1.indexOf("endobj", bodyStart);
      if (endIdx === -1) continue;
      objs.set(objNum, {
        start: bodyStart,
        end: endIdx,
        text: pdfLatin1.slice(bodyStart, endIdx),
        bytes: pdfBytes.subarray(bodyStart, endIdx),
      });
      objRegex.lastIndex = endIdx + 6;
    }
    return objs;
  }

  function getOrderedPageNumbers(objs) {
    const catalogEntry = Array.from(objs.values()).find((o) => /\/Type\s*\/Catalog\b/.test(o.text));
    const pagesRootRef = catalogEntry && catalogEntry.text.match(/\/Pages\s+(\d+)\s+\d+\s+R/);
    const visited = new Set();
    const ordered = [];

    function walkPages(nodeNum) {
      if (visited.has(nodeNum)) return;
      visited.add(nodeNum);
      const entry = objs.get(nodeNum);
      if (!entry) return;
      if (/\/Type\s*\/Page\b(?!s)/.test(entry.text)) {
        ordered.push(nodeNum);
        return;
      }
      const kidsMatch = entry.text.match(/\/Kids\s*\[([\s\S]*?)\]/);
      if (kidsMatch) {
        const refRe = /(\d+)\s+\d+\s+R/g;
        let rm;
        while ((rm = refRe.exec(kidsMatch[1])) !== null) {
          walkPages(Number(rm[1]));
        }
      }
    }

    if (pagesRootRef) {
      walkPages(Number(pagesRootRef[1]));
    }
    if (ordered.length > 0) return ordered;

    return Array.from(objs.entries())
      .filter(([, o]) => /\/Type\s*\/Page\b(?!s)/.test(o.text))
      .sort((a, b) => a[0] - b[0])
      .map(([num]) => num);
  }

  async function decodeObjectStream(entry) {
    if (!entry) return "";
    const streamIdx = entry.text.indexOf("stream");
    if (streamIdx === -1) return entry.text;
    let dataStart = streamIdx + 6;
    if (entry.text[dataStart] === "\r" && entry.text[dataStart + 1] === "\n") {
      dataStart += 2;
    } else if (entry.text[dataStart] === "\n" || entry.text[dataStart] === "\r") {
      dataStart += 1;
    }
    let dataEnd = entry.text.lastIndexOf("endstream");
    if (dataEnd === -1 || dataEnd <= dataStart) return "";
    while (dataEnd > dataStart && (entry.text[dataEnd - 1] === "\n" || entry.text[dataEnd - 1] === "\r")) {
      dataEnd -= 1;
    }
    const rawSlice = entry.bytes.subarray(dataStart, dataEnd);
    const isFlate = /\/FlateDecode\b/.test(entry.text.slice(0, streamIdx));
    const decodedBytes = isFlate ? await decompressBytes(rawSlice) : rawSlice;
    return bytesToLatin1(decodedBytes);
  }

  function decodeLiteralString(raw) {
    let out = "";
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === "\\") {
        const next = raw[i + 1];
        if (next === "n") { out += " "; i++; }
        else if (next === "r" || next === "t") { out += " "; i++; }
        else if (next === "(" || next === ")" || next === "\\") { out += next; i++; }
        else if (/[0-7]/.test(next || "")) {
          const octMatch = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/);
          if (octMatch) {
            out += String.fromCharCode(parseInt(octMatch[0], 8));
            i += octMatch[0].length;
          }
        } else {
          i++;
        }
      } else {
        out += ch;
      }
    }
    return out;
  }

  function decodeHexString(hex, shift) {
    let out = "";
    if (hex.length >= 4 && hex.length % 4 === 0) {
      let highZeroCount = 0;
      const pairs = hex.length / 4;
      for (let k = 0; k < hex.length; k += 4) {
        if (parseInt(hex.slice(k, k + 2), 16) === 0) highZeroCount += 1;
      }
      if (highZeroCount >= Math.ceil(pairs * 0.5)) {
        for (let k = 0; k < hex.length; k += 4) {
          const code = parseInt(hex.slice(k, k + 4), 16);
          const mapped = code + shift;
          if (mapped >= 32 && mapped <= 126) {
            out += String.fromCharCode(mapped);
          } else if (mapped === 9 || mapped === 10 || mapped === 13) {
            out += " ";
          }
        }
        return out;
      }
    }
    for (let k = 0; k < hex.length; k += 2) {
      const code = parseInt(hex.slice(k, k + 2), 16);
      const mapped = code + shift;
      if (mapped >= 32 && mapped <= 126) out += String.fromCharCode(mapped);
    }
    return out;
  }

  function parseTextBlocks(contentStream) {
    const rawBlocks = [];
    const btRe = /\bBT\b([\s\S]*?)\bET\b/g;
    let bm;
    while ((bm = btRe.exec(contentStream)) !== null) {
      const blk = bm[1];
      let curX = 0;
      let curY = 0;
      let leading = 12;
      let curTokens = [];

      function flushGroup() {
        if (curTokens.length > 0) {
          rawBlocks.push({
            x: Math.round(curX * 10) / 10,
            y: Math.round(curY * 10) / 10,
            tokens: curTokens,
          });
          curTokens = [];
        }
      }

      const opRe =
        /([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+Tm\b|([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+(T[dD])\b|([+-]?\d*\.?\d+)\s+TL\b|\bT\*|<([0-9a-fA-F]+)>|\((?:\\.|[^\\)])*\)/g;
      let m;
      while ((m = opRe.exec(blk)) !== null) {
        if (m[6] !== undefined) {
          flushGroup();
          curX = Number(m[5]);
          curY = Number(m[6]);
        } else if (m[9] !== undefined) {
          flushGroup();
          const dx = Number(m[7]);
          const dy = Number(m[8]);
          curX += dx;
          curY += dy;
          if (m[9] === "TD") leading = -dy;
        } else if (m[10] !== undefined) {
          leading = Number(m[10]);
        } else if (m[0] === "T*") {
          flushGroup();
          curY -= leading;
        } else if (m[11] !== undefined) {
          curTokens.push({ type: "hex", value: m[11] });
        } else {
          curTokens.push({ type: "lit", value: m[0].slice(1, -1) });
        }
      }
      flushGroup();
    }
    return rawBlocks;
  }

  function detectShift(rawBlocks, fallbackShift) {
    let scoreShifted = 0;
    let scorePlain = 0;
    const sampleShifted = [];
    const samplePlain = [];

    for (const blk of rawBlocks) {
      let s1 = "";
      let s2 = "";
      for (const t of blk.tokens) {
        if (t.type === "hex") {
          s1 += decodeHexString(t.value, 29);
          s2 += decodeHexString(t.value, 0);
        } else {
          const lit = decodeLiteralString(t.value);
          s1 += lit;
          s2 += lit;
        }
      }
      sampleShifted.push(s1);
      samplePlain.push(s2);
    }

    const joinedShifted = sampleShifted.join(" ").toLowerCase();
    const joinedPlain = samplePlain.join(" ").toLowerCase();
    for (const kw of SHIFT_KEYWORDS) {
      if (joinedShifted.includes(kw)) scoreShifted += 1;
      if (joinedPlain.includes(kw)) scorePlain += 1;
    }
    if (scoreShifted === 0 && scorePlain === 0 && fallbackShift !== null && fallbackShift !== undefined) {
      return fallbackShift;
    }
    return scoreShifted >= scorePlain && scoreShifted > 0 ? 29 : 0;
  }

  function extractPageItems(contentStream, fallbackShift, onShiftDetected) {
    const rawBlocks = parseTextBlocks(contentStream);
    const shift = detectShift(rawBlocks, fallbackShift);
    if (typeof onShiftDetected === "function") onShiftDetected(shift);
    const items = [];
    for (const blk of rawBlocks) {
      let text = "";
      for (const t of blk.tokens) {
        if (t.type === "hex") {
          text += decodeHexString(t.value, shift);
        } else {
          text += decodeLiteralString(t.value);
        }
      }
      const cleaned = redactNric(text.replace(/\s+/g, " ").trim());
      if (cleaned) {
        items.push({ x: blk.x, y: blk.y, text: cleaned });
      }
    }
    items.sort((a, b) => (b.y !== a.y ? b.y - a.y : a.x - b.x));
    return items;
  }

  function groupRowsByY(items, tolerance) {
    const tol = tolerance || 4.5;
    const sorted = [...items].sort((a, b) => (b.y !== a.y ? b.y - a.y : a.x - b.x));
    const rows = [];
    for (const item of sorted) {
      let target = null;
      for (const row of rows) {
        if (Math.abs(row.y - item.y) <= tol) {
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

  function getFieldAfterLabel(rows, labelRegex) {
    for (const row of rows) {
      const idx = row.items.findIndex((it) => labelRegex.test(it.text));
      if (idx === -1) continue;
      const labelItem = row.items[idx];
      const sameItemColon = labelItem.text.match(/:\s*(.+)$/);
      if (sameItemColon && sameItemColon[1].trim()) {
        return sameItemColon[1].trim();
      }
      const rest = row.items
        .slice(idx + 1)
        .filter((it) => it.x < 320 && it.x > labelItem.x)
        .map((it) => it.text.replace(/^:\s*/, "").trim())
        .filter(Boolean);
      if (rest.length > 0) return rest.join(" ").replace(/^:\s*/, "").trim();

      const rightAny = row.items
        .slice(idx + 1)
        .map((it) => it.text.replace(/^:\s*/, "").trim())
        .filter(Boolean);
      if (rightAny.length > 0) return rightAny[0];
    }
    return "";
  }

  function getRightColumnField(rows, labelRegex) {
    for (const row of rows) {
      const idx = row.items.findIndex((it) => labelRegex.test(it.text));
      if (idx === -1) continue;
      const labelItem = row.items[idx];
      const rest = row.items
        .slice(idx + 1)
        .filter((it) => it.x > labelItem.x)
        .map((it) => it.text.replace(/^:\s*/, "").trim())
        .filter(Boolean);
      if (rest.length > 0) return rest.join(" ").replace(/^:\s*/, "").trim();
    }
    return "";
  }

  function parseNotesLegend(items, page3Items) {
    const map = {};
    const notesItem = items.find((it) => /^NOTES?:/i.test(it.text));
    if (notesItem) {
      const rows = groupRowsByY(
        items.filter((it) => it.y < notesItem.y && it.y > notesItem.y - 90),
        4.5
      );
      for (const row of rows) {
        const joined = row.items.map((i) => i.text).join(" ");
        const m = joined.match(/^([A-Z][A-Z0-9\s-]{1,14}?)\s*:\s*(.+)$/);
        if (m) {
          const key = m[1].replace(/\s+/g, " ").trim();
          map[key] = m[2].trim();
        }
      }
    }
    if (Array.isArray(page3Items) && page3Items.length > 0) {
      const p3Rows = groupRowsByY(page3Items, 4.5);
      for (const row of p3Rows) {
        const joined = row.items.map((i) => i.text).join(" ").trim();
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

  function formatIsoDate(dateStr) {
    const m = String(dateStr || "").match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (!m) return "";
    const dd = m[1].padStart(2, "0");
    const mm = m[2].padStart(2, "0");
    const yyyy = m[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  function formatLocalYmd(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function fmtRmSimple(amount) {
    if (amount === null || amount === undefined || amount === "") return "";
    if (typeof amount === "string") {
      const t = amount.trim();
      if (!t || /^included$/i.test(t) || /^yes$/i.test(t)) return /^included$/i.test(t) ? "Included" : t;
      const num = cleanNumber(t);
      if (num === null) return t;
      return Number.isInteger(num) ? `RM${num.toLocaleString("en-MY")}` : `RM${num.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return "";
    return Number.isInteger(num) ? `RM${num.toLocaleString("en-MY")}` : `RM${num.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  function inRange(item, range) {
    return Boolean(range && item.x >= range[0] && item.x < range[1]);
  }

  function pickNumericItem(items, range, pickRightmost) {
    if (!range) return null;
    const matches = items.filter((i) => inRange(i, range) && cleanNumber(i.text) !== null);
    if (matches.length === 0) return null;
    return pickRightmost ? matches[matches.length - 1] : matches[0];
  }

  function parseBenefitTable(items, legendMap, planName) {
    const tableHdr = items.find((it) => /BENEFIT\s*TABLE/i.test(it.text));
    const totalItem = items.find((it) => /^Total\s*\(RM\)/i.test(it.text));
    if (!tableHdr) {
      return { riders: [], basicSumCovered: null, totalMonthly: null, totalAnnual: null, coverageTermYears: null, paymentTermYears: null };
    }

    const basicPlanRow =
      items.find((it) => it.y < tableHdr.y && /^\d{4}\s*-\s*Basic Plan/i.test(it.text)) ||
      items.find((it) => it.y < tableHdr.y && it.x < 50 && /^Basic Plan\*?$/i.test(it.text.trim()));
    const headerBottomY = basicPlanRow ? basicPlanRow.y + 4 : tableHdr.y - 75;
    const lowerY = totalItem ? totalItem.y - 5 : 40;

    // Derive exact column X bounds dynamically from the BENEFIT TABLE headers
    const headerItems = items.filter((it) => it.y < tableHdr.y && it.y > headerBottomY);
    const payTermHdr = headerItems.find((i) => /Payment\s*Term/i.test(i.text));
    const covTermHdr = headerItems.find(
      (i) =>
        (/^Coverage$/i.test(i.text.trim()) && (!payTermHdr || i.x > payTermHdr.x + 20)) ||
        (!payTermHdr && /^Term$/i.test(i.text.trim()) && i.x > 110)
    );
    const benefitHdr = headerItems.find(
      (i) => /Benefit\s*Amount|^Benefit$/i.test(i.text.trim()) && (!covTermHdr || i.x > covTermHdr.x + 20)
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
    const payTermRange = payTermHdr && covTermHdr ? [leftColMaxX, covTermHdr.x + 12] : null;
    const covTermRange =
      covTermHdr && benefitHdr ? [payTermRange ? payTermRange[1] : leftColMaxX, benefitHdr.x + 10] : [125, 172];
    const benefitAmtRange = benefitHdr && annualHdr ? [covTermRange[1], annualHdr.x - 20] : [172, 235];
    const annualUpperX =
      loadingHdrs.length > 0 ? loadingHdrs[0].x - 10 : monthlyHdr ? monthlyHdr.x - 50 : 315;
    const annualRange = [benefitAmtRange[1], Math.max(benefitAmtRange[1] + 40, annualUpperX)];
    const monthlyMinX = monthlyHdr
      ? Math.max(monthlyHdr.x - 15, loadingHdrs.length > 0 ? loadingHdrs[loadingHdrs.length - 1].x + 75 : 0)
      : 490;
    const monthlyRange = monthlyHdr ? [monthlyMinX, Infinity] : null;

    const tableItems = items.filter((it) => it.y <= headerBottomY && it.y >= lowerY);
    const rows = groupRowsByY(tableItems, 4.5);

    const pendingLeft = [];
    const riders = [];
    let currentSection = "";
    let totalMonthly = null;
    let totalAnnual = null;
    let basicSumCovered = null;
    let basicAnnual = null;
    let coverageTermYears = null;
    let paymentTermYears = null;

    for (const row of rows) {
      const leftTexts = row.items.filter((i) => i.x < leftColMaxX).map((i) => i.text);
      const rightItems = row.items.filter((i) => i.x >= leftColMaxX);
      const leftJoined = leftTexts.join(" ").replace(/\s+/g, " ").trim();

      if (/^Total\s*\(RM\)/i.test(leftJoined)) {
        const annItem = pickNumericItem(rightItems, annualRange, true);
        const moItem = pickNumericItem(rightItems, monthlyRange, true);
        totalAnnual = annItem ? cleanNumber(annItem.text) : null;
        totalMonthly = moItem ? cleanNumber(moItem.text) : null;
        continue;
      }

      if (/^\d{4}\s*-\s*Basic Plan/i.test(leftJoined) || /^Basic Plan\*?$/i.test(leftJoined)) {
        currentSection = "Basic Plan";
        pendingLeft.length = 0;
        continue;
      }
      if (/^(?:Unit\s+deduction\s+)?Rider(?:\(s\))?\**$/i.test(leftJoined)) {
        currentSection = "Rider";
        pendingLeft.length = 0;
        continue;
      }

      if (
        /Basic Plan and|Annualised|Monthly|Contribution\^|Extra Loading|\(Years\)|\(RM\)|^Tax$|Covered$/i.test(
          leftJoined
        ) &&
        rightItems.every((i) => cleanNumber(i.text) === null)
      ) {
        continue;
      }

      const payTermItem = pickNumericItem(rightItems, payTermRange, false);
      const covTermItem = pickNumericItem(rightItems, covTermRange, false);
      const amtItem = pickNumericItem(rightItems, benefitAmtRange, false);
      const annItem = pickNumericItem(rightItems, annualRange, true);
      const moItem = pickNumericItem(rightItems, monthlyRange, true);

      const sumCov = amtItem ? cleanNumber(amtItem.text) : null;
      const ann = annItem ? cleanNumber(annItem.text) : null;
      const mo = moItem ? cleanNumber(moItem.text) : null;
      const payTermNum = payTermItem ? cleanNumber(payTermItem.text) : null;
      const covTermNum = covTermItem ? cleanNumber(covTermItem.text) : null;

      const hasNumericRow = sumCov !== null || ann !== null || mo !== null;
      if (!hasNumericRow) {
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
          } else if (!/Additional Accidental Death Benefit/i.test(leftJoined)) {
            pendingLeft.push(leftJoined);
          }
        }
        continue;
      }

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

      if (currentSection === "Basic Plan" && /Death\/TPD/i.test(name)) {
        name = `Basic Plan - ${planName || "Basic"} (${name})`;
      }

      if ((currentSection === "Basic Plan" || /Death\/TPD/i.test(name)) && sumCov && !basicSumCovered) {
        basicSumCovered = sumCov;
      }
      if ((currentSection === "Basic Plan" || /Death\/TPD/i.test(name)) && ann && !basicAnnual) {
        basicAnnual = ann;
      }
      if (payTermNum && !paymentTermYears) {
        paymentTermYears = payTermNum;
      }
      if (covTermNum && !coverageTermYears) {
        coverageTermYears = covTermNum;
      }

      const isCompassionate = /Compassionate/i.test(name) && ann === null && mo === null;
      riders.push({
        name: name || "Benefit",
        sum_covered_myr: sumCov !== null ? sumCov : "",
        monthly_myr: isCompassionate ? "Included" : mo !== null ? mo : "",
        annual_myr: isCompassionate ? "Included" : ann !== null ? ann : "",
      });
    }

    return { riders, basicSumCovered, basicAnnual, totalMonthly, totalAnnual, coverageTermYears, paymentTermYears };
  }

  function detectCashValueLayout(items) {
    const fullHeaderText = items.slice(0, 120).map((i) => i.text).join(" ");

    // 1. i-Great Mega Plus "Table 1: i-Great Mega Plus Certificate" layout
    if (/Table\s*1\s*:.*Mega\s*Plus/i.test(fullHeaderText) || (/Table\s*1\s*:/i.test(fullHeaderText) && /Cash Value/i.test(fullHeaderText))) {
      const cashHdr = items.find((it) => it.x > 400 && /^Cash\s*Value$/i.test(it.text.trim()));
      const deathHdr = items.find((it) => it.x > 500 && /Death Benefits?/i.test(it.text) && (!cashHdr || it.x > cashHdr.x + 20));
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

    // 2. Majestik / split PIA + PUA Surrender Value layout (no combined column under Surrender Value)
    const deathHdr = items.find((it) => /Death\/TPD Benefit|^Guaranteed$/i.test(it.text.trim()) && it.x > 350);
    const deathBoundaryX = deathHdr ? deathHdr.x : 433;
    const piaHdr = items.find((it) => /^PIA$/i.test(it.text.trim()) && it.x < deathBoundaryX);
    const puaHdr = items.find((it) => /^PUA$/i.test(it.text.trim()) && it.x < deathBoundaryX);

    const scenarios = items
      .filter((it) => it.x < deathBoundaryX - 10 && /^Scenario(?:\s+[XY])?$/i.test(it.text.trim()))
      .sort((a, b) => (a.x !== b.x ? a.x - b.x : b.y - a.y));

    const colB = items.find((it) => /^\(B\)$/i.test(it.text.trim()));
    const annualCenter = colB ? colB.x : 85;

    if (piaHdr && puaHdr && scenarios.length >= 4) {
      // Take the last 4 Scenario headers left of Death/TPD: PIA(X), PIA(Y), PUA(X), PUA(Y)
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

    // 3. Standard MPOS Summary Marketing Illustration Table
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

  function pickClosestNumeric(rowItems, targetX, colTol, minX) {
    let best = null;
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

  function extractCashValueRows(items, layout, ageNum, paymentTermYears, baseAnnual) {
    const rows = groupRowsByY(items, 3.5);
    const dataRows = [];
    for (const row of rows) {
      const first = row.items[0];
      if (!first) continue;
      let year = null;
      let age = null;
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

      const annualPaidItem = pickNumericItem(row.items, layout.annualPaidRange, false);
      const annualPaid = annualPaidItem ? cleanNumber(annualPaidItem.text) : null;
      const effectiveAnnual = annualPaid && annualPaid > 0 ? annualPaid : baseAnnual || 0;
      const paidYears = paymentTermYears ? Math.min(year, paymentTermYears) : year;
      const totalPaid =
        annualPaid !== null && annualPaid > 0
          ? Math.round(paidYears * annualPaid * 100) / 100
          : effectiveAnnual > 0
            ? Math.round(paidYears * effectiveAnnual * 100) / 100
            : 0;

      if (layout.mode === "split_pia_pua") {
        const piaL = pickClosestNumeric(row.items, layout.piaLowX, layout.colTol);
        const piaH = pickClosestNumeric(row.items, layout.piaHighX, layout.colTol, piaL ? piaL.x + 8 : undefined);
        const puaL = pickClosestNumeric(row.items, layout.puaLowX, layout.colTol, piaH ? piaH.x + 8 : undefined);
        const puaH = pickClosestNumeric(row.items, layout.puaHighX, layout.colTol, puaL ? puaL.x + 8 : undefined);
        if (piaL !== null && piaH !== null) {
          dataRows.push({
            year,
            age,
            total_paid_myr: totalPaid,
            low_scenario_myr: Math.round(piaL.val + (puaL ? puaL.val : 0)),
            high_scenario_myr: Math.round(piaH.val + (puaH ? puaH.val : 0)),
            pia_high_myr: piaH.val,
            pua_high_myr: puaH ? puaH.val : 0,
          });
        }
        continue;
      }

      const lowItem = pickClosestNumeric(row.items, layout.lowX, layout.colTol);
      const highItem = pickClosestNumeric(
        row.items,
        layout.highX,
        layout.colTol,
        lowItem ? lowItem.x + 10 : undefined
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

  function extractMajestikMaturity(items) {
    const joined = items.map((i) => i.text).join(" ");
    if (!/Maturity\s+Booster/i.test(joined) || !/Total\s+Maturity\s+Benefit/i.test(joined)) return null;
    const rows = groupRowsByY(items, 4.5);
    const hdrIdx = rows.findIndex((r) => r.items.some((i) => /\(A\+C\+E\)/i.test(i.text)));
    if (hdrIdx === -1 || hdrIdx + 1 >= rows.length) return null;
    const valRow = rows[hdrIdx + 1];
    const nums = valRow.items.map((i) => cleanNumber(i.text)).filter((v) => v !== null);
    if (nums.length >= 7) {
      return {
        maturity_booster_myr: nums[0],
        maturity_total_low_myr: nums[5],
        maturity_total_high_myr: nums[6],
      };
    }
    return null;
  }

  function pickCashValueMilestones(dataRows) {
    if (!Array.isArray(dataRows) || dataRows.length === 0) return [];
    const wantedYears = new Set([5, 10, 20, 30]);
    const finalRow = dataRows[dataRows.length - 1];
    const picked = [];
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

  async function parsePdfArrayBuffer(arrayBuffer, filename) {
    const pdfBytes = new Uint8Array(arrayBuffer);
    const pdfLatin1 = bytesToLatin1(pdfBytes);
    const objs = extractObjectMap(pdfBytes, pdfLatin1);
    const pageNums = getOrderedPageNumbers(objs);

    if (pageNums.length === 0) {
      throw new Error(`No PDF pages found in ${filename || "file"}.`);
    }

    let detectedShift = null;

    async function readPageItems(pageIdx) {
      if (pageIdx >= pageNums.length) return [];
      const pageObj = objs.get(pageNums[pageIdx]);
      if (!pageObj) return [];
      const singleRef = pageObj.text.match(/\/Contents\s+(\d+)\s+\d+\s+R/);
      const arrRef = pageObj.text.match(/\/Contents\s*\[([\s\S]*?)\]/);
      const refs = [];
      if (singleRef) {
        refs.push(Number(singleRef[1]));
      } else if (arrRef) {
        const rRe = /(\d+)\s+\d+\s+R/g;
        let rm;
        while ((rm = rRe.exec(arrRef[1])) !== null) refs.push(Number(rm[1]));
      }
      const streams = [];
      for (const r of refs) {
        streams.push(await decodeObjectStream(objs.get(r)));
      }
      return extractPageItems(streams.join("\n"), detectedShift, (s) => {
        if (detectedShift === null && s !== 0) detectedShift = s;
      });
    }

    const page1Items = await readPageItems(0);
    const page2Items = await readPageItems(1);
    const page3Items = await readPageItems(2);
    const p1Text = page1Items.map((i) => i.text).join("\n");
    const p2Text = page2Items.map((i) => i.text).join("\n");
    const combinedIntro = `${p1Text}\n${p2Text}`;

    const isTakaful = /Great Eastern Takaful/i.test(combinedIntro) || /\bTakaful\b/i.test(combinedIntro);
    const isConventional = /Great Eastern Life/i.test(combinedIntro) && !/Great Eastern Takaful/i.test(combinedIntro);
    const productLine = isConventional ? "conventional" : "takaful";

    const p2Rows = groupRowsByY(page2Items, 4.5);
    const rawPlan = getFieldAfterLabel(p2Rows, /^Product Name/i);
    const planName = rawPlan.replace(/^\d{4}\s+/, "").trim() || (p1Text.match(/Plan Name\s+(.+)/i)?.[1] || "Great Eastern Plan").trim();
    const typeOfPlan = getFieldAfterLabel(p2Rows, /^Type Of Plan/i);
    const paymentMode = getRightColumnField(p2Rows, /^(Contribution|Premium) Mode/i) || "Monthly";
    const clientName = getFieldAfterLabel(p2Rows, /^Name$/i) || "Client";
    const gender = getFieldAfterLabel(p2Rows, /^Gender/i) || "";
    const ageStr = getFieldAfterLabel(p2Rows, /^Age Next Birthday/i);
    const ageNum = Number(ageStr) || "";
    const smoker = getFieldAfterLabel(p2Rows, /^Smoker/i) || "No";
    const occRaw = getFieldAfterLabel(p2Rows, /^Occupation Class/i);
    const occClass = occRaw ? (/class/i.test(occRaw) ? occRaw : `Class ${occRaw}`) : "Class 1";

    let dateRaw = "";
    const dateItem = page2Items.find((i) => /:\s*\d{1,2}\/\d{1,2}\/\d{4}/.test(i.text)) ||
      page1Items.find((i) => /DATE PREPARED:\s*\d{1,2}\/\d{1,2}\/\d{4}/i.test(i.text));
    if (dateItem) dateRaw = dateItem.text;
    const illustrationDate = formatIsoDate(dateRaw) || formatLocalYmd(new Date());

    let planTypeLabel = "ILTP";
    if (/Term Takaful/i.test(typeOfPlan)) planTypeLabel = "Term Takaful PIA";
    else if (productLine === "conventional" && /Investment/i.test(typeOfPlan)) planTypeLabel = "ILP";
    else if (typeOfPlan) planTypeLabel = typeOfPlan;

    const legendMap = parseNotesLegend(page2Items, page3Items);
    const benefitParsed = parseBenefitTable(page2Items, legendMap, planName);

    const certTermRaw = getRightColumnField(p2Rows, /^Term\s+of\s+Certificate/i);
    const certTermNum = cleanNumber(certTermRaw);
    const coverageTermYears = benefitParsed.coverageTermYears || certTermNum || null;
    const paymentTermYears = benefitParsed.paymentTermYears || null;

    let monthlyResolved = benefitParsed.totalMonthly || 0;
    let annualResolved =
      benefitParsed.totalAnnual || (monthlyResolved > 0 ? Math.round(monthlyResolved * 12 * 100) / 100 : 0);
    if (monthlyResolved === 0 && annualResolved > 0) {
      monthlyResolved = Math.round((annualResolved / 12) * 100) / 100;
    }

    let coverageTerm = "";
    if (coverageTermYears) {
      if (ageNum) {
        const endAge = Number(ageNum) + coverageTermYears;
        coverageTerm = `${coverageTermYears} Years (Up to Age ${endAge})`;
      } else {
        coverageTerm = `${coverageTermYears} Years`;
      }
    }

    const paymentTermText =
      paymentTermYears && coverageTermYears && paymentTermYears !== coverageTermYears
        ? `${paymentTermYears}-Year Pay (${paymentMode})`
        : `Regular ${paymentMode}`;

    // Scan pages 3..22 for Summary Marketing Illustration Table (Basic + Riders) first, then Mega Plus Table 1 / fallback
    let cashProjection = [];
    let allCashValues = [];
    let majestikMeta = null;
    const maxScan = Math.min(pageNums.length, 22);
    const candidatePages = [];
    for (let p = 2; p < maxScan; p++) {
      const items = await readPageItems(p);
      const head = items.slice(0, 35).map((i) => i.text).join(" ");
      if (/SUMMARY MARKETING ILLUSTRATION TABLE OF BASIC PLAN AND RIDERS/i.test(head)) {
        candidatePages.unshift({ p, items, priority: 1 });
        break;
      }
      if (/Table\s*1\s*:/i.test(head) && /Certificate/i.test(head)) {
        candidatePages.push({ p, items, priority: 2 });
      } else if (/Surrender Value/i.test(head) && /Scenario X/i.test(head)) {
        candidatePages.push({ p, items, priority: 3 });
      }
    }
    candidatePages.sort((a, b) => a.priority - b.priority);

    for (const cand of candidatePages) {
      const { p, items } = cand;
      const layout = detectCashValueLayout(items);
      const collected = extractCashValueRows(items, layout, ageNum, paymentTermYears, annualResolved);
      if (collected.length > 0) {
        const seenYears = new Set(collected.map((r) => r.year));
        const maxCont = Math.min(pageNums.length, p + 4);
        for (let cp = p + 1; cp < maxCont; cp++) {
          const cpItems = await readPageItems(cp);
          if (!majestikMeta) {
            const mMat = extractMajestikMaturity(cpItems);
            if (mMat) majestikMeta = mMat;
          }
          const cpHead = cpItems.slice(0, 15).map((i) => i.text).join(" ");
          if (/PRODUCT DISCLOSURE SHEET|BENEFIT TABLE/i.test(cpHead)) break;
          const moreRows = extractCashValueRows(cpItems, layout, ageNum, paymentTermYears, annualResolved);
          if (moreRows.length === 0) break;
          for (const mr of moreRows) {
            if (!seenYears.has(mr.year)) {
              seenYears.add(mr.year);
              collected.push(mr);
            }
          }
        }
        allCashValues = collected.map((r) => ({
          year: r.year,
          age: r.age,
          total_paid_myr: r.total_paid_myr,
          low_scenario_myr: r.low_scenario_myr,
          high_scenario_myr: r.high_scenario_myr,
        }));
        cashProjection = pickCashValueMilestones(collected);
        break;
      }
    }

    if (majestikMeta) {
      majestikMeta.basic_annual_myr = benefitParsed.basicAnnual || annualResolved || 0;
    } else if (/majestik/i.test(planName)) {
      majestikMeta = {
        basic_annual_myr: benefitParsed.basicAnnual || annualResolved || 0,
        maturity_booster_myr: null,
        maturity_total_low_myr: null,
        maturity_total_high_myr: null,
      };
    }

    // Scan Medical Card PDS pages (pages 4..end) for Annual Limit and Deductible if a medical rider is present
    let medicalAnnualLimit = "";
    let medicalDeductible = "";
    const hasMedicalRider = benefitParsed.riders.some((r) =>
      /i-?medi|medishield|mevo|evolusi|signature|medical card/i.test(r.name)
    );
    if (hasMedicalRider) {
      for (let p = 3; p < pageNums.length; p++) {
        const pItems = await readPageItems(p);
        const fullTxt = pItems.map((i) => i.text).join("\n");
        if (!medicalAnnualLimit) {
          const alMatch = fullTxt.match(/Overall\s+Annual\s+Limit\s*:\s*RM\s*([\d,]+)/i);
          if (alMatch) {
            medicalAnnualLimit = `RM${alMatch[1]}`;
          }
        }
        if (!medicalDeductible) {
          const recHdr = pItems.find((i) => /^Recommended\s+Product$/i.test(i.text.trim()));
          const colItems = recHdr
            ? pItems.filter((i) => i.x >= Math.max(95, recHdr.x - 30) && i.x < recHdr.x + 115)
            : pItems;
          const colTxt = colItems.map((i) => i.text).join(" ");
          const dedMatch = colTxt.match(
            /RM\s*([\d,]+)\s*deductible(?:\s+per\s+(certificate\s+year|policy\s+year|disability|annum))?/i
          );
          if (dedMatch) {
            const per = dedMatch[2] ? ` / ${dedMatch[2].toLowerCase().replace(/\s+/g, " ")}` : "";
            medicalDeductible = `RM${dedMatch[1]}${per}`;
          } else if (/\b(?:zero|no)\s+deductible\b/i.test(colTxt)) {
            medicalDeductible = "Zero Deductible";
          }
        }
        if (medicalAnnualLimit && medicalDeductible) break;
      }
    }

    const ridersWithTotal = [...benefitParsed.riders];
    if (monthlyResolved > 0 || annualResolved > 0) {
      ridersWithTotal.push({
        name: `Total (${planName})`,
        sum_covered_myr: benefitParsed.basicSumCovered || "",
        monthly_myr: monthlyResolved || "",
        annual_myr: annualResolved || "",
      });
    }

    const planTheme = detectPlanTheme(planName, benefitParsed.riders);

    const highlights = [];
    if (benefitParsed.basicSumCovered) {
      highlights.push(`RM${Number(benefitParsed.basicSumCovered).toLocaleString("en-MY")} Basic Protection`);
    } else if (/majestik/i.test(planName)) {
      highlights.push("Prevailing Sum Covered (105% Paid less IB)");
    }
    for (const r of benefitParsed.riders) {
      if (/Compassionate/i.test(r.name)) {
        highlights.push(`RM${Number(r.sum_covered_myr || 2000).toLocaleString("en-MY")} Compassionate Benefit`);
      } else if (/T ALCI|T LCI|Lifetime Critical/i.test(r.name) && !/Early/i.test(r.name)) {
        highlights.push(`RM${Number(r.sum_covered_myr || benefitParsed.basicSumCovered || 0).toLocaleString("en-MY")} Lifetime Critical Illness`);
      } else if (/T ELCI|Early Lifetime/i.test(r.name)) {
        highlights.push(`RM${Number(r.sum_covered_myr || benefitParsed.basicSumCovered || 0).toLocaleString("en-MY")} Early-Stage CI (Multi-Claim)`);
      } else if (/\bT\s*P(?:CI|P)\b|\bIL\s*PDD\b|Provider|Waiver|Payor/i.test(r.name)) {
        highlights.push("Waiver of Contribution Included");
      } else if (/i-?medi|mevo|evolusi|signature|medical card/i.test(r.name)) {
        const rb = Number(r.sum_covered_myr) ? `RM${Number(r.sum_covered_myr).toLocaleString("en-MY")}/day R&B` : "Medical Card";
        highlights.push(medicalAnnualLimit ? `${rb} (${medicalAnnualLimit}/yr)` : rb);
      }
    }
    if (coverageTerm) highlights.push(`Coverage: ${coverageTerm}`);

    return {
      filename: filename || "mpos.pdf",
      client_name: clientName,
      age: ageNum,
      gender,
      smoker,
      occupation_class: occClass,
      product_line: productLine,
      plan_name: planName,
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
      raw_preview: `--- PAGE 1 ---\n${p1Text}\n\n--- PAGE 2 ---\n${p2Text}`,
    };
  }

  function detectPlanTheme(planName, riders) {
    const p = String(planName || "").toLowerCase();
    const riderStr = (Array.isArray(riders) ? riders : [])
      .map((r) => String(r && r.name ? r.name : ""))
      .join(" ")
      .toLowerCase();
    if (/chinta/i.test(p)) return "chinta";
    if (/mega\s*plus/i.test(p)) return "megaplus";
    if (/nova/i.test(p)) return "nova";
    if (/majestik/i.test(p)) return "majestik";
    if (/signature/i.test(p) || /signature/i.test(riderStr)) return "signature";
    if (/evolusi|\bmevo\b/i.test(p) || /evolusi|\bmevo\b/i.test(riderStr)) return "evolusi";
    return "shield";
  }

  function simplifyRiderDisplayName(rawName) {
    let s = String(rawName || "Benefit").trim();
    // If expanded as "CODE - Full Name", prefer the readable Full Name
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

  function classifyRiderBucket(name, isConv) {
    const n = String(name || "").toLowerCase();
    if (/^total\b|^basic plan\b/i.test(n)) return null;
    if (/early\s+lifetime|\bt\s*elci\b|early\s+critical/i.test(n)) {
      return { key: "early_ci", label: "Early Critical Illness (Multi-Claim)" };
    }
    if (/\bt\s*p(?:ci|p)\b|\bil\s*pdd\b|provider\s*(?:plus|critical|on\s*dd)|i-?provider|waiver|contributor|payor/i.test(n)) {
      return {
        key: "waiver",
        label: isConv ? "Waiver of Premium (CI / TPD)" : "Waiver of Contribution (CI / TPD)",
      };
    }
    if (/additional\s+lifetime|\bt\s*alci\b|lifetime\s+critical|\bt\s*lci\b|critical\s+illness/i.test(n)) {
      const isNonAccel = /additional\s+lifetime|\bt\s*alci\b/i.test(n);
      return {
        key: "ci_50",
        label: isNonAccel
          ? "Critical Illness (50 Illnesses, Non-Accelerating)"
          : "Critical Illness Coverage (50 Illnesses)",
      };
    }
    if (/i-?medi|medishield|\bt\s*mevo|\bmevo\d*|evolusi|signature|medical card/i.test(n)) {
      return { key: "medical_card", label: "Medical Card (Room & Board)" };
    }
    if (/\bt\s*hb\b|hospitali[sz]ation\s+benefit|hospital\s+cash/i.test(n)) {
      return { key: "hospital_cash", label: "Hospital Cash Allowance" };
    }
    if (/\bt\s*cabx?\b|comprehensive\s+accident|accident\s+benefit/i.test(n)) {
      return { key: "accident", label: "Accident Protection (PA)" };
    }
    if (/nova\s*saver|i-?saver|\bt\s*saver\b/i.test(n)) {
      return {
        key: "saver",
        label: /nova\s*saver/i.test(n) ? "Nova Saver (Investment Rider)" : "Saver Rider",
      };
    }
    if (/compassionate|khairat/i.test(n)) {
      return {
        key: "khairat",
        label: isConv ? "Compassionate Death Benefit" : "Khairat Kematian / Compassionate",
      };
    }
    const clean = simplifyRiderDisplayName(name);
    return { key: `extra:${clean.toLowerCase()}`, label: clean };
  }

  function buildCashValueRowsForYears(options, selectedYears) {
    const opts = Array.isArray(options) ? options.slice(0, 5) : [];
    const n = opts.length;
    if (n === 0) return [];

    const cleanYears = (Array.isArray(selectedYears) ? selectedYears : [])
      .map((y) => Number(y))
      .filter((y) => Number.isFinite(y) && y > 0 && y <= 100);

    // Build lookup map per option: year -> high_scenario_myr
    const optYearMaps = opts.map((opt) => {
      const mp = new Map();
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

    const unionYears = new Set();
    optYearMaps.forEach((mp) => mp.forEach((_, yr) => unionYears.add(yr)));
    if (unionYears.size === 0) return [];

    let yearsToUse = cleanYears;
    if (yearsToUse.length === 0) {
      const sortedAvail = Array.from(unionYears).sort((a, b) => a - b);
      const preferred = [10, 20, 30].filter((y) => unionYears.has(y));
      yearsToUse = preferred.length >= 2 ? preferred : sortedAvail.slice(0, 3);
    }

    return yearsToUse.map((yr) => ({
      section: "Projected Cash Value @ 5% p.a. (Non-Guaranteed)",
      label: `Year ${yr} Cash Value`,
      values: optYearMaps.map((mp) => (mp.has(yr) ? fmtRmSimple(mp.get(yr)) : "")),
    }));
  }

  function buildComparisonMatrix(options, productLine, coverageTerm, showCashValue, selectedYears, planName) {
    const opts = Array.isArray(options) ? options.slice(0, 5) : [];
    const n = opts.length;
    if (n === 0) return [];
    const isConv = String(productLine || "takaful").toLowerCase() === "conventional";
    const primaryPlan = String(planName || opts[0].plan_name || "").trim();
    const theme = detectPlanTheme(primaryPlan, opts.flatMap((o) => o.riders || []));
    const isMajestik = theme === "majestik";
    const isMegaPlus = theme === "megaplus";
    const isChinta = theme === "chinta";
    const isNova = theme === "nova";
    const isEvoMedical = theme === "signature" || theme === "evolusi" || theme === "shield";
    const rows = [];

    // 1. Plan Overview rows
    const hasLimitedPay = opts.some(
      (o) =>
        o.payment_term_years &&
        o.coverage_term_years &&
        o.payment_term_years !== o.coverage_term_years
    );
    if (isMajestik || isMegaPlus || isChinta || isNova || hasLimitedPay) {
      rows.push({
        section: "Plan Overview",
        label: "Term of Contribution",
        values: opts.map((o) => {
          if (o.payment_term_years) return `${o.payment_term_years} Years`;
          if (o.coverage_term_years) return `${o.coverage_term_years} Years`;
          return o.payment_term || "Regular";
        }),
      });
      rows.push({
        section: "Plan Overview",
        label: isMajestik ? "Total Basic Contribution" : "Total Contribution",
        values: opts.map((o) => {
          const payYrs = o.payment_term_years || o.coverage_term_years || 0;
          const ann =
            isMajestik && o.majestik_meta && o.majestik_meta.basic_annual_myr
              ? o.majestik_meta.basic_annual_myr
              : Number(o.annual_myr) || 0;
          return payYrs && ann ? fmtRmSimple(Math.round(payYrs * ann)) : "";
        }),
      });
    }

    rows.push({
      section: "Plan Overview",
      label: "Plan Maturity Age",
      values: opts.map((o) => {
        const ct = o.coverage_term || coverageTerm || "";
        if (!ct) return isMajestik ? "20 Years" : "At Age 80 (Auto-Extend to Age 100)";
        if ((isEvoMedical || isNova || isChinta) && /Age\s*(70|80)\b/i.test(ct) && !/Auto/i.test(ct)) {
          return `${ct} (Auto-Extend to 100)`;
        }
        return ct;
      }),
    });

    // 2. Collect unique riders across all options (preserving multiple riders in same bucket)
    const bucketMap = new Map();
    opts.forEach((opt, optIdx) => {
      (opt.riders || []).forEach((r) => {
        const b = classifyRiderBucket(r.name, isConv);
        if (!b) return;
        if (!bucketMap.has(b.key)) {
          bucketMap.set(b.key, { label: b.label, values: Array(n).fill("") });
        }
        const entry = bucketMap.get(b.key);
        const sumNum = cleanNumber(r.sum_covered_myr);
        const moNum = cleanNumber(r.monthly_myr);
        let val = "Included";
        if (b.key === "waiver") {
          val = "Included";
        } else if (b.key === "hospital_cash") {
          val = sumNum !== null && sumNum > 0 ? `${fmtRmSimple(sumNum)}/day` : "Included";
        } else if (b.key === "medical_card") {
          if (sumNum !== null && sumNum > 0 && sumNum <= 2000) {
            const maxRb = sumNum * 2;
            val = `${fmtRmSimple(sumNum)}/day (+20% every 5 yrs no-claim; Max ${fmtRmSimple(maxRb)}/day)`;
          } else {
            val = fmtRmSimple(sumNum) || "Included";
          }
        } else if (sumNum !== null && sumNum > 0) {
          val = fmtRmSimple(sumNum);
        } else if (moNum !== null && moNum > 0) {
          val = `${fmtRmSimple(moNum)}/mo`;
        }
        if (!entry.values[optIdx]) {
          entry.values[optIdx] = val;
        } else if (!entry.values[optIdx].includes(val)) {
          entry.values[optIdx] = `${entry.values[optIdx]} + ${val}`;
        }
      });
    });

    // 3. Plan-specific Protection & Benefits rows
    if (isMajestik) {
      rows.push({
        section: "Protection & Benefits",
        label: "Death / TPD Benefit",
        values: opts.map(() => "Prevailing Sum Covered (105% Paid less IB; Yr 1-2 Refund)"),
      });
      rows.push({
        section: "Protection & Benefits",
        label: "Accidental Death Benefit",
        values: opts.map(() => "100% MY | 300% Public Conveyance & Overseas"),
      });
      rows.push({
        section: "Protection & Benefits",
        label: "Early Enhancer Bonus (Non-Guaranteed)",
        values: opts.map(() => "5% of Annual Basic Contribution (Yr 1-2)"),
      });
      rows.push({
        section: "Protection & Benefits",
        label: "Investment Booster (IB)",
        values: opts.map(() => "Yearly payout from PIA into PUA (per schedule)"),
      });
      if (opts.some((o) => o.majestik_meta && o.majestik_meta.maturity_booster_myr)) {
        rows.push({
          section: "Protection & Benefits",
          label: "Maturity Booster (Non-Guaranteed)",
          values: opts.map((o) =>
            o.majestik_meta && o.majestik_meta.maturity_booster_myr
              ? `${fmtRmSimple(o.majestik_meta.maturity_booster_myr)} (upon maturity)`
              : ""
          ),
        });
      }
    } else {
      rows.push({
        section: "Protection & Benefits",
        label: isNova || isChinta || isMegaPlus ? "Death or TPD (Hibah)" : "Death or Total Permanent Disability",
        values: opts.map((o) => fmtRmSimple(o.sum_covered_myr)),
      });

      if (isNova || isChinta) {
        rows.push({
          section: "Protection & Benefits",
          label: "Death - During Hajj / Umrah (200%)",
          values: opts.map((o) => {
            const sc = Number(o.sum_covered_myr) || 0;
            return sc > 0 ? fmtRmSimple(sc * 2) : "";
          }),
        });
      }

      if (isMegaPlus) {
        rows.push({
          section: "Protection & Benefits",
          label: "Accidental Death (MY / Public / Overseas)",
          values: opts.map((o) => {
            const sc = Number(o.sum_covered_myr) || 0;
            return sc > 0 ? `${fmtRmSimple(sc)} / ${fmtRmSimple(sc * 2)} / ${fmtRmSimple(sc * 3)}` : "";
          }),
        });
      }
    }

    const orderKeys = ["ci_50", "early_ci", "medical_card", "hospital_cash", "accident", "waiver", "saver", "khairat"];
    orderKeys.forEach((k) => {
      if (bucketMap.has(k)) {
        const item = bucketMap.get(k);
        rows.push({ section: "Protection & Benefits", label: item.label, values: item.values });
        // Right after Medical Card (Room & Board), insert Deductible, Outpatient Benefits & Annual/Lifetime Limit
        if (k === "medical_card") {
          const hasDed = opts.some((o) => Boolean(o.medical_deductible));
          rows.push({
            section: "Protection & Benefits",
            label: "Deductible (per Certificate Year)",
            values: opts.map((o) => {
              if (o.medical_deductible) return o.medical_deductible;
              if (theme === "signature") return "RM500 @ TGJ | RM1,000 @ Non-TGJ";
              return hasDed ? "" : "RM500 / Certificate Year";
            }),
          });
          if (isEvoMedical) {
            rows.push({
              section: "Protection & Benefits",
              label: "Outpatient Benefits",
              values: opts.map(
                () => "5% co-takaful (up to RM500/certificate year) @ GE Panel Clinics / The Great Journey"
              ),
            });
          }
          const hasAnn = opts.some((o) => Boolean(o.medical_annual_limit));
          if (hasAnn || isEvoMedical) {
            rows.push({
              section: "Protection & Benefits",
              label: "Annual Limit / Lifetime Limit",
              values: opts.map((o) =>
                o.medical_annual_limit ? `${o.medical_annual_limit}/yr | No Lifetime Limit` : "No Lifetime Limit"
              ),
            });
          }
        }
        bucketMap.delete(k);
      }
    });
    bucketMap.forEach((item) => {
      rows.push({ section: "Protection & Benefits", label: item.label, values: item.values });
    });

    // 4. Projected Cash Value @ 5% p.a. (Non-Guaranteed)
    if (showCashValue !== false) {
      const cvRows = buildCashValueRowsForYears(opts, selectedYears);
      cvRows.forEach((r) => rows.push(r));
      if (isMajestik && opts.some((o) => o.majestik_meta && o.majestik_meta.maturity_total_high_myr)) {
        rows.push({
          section: "Projected Cash Value @ 5% p.a. (Non-Guaranteed)",
          label: "Total Maturity Benefit (incl. Maturity Booster)",
          values: opts.map((o) =>
            o.majestik_meta && o.majestik_meta.maturity_total_high_myr
              ? fmtRmSimple(Math.round(o.majestik_meta.maturity_total_high_myr))
              : ""
          ),
        });
      }
    }

    return rows;
  }

  function mergeParsedFiles(parsedList) {
    if (!Array.isArray(parsedList) || parsedList.length === 0) return null;
    const capped = parsedList.slice(0, 5);
    const sorted = [...capped].sort((a, b) => {
      const diff = (Number(a.sum_covered_myr) || 0) - (Number(b.sum_covered_myr) || 0);
      return diff !== 0 ? diff : (Number(a.monthly_myr) || 0) - (Number(b.monthly_myr) || 0);
    });

    const presets = {
      1: ["Option 1 - Recommended"],
      2: ["Option A - Core", "Option B - Enhanced"],
      3: ["Option A - Core", "Option B - Balanced", "Option C - Max Shield"],
      4: ["Option A - Core", "Option B - Balanced", "Option C - Enhanced", "Option D - Max Shield"],
      5: ["Option A - Core", "Option B - Plus", "Option C - Balanced", "Option D - Enhanced", "Option E - Max Shield"],
    };
    const optionNames = presets[sorted.length] || presets[5];
    const recIdx = sorted.length === 1 ? 0 : sorted.length <= 3 ? 1 : 2;

    const options = sorted.map((item, idx) => ({
      label: optionNames[idx] || `Option ${idx + 1}`,
      plan_name: item.plan_name || "",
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
      recommended: idx === recIdx,
      highlights: item.highlights || [],
      promo_note: "",
      riders: item.riders || [],
      cash_value_projection: item.cash_value_projection || [],
      all_cash_values: item.all_cash_values || [],
      source_filename: item.filename,
    }));

    const primary = sorted[recIdx] || sorted[0];
    const recOption = options[recIdx];
    const recRiders = (primary.riders || []).map((r) =>
      /^Total\s*\(/i.test(r.name) ? { ...r, name: `Total (${recOption.label})` } : { ...r }
    );
    const showCv = options.some((o) => (o.all_cash_values || o.cash_value_projection || []).length > 0);
    const theme = primary.plan_theme || detectPlanTheme(primary.plan_name, primary.riders);
    const defaultYears =
      theme === "majestik"
        ? [5, 10, 20]
        : theme === "megaplus" || theme === "chinta" || theme === "nova"
          ? [5, 10, 20]
          : [10, 20, 30];
    const matrixRows = buildComparisonMatrix(
      options,
      primary.product_line,
      primary.coverage_term,
      showCv,
      defaultYears,
      primary.plan_name
    );

    return {
      client_name: primary.client_name,
      age: primary.age,
      gender: primary.gender,
      smoker: primary.smoker,
      occupation_class: primary.occupation_class,
      product_line: primary.product_line,
      plan_name: primary.plan_name,
      plan_theme: theme,
      plan_type_label: primary.plan_type_label,
      payment_term: primary.payment_term,
      coverage_term: primary.coverage_term,
      illustration_date: primary.illustration_date,
      meeting_slot_en: "our next chat",
      meeting_slot_bm: "sesi perbincangan kita nanti",
      advisor_note: `${recOption.label} balances strong protection with comfortable monthly cashflow. Actual benefits follow underwriting and the official PDS.`,
      campaign_banner: "",
      campaign_banner_bm: "",
      show_cash_value: showCv,
      show_pillars: true,
      cash_value_years: defaultYears.join(", "),
      custom_fields: [],
      options,
      matrix_rows: matrixRows,
      riders: recRiders,
      cash_value_projection: primary.cash_value_projection || [],
      raw_preview: sorted.map((s) => `=== ${s.filename} ===\n${s.raw_preview}`).join("\n\n"),
    };
  }

  global.MposParser = {
    parsePdfArrayBuffer,
    mergeParsedFiles,
    buildComparisonMatrix,
    buildCashValueRowsForYears,
    detectPlanTheme,
    redactNric,
  };
})(window);
