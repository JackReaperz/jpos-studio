import { Document, Packer, PageOrientation } from "docx";
import { htmlToContent } from "docx/html";
import { buildSummarySheetHtml, resolvePlanTheme } from "./proposal-renderer";
import { download } from "./download";
import type { ProposalState as Proposal } from "./types";

export function buildDocxStylesheet(state: Proposal): string {
  const theme = resolvePlanTheme(state);
  const landscape = state.orientation === "landscape";
  const bodySize = landscape ? 7.5 : 8.5;
  return `
      .proposal-sheet {font:${bodySize}pt Arial;color:#152732}
      table {width:100%;border-collapse:collapse}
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

export function wordBlob(state: Proposal) {
  const landscape = state.orientation === "landscape";
  const children = htmlToContent(buildDocxHtml(state), {
    maxImageWidth: 135,
    stylesheet: buildDocxStylesheet(state),
  });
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
            margin: { top: 380, right: 420, bottom: 380, left: 420 },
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
