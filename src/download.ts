import type { ProposalState as Proposal } from "./types";

export function download(blob: Blob, state: Proposal, extension: string) {
  const anchor = document.createElement("a");
  const name = [state.client_name || "client", state.plan_name || "proposal", state.orientation]
    .join("-")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-");
  anchor.href = URL.createObjectURL(blob);
  anchor.download = name + "." + extension;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30000);
}
