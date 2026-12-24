export type ProductLine = "takaful" | "conventional";
export type Orientation = "portrait" | "landscape";
export type DocLang = "en" | "bm";
export type PlanThemeId =
  "auto" | "signature" | "evolusi" | "shield" | "chinta" | "megaplus" | "nova" | "majestik" | "multi";

export interface PlanTheme {
  id: Exclude<PlanThemeId, "auto">;
  name: string;
  bannerBg: string;
  bannerText: string;
  featBg: string;
  featText: string;
  headerBg: string;
  headerText: string;
  recHeaderBg: string;
  secBg: string;
  secText: string;
  khairatBg: string;
  khairatText: string;
  rowTint: string;
  border: string;
  accent: string;
}

export interface RiderItem {
  name: string;
  sum_covered_myr: number | "";
  monthly_myr: number | string;
  annual_myr: number | string;
  coverage_term_years?: number | null;
  catalogId?: string;
  unmapped?: boolean;
}

export interface DetectedRuleSummary {
  ruleId: string;
  severity: "warning" | "info" | "promo";
  title_en: string;
  title_bm: string;
  body_en: string;
  body_bm: string;
  matchedKeyword: string;
  snippet: string;
  page: number;
}

export interface DebugLayoutHeaderMeta {
  label: string;
  x: number;
  y: number;
}

export interface ParsedDebugMeta {
  pageCount: number;
  benefitHeaders: DebugLayoutHeaderMeta[];
  cashValueHeaders: DebugLayoutHeaderMeta[];
}

export interface CashValueRow {
  year: number;
  age: number;
  total_paid_myr: number;
  low_scenario_myr: number;
  high_scenario_myr: number;
  pia_high_myr?: number;
  pua_high_myr?: number;
}

export interface CashValueMilestone {
  milestone: string;
  total_paid_myr: number;
  low_scenario_myr: number;
  high_scenario_myr: number;
}

export interface SurrenderAccounts {
  year: number;
  piaX: number;
  piaY: number;
  puaX: number;
  puaY: number;
}

export interface MajestikMeta {
  surrender?: SurrenderAccounts[];
  basic_annual_myr: number;
  basic_total_myr?: number;
  maturity_booster_myr: number | null;
  maturity_total_low_myr: number | null;
  maturity_total_high_myr: number | null;
  ib_bands?: Array<{ start: number; end: number; amount: number }>;
  eeb_bands?: Array<{ year: number; amount: number }>;
}

export interface ParsedQuotation {
  filename: string;
  client_name: string;
  age: number | "";
  gender: string;
  smoker: string;
  occupation_class: string;
  product_line: ProductLine;
  plan_name: string;
  plan_theme: Exclude<PlanThemeId, "auto" | "multi">;
  plan_type_label: string;
  payment_term: string;
  payment_term_years: number | null;
  coverage_term: string;
  coverage_term_years: number | null;
  illustration_date: string;
  sum_covered_myr: number;
  monthly_myr: number;
  annual_myr: number;
  medical_annual_limit: string;
  medical_deductible: string;
  majestik_meta: MajestikMeta | null;
  highlights: string[];
  riders: RiderItem[];
  cash_value_projection: CashValueMilestone[];
  all_cash_values: CashValueRow[];
  missing_fields: string[];
  raw_preview: string;
  detected_rules?: DetectedRuleSummary[];
  debug_meta?: ParsedDebugMeta;
}

export interface OptionItem {
  label: string;
  plan_name?: string;
  plan_theme?: Exclude<PlanThemeId, "auto" | "multi">;
  sum_covered_myr: number | "";
  monthly_myr: number | "";
  annual_myr: number | "";
  payment_term?: string;
  payment_term_years?: number | null;
  coverage_term?: string;
  coverage_term_years?: number | null;
  medical_annual_limit?: string;
  medical_deductible?: string;
  majestik_meta?: MajestikMeta | null;
  recommended: boolean;
  hidden?: boolean;
  highlights?: string[];
  promo_note?: string;
  riders?: RiderItem[];
  cash_value_projection?: CashValueMilestone[];
  all_cash_values?: CashValueRow[];
  source_filename?: string;
}

export interface MatrixRow {
  section: string;
  label: string;
  values: string[];
  merge_same?: boolean;
  catalogId?: string;
  unmapped?: boolean;
}

export interface CustomField {
  label: string;
  value: string;
}

export interface ProposalState {
  orientation: Orientation;
  doc_lang?: DocLang;
  client_name: string;
  age: number | "";
  gender: string;
  smoker: string;
  occupation_class: string;
  product_line: ProductLine;
  plan_name: string;
  plan_theme: PlanThemeId;
  is_multi_plan?: boolean;
  comparison_title?: string;
  plan_type_label?: string;
  payment_term: string;
  coverage_term: string;
  illustration_date: string;
  meeting_slot_en: string;
  meeting_slot_bm: string;
  advisor_name?: string;
  show_prepared_by?: boolean;
  concept_frame_key?: string;
  advisor_note: string;
  advisor_note_bm?: string;
  campaign_banner: string;
  campaign_banner_bm: string;
  show_branding?: boolean;
  show_pillars?: boolean;
  agency_phone?: string;
  agency_address?: string;
  custom_ge_logo?: string;
  custom_il_logo?: string;
  show_cash_value?: boolean;
  cash_value_years?: string;
  custom_fields: CustomField[];
  options: OptionItem[];
  matrix_rows: MatrixRow[];
  riders?: RiderItem[];
  cash_value_projection?: CashValueMilestone[];
  parse_warnings?: string[];
  detected_rules?: DetectedRuleSummary[];
  raw_preview?: string;
}

export interface ComplianceFinding {
  severity: "error" | "warning";
  code: string;
  message: string;
  match: string;
}

export interface ComplianceReport {
  status: "PASS" | "WARN" | "FAIL";
  product_line: ProductLine;
  error_count: number;
  warning_count: number;
  findings: ComplianceFinding[];
}

export interface BrandAssets {
  greatEasternPng: string;
  iconLegacyPng: string;
  greatEasternW: number;
  greatEasternH: number;
  iconLegacyW: number;
  iconLegacyH: number;
  defaultAgencyPhone: string;
  defaultAgencyAddress: string;
}
