import i18next from "i18next";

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
