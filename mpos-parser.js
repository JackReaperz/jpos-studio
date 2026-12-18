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
      let x = 0;
      let y = 0;
      const tmMatch = blk.match(/([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+Tm\b/);
      if (tmMatch) {
        x = Number(tmMatch[5]);
        y = Number(tmMatch[6]);
      } else {
        const tdMatch = blk.match(/([+-]?\d*\.?\d+)\s+([+-]?\d*\.?\d+)\s+T[dD]\b/);
        if (tdMatch) {
          x = Number(tdMatch[1]);
          y = Number(tdMatch[2]);
        }
      }

      const tokens = [];
      const tokRe = /<([0-9a-fA-F]+)>|\((?:\\.|[^\\)])*\)/g;
      let tm;
      while ((tm = tokRe.exec(blk)) !== null) {
        if (tm[1] !== undefined) {
          tokens.push({ type: "hex", value: tm[1] });
        } else {
          tokens.push({ type: "lit", value: tm[0].slice(1, -1) });
        }
      }
      if (tokens.length > 0) {
        rawBlocks.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, tokens });
      }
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

    const basicPlanRow = items.find(
      (it) => it.y < tableHdr.y && (/^\d{4}\s*-\s*Basic Plan/i.test(it.text) || /^Basic Plan\*?$/i.test(it.text.trim()))
    );
    const headerBottomY = basicPlanRow ? basicPlanRow.y + 4 : tableHdr.y - 75;
    const lowerY = totalItem ? totalItem.y - 5 : 40;

    // Derive exact column X bounds dynamically from the BENEFIT TABLE headers
    const headerItems = items.filter((it) => it.y < tableHdr.y && it.y > headerBottomY);
    const payTermHdr = headerItems.find((i) => /Payment\s*Term/i.test(i.text));
    const covTermHdr = headerItems.find(
      (i) => /^Coverage$/i.test(i.text.trim()) && (!payTermHdr || i.x > payTermHdr.x + 20)
    );
    const benefitHdr = headerItems.find(
      (i) => /Benefit\s*Amount|^Benefit$/i.test(i.text.trim()) && (!covTermHdr || i.x > covTermHdr.x + 20)
    );
    const annualHdr = headerItems.find((i) => /^Annualised/i.test(i.text.trim()) || /^Annual$/i.test(i.text.trim()));
    const loadingHdrs = headerItems.filter((i) => /Extra Loading/i.test(i.text)).sort((a, b) => a.x - b.x);
    const monthlyHdr = headerItems.find((i) => /^Monthly/i.test(i.text.trim()));

    const leftColMaxX = payTermHdr
      ? Math.max(100, payTermHdr.x - 10)
      : covTermHdr
        ? Math.max(95, covTermHdr.x - 5)
        : 125;
    const payTermRange = payTermHdr && covTermHdr ? [leftColMaxX, covTermHdr.x + 12] : null;
    const covTermRange =
      covTermHdr && benefitHdr ? [payTermRange ? payTermRange[1] : leftColMaxX, benefitHdr.x + 10] : [125, 172];
    const benefitAmtRange = benefitHdr && annualHdr ? [covTermRange[1], annualHdr.x - 20] : [172, 235];
    const annualUpperX =
      loadingHdrs.length > 0 ? loadingHdrs[0].x - 10 : monthlyHdr ? monthlyHdr.x - 50 : 315;
    const annualRange = [benefitAmtRange[1], Math.max(benefitAmtRange[1] + 40, annualUpperX)];
    const monthlyMinX = monthlyHdr
      ? Math.max(monthlyHdr.x - 15, loadingHdrs.length > 1 ? loadingHdrs[loadingHdrs.length - 1].x + 75 : 0)
      : 490;
    const monthlyRange = [monthlyMinX, Infinity];

    const tableItems = items.filter((it) => it.y <= headerBottomY && it.y >= lowerY);
    const rows = groupRowsByY(tableItems, 4.5);

    const pendingLeft = [];
    const riders = [];
    let currentSection = "";
    let totalMonthly = null;
    let totalAnnual = null;
    let basicSumCovered = null;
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

      if (
        /Basic Plan and|Rider\(s\)|Annualised|Monthly|Contribution\^|Extra Loading|\(Years\)|\(RM\)|^Tax$|Covered$/i.test(
          leftJoined
        ) &&
        rightItems.every((i) => cleanNumber(i.text) === null)
      ) {
        continue;
      }

      if (/^\d{4}\s*-\s*Basic Plan/i.test(leftJoined) || /^Basic Plan\*?$/i.test(leftJoined)) {
        currentSection = "Basic Plan";
        pendingLeft.length = 0;
        continue;
      }
      if (/^Rider(\(s\))?$/i.test(leftJoined)) {
        currentSection = "Rider";
        pendingLeft.length = 0;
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
          } else {
            pendingLeft.push(leftJoined);
          }
        }
        continue;
      }

      let name = [...pendingLeft, leftJoined].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
      pendingLeft.length = 0;
      name = name
        .replace(/\s*\(Basic Sum(?:\s*Covered\)?)?/gi, "")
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

    return { riders, basicSumCovered, totalMonthly, totalAnnual, coverageTermYears, paymentTermYears };
  }

  function detectCashValueLayout(items) {
    const deathHdr = items.find((it) => /Death\/TPD Benefit|^Guaranteed$/i.test(it.text.trim()) && it.x > 350);
    const deathBoundaryX = deathHdr ? deathHdr.x : 433;

    // Locate Surrender Value Scenario X & Y headers strictly left of Death/TPD column
    const scenarios = items
      .filter((it) => it.x < deathBoundaryX - 10 && /^Scenario(?:\s+[XY])?$/i.test(it.text.trim()))
      .sort((a, b) => (a.x !== b.x ? a.x - b.x : b.y - a.y));

    let lowX = 365;
    let highX = 405;
    if (scenarios.length >= 2) {
      const sLow = scenarios[scenarios.length - 2];
      const sHigh = scenarios[scenarios.length - 1];
      lowX = sLow.x + 18;
      highX = sHigh.x + 18;
    }

    // Detect annual contribution column (B)
    const colB = items.find((it) => /^\(B\)$/i.test(it.text.trim()));
    const annualCenter = colB ? colB.x : 85;
    return {
      annualPaidRange: [Math.max(48, annualCenter - 25), annualCenter + 35],
      lowX,
      highX,
      colTol: 34,
    };
  }

  function extractCashValueRows(items, layout) {
    const rows = groupRowsByY(items, 3.5);
    const dataRows = [];
    for (const row of rows) {
      const first = row.items[0];
      if (!first) continue;
      const ym = first.text.match(/^(\d{1,2})\s*\/\s*(\d{1,3})$/);
      if (!ym) continue;
      const year = Number(ym[1]);
      const age = Number(ym[2]);

      const annualPaidItem = pickNumericItem(row.items, layout.annualPaidRange, false);
      const annualPaid = annualPaidItem ? cleanNumber(annualPaidItem.text) : null;

      let lowItem = null;
      let bestLowDist = Infinity;
      for (const it of row.items) {
        const val = cleanNumber(it.text);
        if (val === null) continue;
        const dist = Math.abs(it.x - layout.lowX);
        if (dist <= layout.colTol && dist < bestLowDist) {
          bestLowDist = dist;
          lowItem = { x: it.x, val };
        }
      }

      let highItem = null;
      let bestHighDist = Infinity;
      for (const it of row.items) {
        if (lowItem && it.x <= lowItem.x + 10) continue;
        const val = cleanNumber(it.text);
        if (val === null) continue;
        const dist = Math.abs(it.x - layout.highX);
        if (dist <= layout.colTol && dist < bestHighDist) {
          bestHighDist = dist;
          highItem = { x: it.x, val };
        }
      }

      if (annualPaid !== null && lowItem !== null && highItem !== null) {
        dataRows.push({
          year,
          age,
          total_paid_myr: Math.round(year * annualPaid * 100) / 100,
          low_scenario_myr: lowItem.val,
          high_scenario_myr: highItem.val,
        });
      }
    }
    return dataRows;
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
    const monthlyResolved = benefitParsed.totalMonthly || 0;
    const annualResolved =
      benefitParsed.totalAnnual || (monthlyResolved > 0 ? Math.round(monthlyResolved * 12 * 100) / 100 : 0);

    let coverageTerm = "";
    if (benefitParsed.coverageTermYears) {
      if (ageNum) {
        const endAge = Number(ageNum) + benefitParsed.coverageTermYears;
        coverageTerm = `${benefitParsed.coverageTermYears} Years (Up to Age ${endAge})`;
      } else {
        coverageTerm = `${benefitParsed.coverageTermYears} Years`;
      }
    }

    const paymentTermText =
      benefitParsed.paymentTermYears &&
      benefitParsed.coverageTermYears &&
      benefitParsed.paymentTermYears !== benefitParsed.coverageTermYears
        ? `${benefitParsed.paymentTermYears}-Year Pay (${paymentMode})`
        : `Regular ${paymentMode}`;

    // Scan pages 3..20 for Summary Marketing Illustration Table (Basic + Riders), including continuation pages
    let cashProjection = [];
    let allCashValues = [];
    const maxScan = Math.min(pageNums.length, 20);
    for (let p = 2; p < maxScan; p++) {
      const items = await readPageItems(p);
      const joined = items.slice(0, 25).map((i) => i.text).join(" ");
      if (
        /SUMMARY MARKETING ILLUSTRATION TABLE OF BASIC PLAN AND RIDERS/i.test(joined) ||
        (/Surrender Value/i.test(joined) && /Scenario X/i.test(joined))
      ) {
        const layout = detectCashValueLayout(items);
        const collected = extractCashValueRows(items, layout);
        if (collected.length > 0) {
          const seenYears = new Set(collected.map((r) => r.year));
          const maxCont = Math.min(pageNums.length, p + 4);
          for (let cp = p + 1; cp < maxCont; cp++) {
            const cpItems = await readPageItems(cp);
            const cpHead = cpItems.slice(0, 15).map((i) => i.text).join(" ");
            if (/PRODUCT DISCLOSURE SHEET|BENEFIT TABLE/i.test(cpHead)) break;
            const moreRows = extractCashValueRows(cpItems, layout);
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
    }

    // Scan Medical Card PDS pages (pages 11..22) for Annual Limit and Deductible if a medical rider is present
    let medicalAnnualLimit = "";
    let medicalDeductible = "";
    const hasMedicalRider = benefitParsed.riders.some((r) =>
      /i-?medi|medishield|mevo|evolusi|signature|medical card/i.test(r.name)
    );
    if (hasMedicalRider) {
      const pdsEnd = Math.min(pageNums.length, 22);
      for (let p = 10; p < pdsEnd; p++) {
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

    const highlights = [];
    if (benefitParsed.basicSumCovered) {
      highlights.push(`RM${Number(benefitParsed.basicSumCovered).toLocaleString("en-MY")} Basic Protection`);
    }
    for (const r of benefitParsed.riders) {
      if (/Compassionate/i.test(r.name)) {
        highlights.push(`RM${Number(r.sum_covered_myr || 2000).toLocaleString("en-MY")} Compassionate Benefit`);
      } else if (/T ALCI|T LCI|Lifetime Critical/i.test(r.name) && !/Early/i.test(r.name)) {
        highlights.push(`RM${Number(r.sum_covered_myr || benefitParsed.basicSumCovered || 0).toLocaleString("en-MY")} Lifetime Critical Illness`);
      } else if (/T ELCI|Early Lifetime/i.test(r.name)) {
        highlights.push(`RM${Number(r.sum_covered_myr || benefitParsed.basicSumCovered || 0).toLocaleString("en-MY")} Early-Stage CI (Multi-Claim)`);
      } else if (/\bT\s*P(?:CI|P)\b|Provider|Waiver|Payor/i.test(r.name)) {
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
      plan_type_label: planTypeLabel,
      payment_term: paymentTermText,
      coverage_term: coverageTerm,
      illustration_date: illustrationDate,
      sum_covered_myr: benefitParsed.basicSumCovered || 0,
      monthly_myr: monthlyResolved,
      annual_myr: annualResolved,
      medical_annual_limit: medicalAnnualLimit,
      medical_deductible: medicalDeductible,
      highlights: highlights.slice(0, 4),
      riders: ridersWithTotal,
      cash_value_projection: cashProjection,
      all_cash_values: allCashValues,
      raw_preview: `--- PAGE 1 ---\n${p1Text}\n\n--- PAGE 2 ---\n${p2Text}`,
    };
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
    if (/\bt\s*p(?:ci|p)\b|provider\s*(?:plus|critical)|i-?provider|waiver|contributor|payor/i.test(n)) {
      return {
        key: "waiver",
        label: isConv ? "Waiver of Premium (CI / TPD)" : "Waiver of Contribution (CI / TPD)",
      };
    }
    if (/additional\s+lifetime|\bt\s*alci\b|lifetime\s+critical|\bt\s*lci\b|critical\s+illness/i.test(n)) {
      return { key: "ci_50", label: "Critical Illness (50 Illnesses)" };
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

  function buildComparisonMatrix(options, productLine, coverageTerm, showCashValue, selectedYears) {
    const opts = Array.isArray(options) ? options.slice(0, 5) : [];
    const n = opts.length;
    if (n === 0) return [];
    const isConv = String(productLine || "takaful").toLowerCase() === "conventional";
    const rows = [];

    // 1. Plan Maturity / Term
    rows.push({
      section: "Plan Overview",
      label: "Plan Maturity / Term",
      values: opts.map((o) => o.coverage_term || coverageTerm || "To Age 80 (Auto-Extend to 100)"),
    });

    // 2. Death / TPD
    rows.push({
      section: "Protection & Benefits",
      label: "Death / Total Permanent Disability",
      values: opts.map((o) => fmtRmSimple(o.sum_covered_myr)),
    });

    // 3. Collect unique riders across all options
    const bucketMap = new Map();
    const waiverLabel = isConv ? "Waiver of Premium (CI / TPD)" : "Waiver of Contribution (CI / TPD)";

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
          // Default to crisp "Included" (clients rarely care about annual waiver figure; user can override)
          val = "Included";
        } else if (b.key === "hospital_cash") {
          val = sumNum !== null && sumNum > 0 ? `${fmtRmSimple(sumNum)}/day` : "Included";
        } else if (b.key === "medical_card") {
          val = sumNum !== null && sumNum > 0 && sumNum <= 2000 ? `${fmtRmSimple(sumNum)}/day` : (fmtRmSimple(sumNum) || "Included");
        } else if (sumNum !== null && sumNum > 0) {
          val = fmtRmSimple(sumNum);
        } else if (moNum !== null && moNum > 0) {
          val = `${fmtRmSimple(moNum)}/mo`;
        }
        if (!entry.values[optIdx]) {
          entry.values[optIdx] = val;
        }
      });
    });

    // Ensure Waiver row is always present to spotlight gaps cleanly
    if (!bucketMap.has("waiver")) {
      bucketMap.set("waiver", { label: waiverLabel, values: Array(n).fill("") });
    }

    const orderKeys = ["ci_50", "early_ci", "medical_card", "hospital_cash", "accident", "waiver", "saver", "khairat"];
    orderKeys.forEach((k) => {
      if (bucketMap.has(k)) {
        const item = bucketMap.get(k);
        rows.push({ section: "Protection & Benefits", label: item.label, values: item.values });
        // Right after Medical Card (Room & Board), insert Annual Limit & Deductible if present
        if (k === "medical_card") {
          const hasAnn = opts.some((o) => Boolean(o.medical_annual_limit));
          const hasDed = opts.some((o) => Boolean(o.medical_deductible));
          if (hasAnn) {
            rows.push({
              section: "Protection & Benefits",
              label: "Medical Annual Limit",
              values: opts.map((o) => o.medical_annual_limit || ""),
            });
          }
          rows.push({
            section: "Protection & Benefits",
            label: "Medical Deductible",
            values: opts.map((o) => o.medical_deductible || (hasDed ? "" : "")),
          });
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
      sum_covered_myr: item.sum_covered_myr,
      monthly_myr: item.monthly_myr,
      annual_myr: item.annual_myr,
      coverage_term: item.coverage_term || "",
      medical_annual_limit: item.medical_annual_limit || "",
      medical_deductible: item.medical_deductible || "",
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
    const defaultYears = [10, 20, 30];
    const matrixRows = buildComparisonMatrix(options, primary.product_line, primary.coverage_term, showCv, defaultYears);

    return {
      client_name: primary.client_name,
      age: primary.age,
      gender: primary.gender,
      smoker: primary.smoker,
      occupation_class: primary.occupation_class,
      product_line: primary.product_line,
      plan_name: primary.plan_name,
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
      cash_value_years: "10, 20, 30",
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
    redactNric,
  };
})(window);
