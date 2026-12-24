import { del, get, set } from "idb-keyval";
import { JPOS_BRAND_ASSETS } from "./brand-assets";
import type { ProposalState } from "./types";

export interface SavedQuoteEntry {
  id: string;
  title: string;
  client_name: string;
  plan_name: string;
  updated_at: number;
  state: ProposalState;
}

export interface AgentProfile {
  id: string;
  label: string;
  advisor_name: string;
  agency_phone: string;
  agency_address: string;
  custom_ge_logo: string;
  custom_il_logo: string;
}

export interface DraftEntry {
  savedAt: number;
  clientLabel: string;
  planLabel: string;
  state: ProposalState;
}

export const GUEST_PROFILE_ID = "__guest__";
const DEFAULT_PROFILE_ID = "default";
const LEGACY_ACTIVE_KEY = "jpos_active_state_v4";
const LEGACY_LIBRARY_KEY = "jpos_saved_quotes_v4";
const PROFILES_KEY = "jpos_agent_profiles_v1";
const ACTIVE_PROFILE_KEY = "jpos_active_profile_id_v1";
const SHARED_PC_KEY = "jpos_shared_pc_mode_v1";
const MIGRATED_KEY = "jpos_profiles_migrated_v1";

const activeKeyFor = (profileId: string) => `jpos_active_state_v5_${profileId}`;
const draftKeyFor = (profileId: string) => `draft:${profileId}`;
const libraryKeyFor = (profileId: string) => `jpos_saved_quotes_v5_${profileId}`;

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const val = await get<T>(key);
    if (val !== undefined && val !== null) return val;
  } catch {
    // Fallback to localStorage
  }
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function idbSet<T>(key: string, value: T): Promise<boolean> {
  try {
    await set(key, value);
    return true;
  } catch {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
}

async function idbDel(key: string): Promise<void> {
  try {
    await del(key);
  } catch {
    // Ignore
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function isSharedPcMode(): boolean {
  try {
    return localStorage.getItem(SHARED_PC_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSharedPcMode(enabled: boolean): void {
  try {
    localStorage.setItem(SHARED_PC_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore
  }
}

export function getActiveProfileId(): string {
  try {
    return localStorage.getItem(ACTIVE_PROFILE_KEY) || DEFAULT_PROFILE_ID;
  } catch {
    return DEFAULT_PROFILE_ID;
  }
}

export function setActiveProfileId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_PROFILE_KEY, id);
  } catch {
    // Ignore
  }
}

export async function ensureProfilesMigrated(): Promise<AgentProfile[]> {
  let profiles = await idbGet<AgentProfile[]>(PROFILES_KEY);
  const alreadyMigrated = (() => {
    try {
      return localStorage.getItem(MIGRATED_KEY) === "1";
    } catch {
      return false;
    }
  })();

  if (!Array.isArray(profiles) || profiles.length === 0) {
    const legacyAdvisor = (() => {
      try {
        return localStorage.getItem("jpos_advisor_name") || "";
      } catch {
        return "";
      }
    })();
    const legacyPhone = (() => {
      try {
        return localStorage.getItem("jpos_agency_phone") || JPOS_BRAND_ASSETS.defaultAgencyPhone;
      } catch {
        return JPOS_BRAND_ASSETS.defaultAgencyPhone;
      }
    })();
    const legacyAddr = (() => {
      try {
        return localStorage.getItem("jpos_agency_address") || JPOS_BRAND_ASSETS.defaultAgencyAddress;
      } catch {
        return JPOS_BRAND_ASSETS.defaultAgencyAddress;
      }
    })();

    const defaultProfile: AgentProfile = {
      id: DEFAULT_PROFILE_ID,
      label: legacyAdvisor ? `${legacyAdvisor} (Default)` : "Default Advisor",
      advisor_name: legacyAdvisor,
      agency_phone: legacyPhone,
      agency_address: legacyAddr,
      custom_ge_logo: "",
      custom_il_logo: "",
    };
    profiles = [defaultProfile];
    await idbSet(PROFILES_KEY, profiles);
  }

  if (!alreadyMigrated) {
    const legacyActive = await idbGet<ProposalState>(LEGACY_ACTIVE_KEY);
    if (legacyActive && !(await idbGet<ProposalState>(activeKeyFor(DEFAULT_PROFILE_ID)))) {
      await idbSet(activeKeyFor(DEFAULT_PROFILE_ID), legacyActive);
    }
    const legacyLib = await idbGet<SavedQuoteEntry[]>(LEGACY_LIBRARY_KEY);
    if (Array.isArray(legacyLib) && legacyLib.length > 0 && !(await idbGet<SavedQuoteEntry[]>(libraryKeyFor(DEFAULT_PROFILE_ID)))) {
      await idbSet(libraryKeyFor(DEFAULT_PROFILE_ID), legacyLib);
    }
    try {
      localStorage.setItem(MIGRATED_KEY, "1");
    } catch {
      // Ignore
    }
  }

  return profiles;
}

export async function listProfiles(): Promise<AgentProfile[]> {
  return ensureProfilesMigrated();
}

export async function saveProfile(profile: AgentProfile): Promise<AgentProfile[]> {
  const list = await ensureProfilesMigrated();
  const idx = list.findIndex((p) => p.id === profile.id);
  const clean: AgentProfile = {
    id: profile.id || `prof_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: profile.label.trim() || profile.advisor_name.trim() || "Agent Profile",
    advisor_name: profile.advisor_name.trim(),
    agency_phone: profile.agency_phone.trim() || JPOS_BRAND_ASSETS.defaultAgencyPhone,
    agency_address: profile.agency_address.trim() || JPOS_BRAND_ASSETS.defaultAgencyAddress,
    custom_ge_logo: profile.custom_ge_logo || "",
    custom_il_logo: profile.custom_il_logo || "",
  };
  if (idx >= 0) list[idx] = clean;
  else list.push(clean);
  await idbSet(PROFILES_KEY, list);
  return list;
}

export async function deleteProfile(profileId: string): Promise<AgentProfile[]> {
  const list = await ensureProfilesMigrated();
  const next = list.filter((p) => p.id !== profileId);
  if (next.length === 0) return list;
  await idbSet(PROFILES_KEY, next);
  await idbDel(activeKeyFor(profileId));
  await idbDel(draftKeyFor(profileId));
  await idbDel(libraryKeyFor(profileId));
  if (getActiveProfileId() === profileId) {
    setActiveProfileId(next[0].id);
  }
  return next;
}

export async function saveActiveState(state: ProposalState, profileId = getActiveProfileId()): Promise<boolean> {
  if (profileId === GUEST_PROFILE_ID || isSharedPcMode()) return true;
  return idbSet(activeKeyFor(profileId), state);
}

export async function loadActiveState(profileId = getActiveProfileId()): Promise<ProposalState | null> {
  if (profileId === GUEST_PROFILE_ID || isSharedPcMode()) return null;
  const val = await idbGet<ProposalState>(activeKeyFor(profileId));
  return val && typeof val === "object" ? val : null;
}

export function hasMeaningfulDraftContent(state: ProposalState): boolean {
  if (!state) return false;
  if ((state.client_name || "").trim() || (state.plan_name || "").trim()) return true;
  if ((state.advisor_note || "").trim() || (state.advisor_note_bm || "").trim()) return true;
  if (Array.isArray(state.matrix_rows) && state.matrix_rows.length > 0) return true;
  if (
    Array.isArray(state.options) &&
    state.options.some((o) => o.monthly_myr !== "" || o.annual_myr !== "" || o.sum_covered_myr !== "")
  ) {
    return true;
  }
  return false;
}

export async function saveDraft(state: ProposalState, profileId = getActiveProfileId()): Promise<boolean> {
  if (profileId === GUEST_PROFILE_ID || isSharedPcMode()) return true;
  if (!hasMeaningfulDraftContent(state)) return true;
  const entry: DraftEntry = {
    savedAt: Date.now(),
    clientLabel: (state.client_name || "").trim() || "Untitled Client",
    planLabel: (state.plan_name || "").trim() || "Draft Proposal",
    state: structuredClone(state),
  };
  return idbSet(draftKeyFor(profileId), entry);
}

export async function loadDraft(profileId = getActiveProfileId()): Promise<DraftEntry | null> {
  if (profileId === GUEST_PROFILE_ID || isSharedPcMode()) return null;
  const val = await idbGet<DraftEntry>(draftKeyFor(profileId));
  if (!val || typeof val !== "object" || !val.state || typeof val.savedAt !== "number") return null;
  return val;
}

export async function clearDraft(profileId = getActiveProfileId()): Promise<void> {
  await idbDel(draftKeyFor(profileId));
}

export async function listSavedQuotes(profileId = getActiveProfileId()): Promise<SavedQuoteEntry[]> {
  if (profileId === GUEST_PROFILE_ID) return [];
  const list = await idbGet<SavedQuoteEntry[]>(libraryKeyFor(profileId));
  return Array.isArray(list) ? [...list].sort((a, b) => b.updated_at - a.updated_at) : [];
}

async function writeSavedQuotes(list: SavedQuoteEntry[], profileId: string): Promise<boolean> {
  if (profileId === GUEST_PROFILE_ID) return false;
  return idbSet(libraryKeyFor(profileId), list);
}

export interface SaveQuoteResult {
  entry: SavedQuoteEntry | null;
  saved: boolean;
  renamedFrom?: string;
  reason?: "guest" | "quota";
}

export async function saveQuoteToLibrary(
  state: ProposalState,
  customTitle?: string,
  profileId = getActiveProfileId(),
  options?: { overwrite?: boolean },
): Promise<SaveQuoteResult> {
  if (profileId === GUEST_PROFILE_ID) {
    return { entry: null, saved: false, reason: "guest" };
  }
  const list = await listSavedQuotes(profileId);
  const baseTitle =
    (customTitle || "").trim() ||
    `${state.client_name || "Prospect"} - ${state.plan_name || "Quote"}`.trim();
  const existingIdx = list.findIndex((item) => item.title.toLowerCase() === baseTitle.toLowerCase());
  let title = baseTitle;
  let renamedFrom: string | undefined;
  let entry: SavedQuoteEntry;
  if (options?.overwrite && existingIdx >= 0) {
    entry = {
      id: list[existingIdx].id,
      title,
      client_name: state.client_name || "",
      plan_name: state.plan_name || "",
      updated_at: Date.now(),
      state: structuredClone(state),
    };
    list[existingIdx] = entry;
  } else {
    if (existingIdx >= 0) {
      const taken = new Set(list.map((item) => item.title.toLowerCase()));
      let n = 2;
      while (taken.has(`${baseTitle} (${n})`.toLowerCase())) n++;
      title = `${baseTitle} (${n})`;
      renamedFrom = baseTitle;
    }
    entry = {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title,
      client_name: state.client_name || "",
      plan_name: state.plan_name || "",
      updated_at: Date.now(),
      state: structuredClone(state),
    };
    list.unshift(entry);
  }
  const saved = await writeSavedQuotes(list.slice(0, 60), profileId);
  return { entry, saved, renamedFrom, reason: saved ? undefined : "quota" };
}

export async function deleteQuoteFromLibrary(id: string, profileId = getActiveProfileId()): Promise<void> {
  const list = await listSavedQuotes(profileId);
  await writeSavedQuotes(list.filter((item) => item.id !== id), profileId);
}
