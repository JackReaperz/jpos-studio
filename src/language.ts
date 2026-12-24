import i18next from "i18next";
import type { DocLang } from "./types";

const language = i18next.createInstance();
void language.init({
  initAsync: false,
  lng: "en",
  fallbackLng: "en",
  resources: {
    en: {
      translation: {
        pick: "my pick",
        recommended: "Recommended",
        month: "mo",
        year: "yr",
        heading: "Your protection options",
        cover: "Sum covered",
        assured: "Sum assured",
        disclaimer: "For illustration only. Terms depend on underwriting, waiting periods and the official PDS.",
      },
    },
    ms: {
      translation: {
        pick: "cadangan saya",
        recommended: "Cadangan",
        month: "bln",
        year: "thn",
        heading: "Pilihan perlindungan anda",
        cover: "Jumlah perlindungan",
        assured: "Jumlah diinsuranskan",
        disclaimer: "Untuk ilustrasi sahaja. Tertakluk kepada pengunderaitan, tempoh menunggu dan PDS rasmi.",
        sections: {
          "PLAN OVERVIEW": "RINGKASAN PELAN",
          "PROTECTION & BENEFITS": "PERLINDUNGAN & MANFAAT",
          "BENEFIT & FEATURES": "MANFAAT & CIRI-CIRI",
          "MEDICAL & HOSPITALIZATION": "PERUBATAN & HOSPITAL",
          "PROJECTED CASH VALUE (SCENARIO Y) (NON-GUARANTEED)": "NILAI TUNAI DIJANGKA (SENARIO Y) (TIDAK DIJAMIN)",
          "PROJECTED CASH VALUE @ 5% P_A_ (NON-GUARANTEED)": "NILAI TUNAI DIJANGKA @ 5% SETAHUN (TIDAK DIJAMIN)",
        },
      },
    },
  },
});

export const translate = (lang: string) => language.getFixedT(lang === "bm" ? "ms" : "en");

export const CONCEPT_FRAMES: Record<string, { en: string; bm: string }> = {
  circle_of_life: {
    en: "Circle of Life: Everything you work hard for depends on one engine, your income. Protecting that income keeps your commitments, lifestyle, and family plans steady even if health stops you from working.",
    bm: "Circle of Life: Segala komitmen dan impian keluarga bergantung pada satu enjin utama iaitu pendapatan anda. Perlindungan ini memastikan aliran kewangan terus stabil walaupun kesihatan terjejas.",
  },
  med_protect: {
    en: "Medical Protection: A medical card is not only about paying hospital bills, it keeps your hard-earned savings intact when unexpected medical costs hit (terms and waiting periods follow official PDS).",
    bm: "Perlindungan Perubatan: Kad perubatan bukan sekadar membayar bil hospital, ia melindungi simpanan anda daripada habis apabila kos rawatan tidak dijangka berlaku (tertakluk kepada PDS rasmi).",
  },
  emergency_vs_takaful: {
    en: "Emergency Fund vs Takaful: Savings and protection have different jobs. Your emergency fund handles short-term hiccups; Takaful absorbs major medical or critical illness shocks so years of savings stay untouched.",
    bm: "Dana Kecemasan vs Takaful: Simpanan dan perlindungan mempunyai peranan berbeza. Dana kecemasan untuk keperluan segera, manakala Takaful menanggung risiko besar agar simpanan bertahun tidak terusik.",
  },
  debt_cancel: {
    en: "Debt Cancellation: Having debt is normal for working adults. The real question is what happens to those loans and monthly commitments if income stops. This plan creates instant funds so your family keeps the assets, not the debt.",
    bm: "Pelupusan Hutang (Debt Cancellation): Mempunyai komitmen adalah perkara biasa. Persoalannya siapa yang menanggung bayaran bulanan jika pendapatan terhenti. Pelan ini menyediakan dana segera supaya keluarga mewarisi aset, bukan hutang.",
  },
  fathers_concept: {
    en: "Father's Concept (Income Protection): A medical card pays the hospital, not household bills. Protecting 5 to 10 years of income makes sure the monthly paycheck keeps arriving for the people counting on you.",
    bm: "Konsep Perlindungan Pendapatan: Kad perubatan membayar pihak hospital, bukan bil rumah dan belanja dapur. Perlindungan pendapatan 5 hingga 10 tahun memastikan keluarga terus terjaga.",
  },
  life_four_needs: {
    en: "L.I.F.E. Four Needs: Structured protection covering Liabilities (debts), Income replacement, Final expenses, and Education funding so no major gap is left behind.",
    bm: "Konsep L.I.F.E.: Perlindungan menyeluruh yang merangkumi Liabiliti (hutang), Penggantian Pendapatan, Kos Akhir, dan Dana Pendidikan anak-anak.",
  },
  roots_trees: {
    en: "Roots & Trees (Wealth Building & Retirement): While you are working, you build the tree. Later in life, the tree provides shade and stability. Projected cash values are non-guaranteed and follow official PDS.",
    bm: "Roots & Trees (Pembinaan Aset & Persaraan): Semasa bekerja, kita membina pokok. Di usia persaraan, pokok itu memberi teduhan kewangan. Nilai tunai unjuran adalah tidak dijamin dan tertakluk kepada PDS rasmi.",
  },
  flow_of_water: {
    en: "Flow of Water (Wealth Distribution & Hibah): Having assets and having fast cash available when family needs it are two different things. Hibah provides immediate liquidity straight to beneficiaries without estate delays.",
    bm: "Flow of Water (Agihan Harta & Hibah): Mempunyai aset dan mempunyai tunai segera adalah dua perkara berbeza. Hibah memberi kecairan tunai terus kepada penerima tanpa menunggu proses pembahagian harta pusaka yang panjang.",
  },
  education_fund: {
    en: "Education Funding: Sets aside a disciplined path for your child's tertiary education while protecting the plan with waiver benefits so their studies stay on track no matter what happens.",
    bm: "Dana Pendidikan: Membina tabung pendidikan anak secara berdisiplin dengan perlindungan pengecualian caruman agar masa depan pelajaran mereka kekal terjamin.",
  },
  co_medical: {
    en: "Company Medical Layer 2: Keep your employer card as Layer 1 and pair a personal RM3k/RM20k deductible backup (which auto-drops at age 60) so coverage stays with you if you change jobs or retire.",
    bm: "Sandaran Perubatan Syarikat (Lapisan Kedua): Kekalkan kad syarikat sebagai lapisan pertama dan miliki kad peribadi berdeduktibel (turun automatik pada umur 60) supaya perlindungan kekal milik anda.",
  },
  biz_owner: {
    en: "Business & Income Engine: Without employer sick leave or group cover, personal CI cash plus medical protection shields both household commitments and business cashflow.",
    bm: "Pemilik Perniagaan: Tanpa cuti sakit bergaji atau kad syarikat, perlindungan penyakit kritikal dan perubatan peribadi melindungi aliran tunai rumah serta perniagaan.",
  },
  majestik: {
    en: "Disciplined Goal Saver (i-Great Majestik): Fixed contribution term with Guaranteed Issuance Offer (GIO) and yearly boosters when paid on time (subject to terms in PDS).",
    bm: "Simpanan Matlamat Berdisiplin (i-Great Majestik): Tempoh sumbangan tetap dengan Tawaran Pengeluaran Terjamin (GIO) serta penggalak tahunan mengikut terma PDS.",
  },
};

const EXACT_ROW_LABELS_BM: Record<string, string> = {
  "plan maturity age": "Umur Matang Pelan",
  "plan maturity / term": "Tempoh / Matang Pelan",
  "term of contribution": "Tempoh Sumbangan",
  "total contribution": "Jumlah Sumbangan",
  "total basic contribution": "Jumlah Sumbangan Asas",
  "death / total permanent disability": "Kematian / Hilang Upaya Kekal Menyeluruh",
  "death or total permanent disability": "Kematian atau Hilang Upaya Kekal Menyeluruh",
  "death or tpd (hibah)": "Kematian atau TPD (Hibah)",
  "death / tpd": "Kematian / TPD",
  "critical illness": "Penyakit Kritikal",
  "critical illness (50 illnesses)": "Penyakit Kritikal (50 Penyakit)",
  "critical illness coverage (50 illnesses)": "Perlindungan Penyakit Kritikal (50 Penyakit)",
  "critical illness (50 illnesses, non-accelerating)": "Penyakit Kritikal (50 Penyakit, Tidak Mengurangkan Asas)",
  "early lifetime ci": "Penyakit Kritikal Awal Sepanjang Hayat",
  "early lifetime ci (45 illnesses)": "Penyakit Kritikal Awal Sepanjang Hayat (45 Penyakit)",
  "early critical illness (multi-claim)": "Penyakit Kritikal Awal (Tuntutan Berganda)",
  "waiver of contribution": "Pengecualian Sumbangan",
  "waiver of contribution (ci / tpd)": "Pengecualian Sumbangan (CI / TPD)",
  "waiver of premium": "Pengecualian Premium",
  "waiver of premium (ci / tpd)": "Pengecualian Premium (CI / TPD)",
  "room & board": "Bilik & Penginapan",
  "deductible": "Deduktibel",
  "deductible (per certificate year)": "Deduktibel (Setiap Tahun Sijil)",
  "deductible (per disability)": "Deduktibel (Setiap Hilang Upaya)",
  "annual limit": "Had Tahunan",
  "annual limit / lifetime limit": "Had Tahunan / Had Seumur Hidup",
  "overall limit (oml)": "Had Keseluruhan (OML)",
  "outpatient benefits": "Manfaat Pesakit Luar",
  "hospital cash allowance": "Elaun Tunai Hospital",
  "accident protection (pa)": "Perlindungan Kemalangan (PA)",
  "khairat kematian": "Khairat Kematian",
  "khairat kematian / compassionate": "Khairat Kematian / Manfaat Ehsan",
  "khairat kematian / death benefit": "Khairat Kematian / Manfaat Kematian",
  "compassionate death benefit": "Manfaat Kematian Ehsan",
  "total maturity benefit": "Jumlah Manfaat Matang",
  "total maturity benefit (incl. maturity booster)": "Jumlah Manfaat Matang (termasuk Penggalak Matang)",
  "death - during hajj / umrah (200%)": "Kematian - Semasa Haji / Umrah (200%)",
  "accidental death - malaysia": "Kematian Akibat Kemalangan - Malaysia",
  "accidental death - public conveyance": "Kematian Akibat Kemalangan - Pengangkutan Awam",
  "accidental death - outside malaysia": "Kematian Akibat Kemalangan - Luar Malaysia",
  "yearly cash payouts (investment booster)": "Bayaran Tunai Tahunan (Penggalak Pelaburan)",
  "early enhancer bonus (yr 1 - 2)": "Bonus Peningkatan Awal (Thn 1 - 2)",
  "additional maturity booster": "Penggalak Matang Tambahan",
};

const EXACT_CUSTOM_LABELS_BM: Record<string, string> = {
  "early ci cap": "Had Penyakit Kritikal Awal",
  "accelerated ci notice": "Nota Penyakit Kritikal Dipercepat",
  "juvenile lien notice": "Nota Lien Juvana",
  "deductible / co-takaful notice": "Nota Deduktibel / Ko-Takaful",
  "campaign / promo highlight": "Info Kempen / Promosi",
};

const EXACT_CUSTOM_VALUES_BM: Record<string, string> = {
  "severity 25% up to rm50,000 | severity 50% up to rm100,000":
    "Tahap 25% sehingga RM50,000 | Tahap 50% sehingga RM100,000",
  "claims under an accelerating ci rider reduce the basic death/tpd sum covered.":
    "Tuntutan di bawah rider CI dipercepat akan mengurangkan Jumlah Perlindungan Asas Kematian/HUPK.",
  "juvenile lien applies for children below age 5 (reduced payout percentage in early years per official pds).":
    "Lien juvana terpakai untuk kanak-kanak bawah Umur 5 tahun (peratusan bayaran berperingkat mengikut PDS rasmi).",
  "deductible or co-takaful sharing applies before full medical reimbursement (refer to official pds).":
    "Deduktibel atau perkongsian ko-takaful terpakai sebelum bayaran penuh hospital (rujuk PDS rasmi).",
  "promotional campaign terms detected in illustration. verify eligibility window with official campaign memo.":
    "Terma kempen promosi dikesan dalam ilustrasi. Sahkan tempoh kelayakan dengan memo kempen rasmi.",
};

export function translateRowLabel(label: string, lang: DocLang): string {
  const s = String(label || "").trim();
  if (lang !== "bm" || !s) return s;

  const exact = EXACT_ROW_LABELS_BM[s.toLowerCase()];
  if (exact) return exact;

  const cvMatch = s.match(/^Year\s+(\d+)\s+Cash\s+Value$/i);
  if (cvMatch) return `Nilai Tunai Tahun ${cvMatch[1]}`;

  const survMatch = s.match(/^Year\s+(\d+)\s+Surrender\s+Value\s*\(([^)]+)\)$/i);
  if (survMatch) return `Nilai Serahan Tahun ${survMatch[1]} (${survMatch[2]})`;

  const survPlainMatch = s.match(/^Year\s+(\d+)\s+Surrender\s+Value$/i);
  if (survPlainMatch) return `Nilai Serahan Tahun ${survPlainMatch[1]}`;

  if (/^Total\s+Maturity\s+Benefit\b/i.test(s)) {
    return s
      .replace(/^Total\s+Maturity\s+Benefit/i, "Jumlah Manfaat Matang")
      .replace(/incl\.\s*Maturity\s+Booster/i, "termasuk Penggalak Matang");
  }

  return s;
}

export function translateMetaValue(val: string, lang: DocLang): string {
  const s = String(val || "").trim();
  if (lang !== "bm" || !s) return s;

  if (/^Male$/i.test(s)) return "Lelaki";
  if (/^Female$/i.test(s)) return "Perempuan";

  const classMatch = s.match(/^Class\s+(\d+[A-Z]?)$/i);
  if (classMatch) return `Kelas ${classMatch[1]}`;

  if (/^Regular\s+Monthly$/i.test(s)) return "Bulanan Tetap";
  if (/^Regular\s+Annual(?:ly)?$/i.test(s)) return "Tahunan Tetap";
  if (/^Regular\s+Quarterly$/i.test(s)) return "Suku Tahunan Tetap";
  if (/^Regular\s+Semi[-\s]?Annual(?:ly)?$/i.test(s)) return "Separuh Tahunan Tetap";

  const limitedPay = s.match(/^(\d+)-Year\s+Pay(?:\s*\(([^)]+)\))?$/i);
  if (limitedPay) {
    const mode = limitedPay[2]
      ? limitedPay[2]
          .replace(/^Monthly$/i, "Bulanan")
          .replace(/^Annual(?:ly)?$/i, "Tahunan")
          .replace(/^Quarterly$/i, "Suku Tahunan")
      : "";
    return mode ? `Bayaran ${limitedPay[1]} Tahun (${mode})` : `Bayaran ${limitedPay[1]} Tahun`;
  }

  return translateCommonPhrase(s, lang);
}

export function translateSectionLabel(section: string, lang: DocLang): string {
  const s = String(section || "Protection & Benefits").trim();
  if (lang !== "bm") return s;
  return translate(lang)("sections." + s.toUpperCase().replaceAll(".", "_"), { defaultValue: s });
}

export function translateCommonPhrase(val: string, lang: DocLang): string {
  const s = String(val || "").trim();
  if (lang !== "bm" || !s) return s;

  let out = s;
  out = out.replace(/(\d+)\s+Years?\s*\(Up\s+to\s+Age\s+(\d+)\)/gi, "$1 Tahun (Sehingga Umur $2)");
  out = out.replace(/\bAt\s+Age\s+(\d+)\s*\(Auto-Extend\s+to\s+(\d+)\)/gi, "Pada Umur $1 (Lanjutan Auto ke $2)");
  out = out.replace(/\bTo\s+Age\s+(\d+)\s*\((?:Auto-)?Extend\s+to\s+(\d+)\)/gi, "Sehingga Umur $1 (Lanjutan ke $2)");
  out = out.replace(/\bAge\s+(\d+)\s*\(Auto-Extend\s+(\d+)\)/gi, "Umur $1 (Lanjutan Auto $2)");
  out = out.replace(/\bUp\s+to\s+Age\s+(\d+)\b/gi, "Sehingga Umur $1");
  out = out.replace(/\b(\d+)\s+Years?\s+Term\b/gi, "Tempoh $1 Tahun");
  out = out.replace(/\b(\d+)\s+Years?\b/gi, "$1 Tahun");
  out = out.replace(/\bZero\s+Deductible\b/gi, "Tiada Deduktibel");
  out = out.replace(/\bCertificate\s+Year\b/gi, "Tahun Sijil");
  out = out.replace(/\bPolicy\s+Year\b/gi, "Tahun Polisi");
  out = out.replace(/\bNo\s+Lifetime\s+Limit\b/gi, "Tiada Had Seumur Hidup");
  out = out.replace(/\bNot\s+Included\b/gi, "Tidak Termasuk");
  out = out.replace(/\bIncluded\b/gi, "Termasuk");
  out = out.replace(/\/Day\b/gi, "/Hari");
  out = out.replace(/\/mo\b/gi, "/bln");
  out = out.replace(/\/yr\b/gi, "/thn");
  out = out.replace(/\/year\b/gi, "/tahun");
  return out;
}

export function translateMatrixValue(val: string, lang: DocLang): string {
  const s = String(val || "");
  if (lang !== "bm" || !s.trim()) return s;
  return s
    .split("\n")
    .map((line) => translateCommonPhrase(line, lang))
    .join("\n");
}

export function translateOptionLabel(label: string, lang: DocLang): string {
  const s = String(label || "").trim();
  if (lang !== "bm" || !s) return s;

  return s
    .replace(/^Option\b/i, "Pilihan")
    .replace(/\bCore\b/g, "Teras")
    .replace(/\bBalanced\b/g, "Seimbang")
    .replace(/\bEnhanced\b/g, "Dipertingkat")
    .replace(/\bMax\s+Shield\b/g, "Perlindungan Maksimum")
    .replace(/\bRecommended\b/g, "Cadangan");
}

export function translateCustomLabel(label: string, lang: DocLang): string {
  const s = String(label || "").trim();
  if (lang !== "bm" || !s) return s;
  return EXACT_CUSTOM_LABELS_BM[s.toLowerCase()] || s;
}

export function translateCustomValue(value: string, lang: DocLang): string {
  const s = String(value || "").trim();
  if (lang !== "bm" || !s) return s;
  const normalized = s.toLowerCase().replace(/\s+/g, " ");
  if (EXACT_CUSTOM_VALUES_BM[normalized]) return EXACT_CUSTOM_VALUES_BM[normalized];
  return translateCommonPhrase(s, lang);
}
