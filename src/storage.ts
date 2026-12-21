import { get, set } from "idb-keyval";
import type { ProposalState } from "./types";

export interface SavedQuoteEntry {
  id: string;
  title: string;
  client_name: string;
  plan_name: string;
  updated_at: number;
  state: ProposalState;
}

const ACTIVE_KEY = "jpos_active_state_v4";
const LIBRARY_KEY = "jpos_saved_quotes_v4";

export async function saveActiveState(state: ProposalState): Promise<void> {
  try {
    await set(ACTIVE_KEY, state);
  } catch {
    try {
      localStorage.setItem(ACTIVE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors silently on auto-save
    }
  }
}

export async function loadActiveState(): Promise<ProposalState | null> {
  try {
    const val = await get<ProposalState>(ACTIVE_KEY);
    if (val && typeof val === "object") return val;
  } catch {
    // Fallback to localStorage
  }
  try {
    const raw = localStorage.getItem(ACTIVE_KEY);
    return raw ? (JSON.parse(raw) as ProposalState) : null;
  } catch {
    return null;
  }
}

export async function listSavedQuotes(): Promise<SavedQuoteEntry[]> {
  try {
    const list = await get<SavedQuoteEntry[]>(LIBRARY_KEY);
    if (Array.isArray(list)) {
      return [...list].sort((a, b) => b.updated_at - a.updated_at);
    }
  } catch {
    // Fallback
  }
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    const parsed = raw ? (JSON.parse(raw) as SavedQuoteEntry[]) : [];
    return Array.isArray(parsed) ? parsed.sort((a, b) => b.updated_at - a.updated_at) : [];
  } catch {
    return [];
  }
}

async function writeSavedQuotes(list: SavedQuoteEntry[]): Promise<void> {
  try {
    await set(LIBRARY_KEY, list);
  } catch {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(list));
  }
}

export async function saveQuoteToLibrary(state: ProposalState, customTitle?: string): Promise<SavedQuoteEntry> {
  const list = await listSavedQuotes();
  const title =
    (customTitle || "").trim() ||
    `${state.client_name || "Prospect"} - ${state.plan_name || "Quote"}`.trim();
  const existingIdx = list.findIndex((item) => item.title.toLowerCase() === title.toLowerCase());
  const entry: SavedQuoteEntry = {
    id: existingIdx >= 0 ? list[existingIdx].id : `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    client_name: state.client_name || "",
    plan_name: state.plan_name || "",
    updated_at: Date.now(),
    state: structuredClone(state),
  };
  if (existingIdx >= 0) {
    list[existingIdx] = entry;
  } else {
    list.unshift(entry);
  }
  await writeSavedQuotes(list.slice(0, 60));
  return entry;
}

export async function deleteQuoteFromLibrary(id: string): Promise<void> {
  const list = await listSavedQuotes();
  await writeSavedQuotes(list.filter((item) => item.id !== id));
}
