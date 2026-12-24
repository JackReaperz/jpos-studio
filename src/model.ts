import * as v from "valibot";

const text = v.string();
const amount = v.union([v.literal(""), v.number()]);
const cost = v.union([text, v.number()]);
const themes = ["signature", "evolusi", "shield", "chinta", "megaplus", "nova", "majestik"] as const;
const rider = v.object({
  name: text,
  sum_covered_myr: amount,
  monthly_myr: cost,
  annual_myr: cost,
  coverage_term_years: v.nullish(v.number()),
  catalogId: v.optional(text),
  unmapped: v.optional(v.boolean()),
});
const detectedRule = v.object({
  ruleId: text,
  severity: v.picklist(["warning", "info", "promo"]),
  title_en: text,
  title_bm: text,
  body_en: text,
  body_bm: text,
  matchedKeyword: text,
  snippet: text,
  page: v.number(),
});
const maturity = v.object({
  surrender: v.optional(
    v.array(v.object({ year: v.number(), piaX: v.number(), piaY: v.number(), puaX: v.number(), puaY: v.number() })),
  ),
  ib_bands: v.optional(v.array(v.object({ start: v.number(), end: v.number(), amount: v.number() }))),
  eeb_bands: v.optional(v.array(v.object({ year: v.number(), amount: v.number() }))),
  basic_annual_myr: v.number(),
  basic_total_myr: v.optional(v.number()),
  maturity_booster_myr: v.nullable(v.number()),
  maturity_total_high_myr: v.nullable(v.number()),
  maturity_total_low_myr: v.nullable(v.number()),
});
const projection = {
  total_paid_myr: v.number(),
  low_scenario_myr: v.number(),
  high_scenario_myr: v.number(),
};
const milestones = v.array(v.object({ ...projection, milestone: text }));
const option = v.object({
  label: text,
  recommended: v.boolean(),
  monthly_myr: amount,
  annual_myr: amount,
  sum_covered_myr: amount,
  plan_theme: v.optional(v.picklist(themes)),
  hidden: v.optional(v.boolean()),
  highlights: v.optional(v.array(text)),
  riders: v.optional(v.array(rider)),
  coverage_term: v.optional(text),
  plan_name: v.optional(text),
  payment_term: v.optional(text),
  source_filename: v.optional(text),
  coverage_term_years: v.nullish(v.number()),
  payment_term_years: v.nullish(v.number()),
  medical_annual_limit: v.optional(text),
  medical_deductible: v.optional(text),
  majestik_meta: v.nullish(maturity),
  promo_note: v.optional(text),
  cash_value_projection: v.optional(milestones),
  all_cash_values: v.optional(
    v.array(
      v.object({
        ...projection,
        year: v.number(),
        age: v.number(),
        pia_high_myr: v.optional(v.number()),
        pua_high_myr: v.optional(v.number()),
      }),
    ),
  ),
});
const row = v.object({
  section: text,
  label: text,
  values: v.array(text),
  merge_same: v.optional(v.boolean()),
  catalogId: v.optional(text),
  unmapped: v.optional(v.boolean()),
});
const logo = v.optional(v.pipe(text, v.regex(/^(?:data:image\/[\w.+-]+;base64,[\w+/=]+)?$/)));
export const proposalSchema = v.pipe(
  v.object({
    orientation: v.picklist(["portrait", "landscape"]),
    doc_lang: v.optional(v.picklist(["en", "bm"]), "en"),
    product_line: v.picklist(["conventional", "takaful"]),
    client_name: text,
    age: amount,
    gender: text,
    smoker: text,
    occupation_class: text,
    plan_name: text,
    plan_theme: v.picklist([...themes, "auto", "multi"] as const),
    is_multi_plan: v.optional(v.boolean()),
    comparison_title: v.optional(text),
    parse_warnings: v.optional(v.array(text)),
    detected_rules: v.optional(v.array(detectedRule)),
    plan_type_label: v.optional(text),
    payment_term: text,
    coverage_term: text,
    illustration_date: text,
    meeting_slot_en: text,
    meeting_slot_bm: text,
    campaign_banner: text,
    campaign_banner_bm: text,
    advisor_note: text,
    advisor_note_bm: v.optional(text),
    concept_frame_key: v.optional(text),
    advisor_name: v.optional(text),
    show_prepared_by: v.optional(v.boolean()),
    agency_phone: v.optional(text),
    agency_address: v.optional(text),
    custom_ge_logo: logo,
    custom_il_logo: logo,
    show_branding: v.optional(v.boolean()),
    show_pillars: v.optional(v.boolean()),
    show_cash_value: v.optional(v.boolean()),
    cash_value_years: v.optional(text),
    custom_fields: v.array(v.object({ label: text, value: text })),
    matrix_rows: v.array(row),
    options: v.pipe(v.array(option), v.minLength(1), v.maxLength(5)),
    raw_preview: v.optional(text),
    riders: v.optional(v.array(rider)),
    cash_value_projection: v.optional(milestones),
  }),
  v.check((p) => p.matrix_rows.every((r) => r.values.length === p.options.length), "Inconsistent comparison columns"),
);
const required = v.pipe(text, v.trim(), v.nonEmpty());
const positive = v.pipe(v.number(), v.gtValue(0));
export const identity = v.object({
  client_name: required,
  age: positive,
  gender: required,
  smoker: required,
  occupation_class: required,
  product_line: v.picklist(["conventional", "takaful"]),
  plan_name: required,
  payment_term: required,
  payment_term_years: positive,
  illustration_date: v.pipe(text, v.isoDate()),
  coverage_term_years: positive,
  monthly_myr: positive,
  annual_myr: positive,
});
