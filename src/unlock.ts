import { parsePdfArrayBuffer } from "./mpos-parser";
import { PdfPasswordError } from "./pdf-engine";
import type { ParsedQuotation } from "./types";

/** Passwords typed during this tab session. Memory only: never written to any storage. */
export const sessionPasswords = new Set<string>();

export type LockStatus = "locked" | "wrong" | "error" | "unlocked" | "skipped";

export interface LockedItem {
  index: number;
  name: string;
  buf: ArrayBuffer;
  status: LockStatus;
  quote?: ParsedQuotation;
  errorMessage?: string;
}

const fail = (name: string, error: unknown) =>
  Error(name + " - " + (error instanceof Error ? error.message : String(error)));

function parseWith(item: { name: string; buf: ArrayBuffer }, password: string | null) {
  return parsePdfArrayBuffer(item.buf, item.name, password);
}

/** Tries one password on one locked file. Returns true when the file opened. */
export async function tryUnlock(item: LockedItem, password: string): Promise<boolean> {
  if (!password) return false;
  try {
    item.quote = await parseWith(item, password);
    item.status = "unlocked";
    item.errorMessage = undefined;
    sessionPasswords.add(password);
    return true;
  } catch (error) {
    if (error instanceof PdfPasswordError) {
      item.status = "wrong";
      item.errorMessage = undefined;
      return false;
    }
    throw fail(item.name, error);
  }
}

export interface ParseProgressEvent {
  stage: "engine" | "file" | "unlock";
  current: number;
  total: number;
  filename?: string;
}

/**
 * Parses up to five PDFs. Open files go straight through, locked files first try the
 * session passwords, and anything still locked is handed to ONE dialog via `askUser`.
 * `askUser` resolves false when the agent cancels the whole import.
 */
export async function parseFilesWithUnlock(
  files: File[],
  askUser: (items: LockedItem[], hasOpenQuotes: boolean) => Promise<boolean>,
  onProgress?: (event: ParseProgressEvent) => void,
): Promise<ParsedQuotation[]> {
  const slots: Array<ParsedQuotation | undefined> = new Array(files.length);
  const locked: LockedItem[] = [];
  onProgress?.({ stage: "engine", current: 0, total: files.length });
  for (const [index, file] of files.entries()) {
    onProgress?.({ stage: "file", current: index + 1, total: files.length, filename: file.name });
    if (!/\.pdf$/i.test(file.name)) throw fail(file.name, "Expected a PDF");
    const buf = await file.arrayBuffer();
    try {
      slots[index] = await parseWith({ name: file.name, buf }, null);
    } catch (error) {
      if (!(error instanceof PdfPasswordError)) throw fail(file.name, error);
      const item: LockedItem = { index, name: file.name, buf, status: "locked" };
      for (const password of sessionPasswords) if (await tryUnlock(item, password)) break;
      if (item.status === "unlocked") slots[index] = item.quote;
      else {
        item.status = "locked";
        locked.push(item);
      }
    }
  }
  if (locked.length) {
    onProgress?.({ stage: "unlock", current: files.length, total: files.length });
    const hasOpenQuotes = slots.some(Boolean);
    if (!(await askUser(locked, hasOpenQuotes))) throw Error("Import cancelled. Proposal unchanged.");
    for (const item of locked) if (item.status === "unlocked") slots[item.index] = item.quote;
  }
  const quotes = slots.filter((q): q is ParsedQuotation => Boolean(q));
  if (!quotes.length) throw Error("No PDFs were unlocked. Proposal unchanged.");
  return quotes;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const BADGES: Record<LockStatus, string> = {
  locked: "",
  wrong: '<span class="unlock-badge bad">Wrong password</span>',
  error: '<span class="unlock-badge err">Failed to open</span>',
  unlocked: '<span class="unlock-badge ok">Unlocked</span>',
  skipped: '<span class="unlock-badge skip">Skipped</span>',
};

/** One dialog for every locked file: a shared password bar plus a row per file. */
export function askForPasswords(items: LockedItem[], hasOpenQuotes = false): Promise<boolean> {
  const dialog = document.getElementById("unlock-dialog") as HTMLDialogElement;
  const list = document.getElementById("unlock-list") as HTMLElement;
  const allInput = document.getElementById("f-unlock-all") as HTMLInputElement;
  const doneBtn = document.getElementById("btn-unlock-done") as HTMLButtonElement;
  allInput.value = "";

  const draw = () => {
    list.innerHTML = items
      .map((it, i) => {
        const open = it.status === "locked" || it.status === "wrong";
        const errHtml =
          it.status === "error" && it.errorMessage ? `<div class="unlock-error">${esc(it.errorMessage)}</div>` : "";
        return `<div class="unlock-row" data-row="${i}">
          <div class="unlock-name" title="${esc(it.name)}">${esc(it.name)}</div>
          ${open ? `<input type="password" class="unlock-input" data-pw="${i}" placeholder="Password" autocomplete="off" />
          <button type="button" class="btn btn-sm" data-show="${i}">Show</button>
          <button type="button" class="btn btn-sm btn-primary" data-unlock="${i}">Unlock</button>
          <button type="button" class="btn btn-sm" data-skip="${i}">Skip</button>` : ""}
          ${BADGES[it.status]}
          ${errHtml}
        </div>`;
      })
      .join("");
    const stillOpen = items.some((it) => it.status === "locked" || it.status === "wrong");
    doneBtn.textContent = stillOpen ? "Continue without locked files" : "Continue";
    doneBtn.disabled = !(hasOpenQuotes || items.some((it) => it.status === "unlocked"));
  };

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      dialog.removeEventListener("click", onClick);
      dialog.removeEventListener("keydown", onKey);
      dialog.removeEventListener("cancel", onCancel);
      for (const it of items) if (it.status !== "unlocked") it.status = "skipped";
      list.innerHTML = "";
      allInput.value = "";
      if (dialog.open) dialog.close();
      resolve(ok);
    };
    const unlockRow = async (i: number, password?: string) => {
      const input = list.querySelector<HTMLInputElement>(`[data-pw="${i}"]`);
      const pw = password ?? input?.value ?? "";
      const typed = new Map<number, string>();
      list.querySelectorAll<HTMLInputElement>("[data-pw]").forEach((el) => typed.set(Number(el.dataset.pw), el.value));
      try {
        await tryUnlock(items[i], pw);
      } catch (error) {
        items[i].status = "error";
        items[i].errorMessage = error instanceof Error ? error.message : String(error);
      }
      draw();
      typed.forEach((value, idx) => {
        const el = list.querySelector<HTMLInputElement>(`[data-pw="${idx}"]`);
        if (el && items[idx].status !== "wrong") el.value = value;
      });
    };
    const onClick = async (e: Event) => {
      const t = e.target as HTMLElement;
      const unlock = t.closest<HTMLElement>("[data-unlock]");
      const skip = t.closest<HTMLElement>("[data-skip]");
      const show = t.closest<HTMLElement>("[data-show]");
      if (unlock) await unlockRow(Number(unlock.dataset.unlock));
      else if (skip) {
        items[Number(skip.dataset.skip)].status = "skipped";
        draw();
      } else if (show) {
        const input = list.querySelector<HTMLInputElement>(`[data-pw="${show.dataset.show}"]`);
        if (input) {
          input.type = input.type === "password" ? "text" : "password";
          show.textContent = input.type === "password" ? "Show" : "Hide";
        }
      } else if (t.closest("#btn-unlock-all")) {
        const pw = allInput.value;
        const typed = new Map<number, string>();
        list.querySelectorAll<HTMLInputElement>("[data-pw]").forEach((el) => typed.set(Number(el.dataset.pw), el.value));
        for (const it of items) {
          if (it.status === "locked" || it.status === "wrong") {
            try {
              await tryUnlock(it, pw);
            } catch (error) {
              it.status = "error";
              it.errorMessage = error instanceof Error ? error.message : String(error);
            }
          }
        }
        draw();
        typed.forEach((value, idx) => {
          const el = list.querySelector<HTMLInputElement>(`[data-pw="${idx}"]`);
          if (el && items[idx].status !== "wrong") el.value = value;
        });
      } else if (t.closest("#btn-unlock-done")) finish(true);
      else if (t.closest("#btn-unlock-cancel")) finish(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter") return;
      const t = e.target as HTMLInputElement;
      if (t.id === "f-unlock-all") {
        e.preventDefault();
        (document.getElementById("btn-unlock-all") as HTMLButtonElement).click();
      } else if (t.dataset.pw !== undefined) {
        e.preventDefault();
        void unlockRow(Number(t.dataset.pw));
      }
    };
    const onCancel = (e: Event) => {
      e.preventDefault();
      finish(false);
    };
    dialog.addEventListener("click", onClick);
    dialog.addEventListener("keydown", onKey);
    dialog.addEventListener("cancel", onCancel);
    draw();
    dialog.showModal();
  });
}
