import { Document, Packer, PageOrientation } from "docx";
import { htmlToContent } from "docx/html";
import { buildSummarySheetHtml, resolvePlanTheme } from "./proposal-renderer";
import { download } from "./download";
import type { ProposalState as Proposal } from "./types";

export function wordBlob(state: Proposal) {
  const theme = resolvePlanTheme(state);
  const landscape = state.orientation === "landscape";
  const children = htmlToContent(buildSummarySheetHtml(state), {
    maxImageWidth: 165,
    stylesheet: `
      .proposal-sheet {font: 9pt Arial; color:#152732}
      .sheet-plan-banner,.scb-name {font-weight:bold;font-size:12pt}
      .sheet-plan-banner {color:${theme.bannerBg}}
      table {width:100%;border-collapse:collapse}
      th,td {text-align:center;padding:3pt;border:0.5pt solid ${theme.border};font-size:${landscape ? 8 : 9}pt}
      th {background-color:${theme.headerBg};color:${theme.headerText}}
      th.is-rec-col {background-color:${theme.recHeaderBg}}
      td.is-rec-col {background-color:#fff4cd}
      .feat-col,.sec-divider-row td {text-align:left;font-weight:bold;background-color:${theme.featBg}}
      .sec-divider-row td {background-color:${theme.secBg};color:${theme.secText}}
      .rec-tag {font-size:7pt;font-weight:bold}
      .opt-th-yr {font-size:8.5pt;font-weight:bold}
      .sheet-footer,.sheet-pillars-strip,.brand-contact-slot {font-size:7pt}
      .bc-tel {font-weight:bold}
      .sheet-takeaway-strip {font-weight:bold;color:#834107}
    `,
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
            margin: { top: 460, right: 460, bottom: 460, left: 460 },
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
