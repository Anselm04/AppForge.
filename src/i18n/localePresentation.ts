export type ScriptKey =
  | "latin"
  | "arabic"
  | "armenian"
  | "bengali"
  | "cyrillic"
  | "devanagari"
  | "ethiopic"
  | "georgian"
  | "greek"
  | "gujarati"
  | "gurmukhi"
  | "han"
  | "hebrew"
  | "japanese"
  | "korean"
  | "kannada"
  | "khmer"
  | "lao"
  | "malayalam"
  | "meetei"
  | "myanmar"
  | "odia"
  | "sinhala"
  | "tamil"
  | "telugu"
  | "thai"
  | "thaana";

type ScriptFont = {
  /** CSS font-family stack applied to the document for this script. */
  stack: string;
  /** Google Fonts family name, when the script needs a webfont. */
  googleFamily?: string;
};

const LATIN_TAIL = "Inter, Sora, ui-sans-serif, system-ui, sans-serif";

/**
 * One entry per writing system. Latin keeps the existing AppForge typography;
 * every other script gets its Noto family first and the Latin stack as a
 * fallback so embedded Latin words (product names, URLs) still look right.
 */
export const SCRIPT_FONTS: Record<ScriptKey, ScriptFont> = {
  latin: { stack: LATIN_TAIL },
  arabic: {
    stack: `"Noto Sans Arabic", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Arabic",
  },
  armenian: {
    stack: `"Noto Sans Armenian", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Armenian",
  },
  bengali: {
    stack: `"Noto Sans Bengali", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Bengali",
  },
  cyrillic: { stack: `"Noto Sans", ${LATIN_TAIL}`, googleFamily: "Noto Sans" },
  devanagari: {
    stack: `"Noto Sans Devanagari", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Devanagari",
  },
  ethiopic: {
    stack: `"Noto Sans Ethiopic", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Ethiopic",
  },
  georgian: {
    stack: `"Noto Sans Georgian", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Georgian",
  },
  greek: { stack: `"Noto Sans", ${LATIN_TAIL}`, googleFamily: "Noto Sans" },
  gujarati: {
    stack: `"Noto Sans Gujarati", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Gujarati",
  },
  gurmukhi: {
    stack: `"Noto Sans Gurmukhi", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Gurmukhi",
  },
  han: { stack: `"Noto Sans SC", ${LATIN_TAIL}`, googleFamily: "Noto Sans SC" },
  hebrew: {
    stack: `"Noto Sans Hebrew", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Hebrew",
  },
  japanese: {
    stack: `"Noto Sans JP", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans JP",
  },
  korean: {
    stack: `"Noto Sans KR", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans KR",
  },
  kannada: {
    stack: `"Noto Sans Kannada", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Kannada",
  },
  khmer: {
    stack: `"Noto Sans Khmer", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Khmer",
  },
  lao: {
    stack: `"Noto Sans Lao", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Lao",
  },
  malayalam: {
    stack: `"Noto Sans Malayalam", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Malayalam",
  },
  meetei: {
    stack: `"Noto Sans Meetei Mayek", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Meetei Mayek",
  },
  myanmar: {
    stack: `"Noto Sans Myanmar", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Myanmar",
  },
  odia: {
    stack: `"Noto Sans Oriya", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Oriya",
  },
  sinhala: {
    stack: `"Noto Sans Sinhala", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Sinhala",
  },
  tamil: {
    stack: `"Noto Sans Tamil", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Tamil",
  },
  telugu: {
    stack: `"Noto Sans Telugu", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Telugu",
  },
  thai: {
    stack: `"Noto Sans Thai", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Thai",
  },
  thaana: {
    stack: `"Noto Sans Thaana", ${LATIN_TAIL}`,
    googleFamily: "Noto Sans Thaana",
  },
};

type Presentation = { flag: string; englishName: string; script: ScriptKey };

/**
 * Flag + English name + writing system for every locale in `locales.ts`.
 * Flags follow the common convention of the language's primary country; where a
 * language has no flag of its own the closest official-language country is used.
 */
export const LOCALE_PRESENTATION: Record<string, Presentation> = {
  en: { flag: "🇬🇧", englishName: "English", script: "latin" },
  mi: { flag: "🇳🇿", englishName: "Māori", script: "latin" },
  af: { flag: "🇿🇦", englishName: "Afrikaans", script: "latin" },
  sq: { flag: "🇦🇱", englishName: "Albanian", script: "latin" },
  am: { flag: "🇪🇹", englishName: "Amharic", script: "ethiopic" },
  ar: { flag: "🇸🇦", englishName: "Arabic", script: "arabic" },
  hy: { flag: "🇦🇲", englishName: "Armenian", script: "armenian" },
  az: { flag: "🇦🇿", englishName: "Azerbaijani", script: "latin" },
  eu: { flag: "🇪🇸", englishName: "Basque", script: "latin" },
  be: { flag: "🇧🇾", englishName: "Belarusian", script: "cyrillic" },
  bn: { flag: "🇧🇩", englishName: "Bengali", script: "bengali" },
  bs: { flag: "🇧🇦", englishName: "Bosnian", script: "latin" },
  bg: { flag: "🇧🇬", englishName: "Bulgarian", script: "cyrillic" },
  ca: { flag: "🇦🇩", englishName: "Catalan", script: "latin" },
  ceb: { flag: "🇵🇭", englishName: "Cebuano", script: "latin" },
  zh: { flag: "🇨🇳", englishName: "Chinese (Simplified)", script: "han" },
  es: { flag: "🇪🇸", englishName: "Spanish", script: "latin" },
  co: { flag: "🇫🇷", englishName: "Corsican", script: "latin" },
  hr: { flag: "🇭🇷", englishName: "Croatian", script: "latin" },
  cs: { flag: "🇨🇿", englishName: "Czech", script: "latin" },
  da: { flag: "🇩🇰", englishName: "Danish", script: "latin" },
  nl: { flag: "🇳🇱", englishName: "Dutch", script: "latin" },
  eo: { flag: "🌍", englishName: "Esperanto", script: "latin" },
  et: { flag: "🇪🇪", englishName: "Estonian", script: "latin" },
  fi: { flag: "🇫🇮", englishName: "Finnish", script: "latin" },
  fr: { flag: "🇫🇷", englishName: "French", script: "latin" },
  fy: { flag: "🇳🇱", englishName: "Frisian", script: "latin" },
  gl: { flag: "🇪🇸", englishName: "Galician", script: "latin" },
  ka: { flag: "🇬🇪", englishName: "Georgian", script: "georgian" },
  de: { flag: "🇩🇪", englishName: "German", script: "latin" },
  el: { flag: "🇬🇷", englishName: "Greek", script: "greek" },
  gu: { flag: "🇮🇳", englishName: "Gujarati", script: "gujarati" },
  ht: { flag: "🇭🇹", englishName: "Haitian Creole", script: "latin" },
  ha: { flag: "🇳🇬", englishName: "Hausa", script: "latin" },
  haw: { flag: "🇺🇸", englishName: "Hawaiian", script: "latin" },
  he: { flag: "🇮🇱", englishName: "Hebrew", script: "hebrew" },
  hi: { flag: "🇮🇳", englishName: "Hindi", script: "devanagari" },
  hmn: { flag: "🇱🇦", englishName: "Hmong", script: "latin" },
  hu: { flag: "🇭🇺", englishName: "Hungarian", script: "latin" },
  is: { flag: "🇮🇸", englishName: "Icelandic", script: "latin" },
  ig: { flag: "🇳🇬", englishName: "Igbo", script: "latin" },
  id: { flag: "🇮🇩", englishName: "Indonesian", script: "latin" },
  ga: { flag: "🇮🇪", englishName: "Irish", script: "latin" },
  it: { flag: "🇮🇹", englishName: "Italian", script: "latin" },
  ja: { flag: "🇯🇵", englishName: "Japanese", script: "japanese" },
  jv: { flag: "🇮🇩", englishName: "Javanese", script: "latin" },
  kn: { flag: "🇮🇳", englishName: "Kannada", script: "kannada" },
  kk: { flag: "🇰🇿", englishName: "Kazakh", script: "cyrillic" },
  km: { flag: "🇰🇭", englishName: "Khmer", script: "khmer" },
  rw: { flag: "🇷🇼", englishName: "Kinyarwanda", script: "latin" },
  ko: { flag: "🇰🇷", englishName: "Korean", script: "korean" },
  ku: { flag: "🇮🇶", englishName: "Kurdish", script: "arabic" },
  ky: { flag: "🇰🇬", englishName: "Kyrgyz", script: "cyrillic" },
  lo: { flag: "🇱🇦", englishName: "Lao", script: "lao" },
  la: { flag: "🇻🇦", englishName: "Latin", script: "latin" },
  lv: { flag: "🇱🇻", englishName: "Latvian", script: "latin" },
  lt: { flag: "🇱🇹", englishName: "Lithuanian", script: "latin" },
  lb: { flag: "🇱🇺", englishName: "Luxembourgish", script: "latin" },
  mk: { flag: "🇲🇰", englishName: "Macedonian", script: "cyrillic" },
  mg: { flag: "🇲🇬", englishName: "Malagasy", script: "latin" },
  ms: { flag: "🇲🇾", englishName: "Malay", script: "latin" },
  ml: { flag: "🇮🇳", englishName: "Malayalam", script: "malayalam" },
  mt: { flag: "🇲🇹", englishName: "Maltese", script: "latin" },
  mn: { flag: "🇲🇳", englishName: "Mongolian", script: "cyrillic" },
  my: { flag: "🇲🇲", englishName: "Burmese", script: "myanmar" },
  ne: { flag: "🇳🇵", englishName: "Nepali", script: "devanagari" },
  no: { flag: "🇳🇴", englishName: "Norwegian", script: "latin" },
  ny: { flag: "🇲🇼", englishName: "Chichewa", script: "latin" },
  or: { flag: "🇮🇳", englishName: "Odia", script: "odia" },
  ps: { flag: "🇦🇫", englishName: "Pashto", script: "arabic" },
  fa: { flag: "🇮🇷", englishName: "Persian", script: "arabic" },
  pl: { flag: "🇵🇱", englishName: "Polish", script: "latin" },
  pt: { flag: "🇵🇹", englishName: "Portuguese", script: "latin" },
  pa: { flag: "🇮🇳", englishName: "Punjabi", script: "gurmukhi" },
  ro: { flag: "🇷🇴", englishName: "Romanian", script: "latin" },
  ru: { flag: "🇷🇺", englishName: "Russian", script: "cyrillic" },
  sm: { flag: "🇼🇸", englishName: "Samoan", script: "latin" },
  gd: { flag: "🇬🇧", englishName: "Scottish Gaelic", script: "latin" },
  sr: { flag: "🇷🇸", englishName: "Serbian", script: "cyrillic" },
  st: { flag: "🇱🇸", englishName: "Sesotho", script: "latin" },
  sn: { flag: "🇿🇼", englishName: "Shona", script: "latin" },
  sd: { flag: "🇵🇰", englishName: "Sindhi", script: "arabic" },
  si: { flag: "🇱🇰", englishName: "Sinhala", script: "sinhala" },
  sk: { flag: "🇸🇰", englishName: "Slovak", script: "latin" },
  sl: { flag: "🇸🇮", englishName: "Slovenian", script: "latin" },
  so: { flag: "🇸🇴", englishName: "Somali", script: "latin" },
  ckb: { flag: "🇮🇶", englishName: "Sorani Kurdish", script: "arabic" },
  su: { flag: "🇮🇩", englishName: "Sundanese", script: "latin" },
  sw: { flag: "🇰🇪", englishName: "Swahili", script: "latin" },
  sv: { flag: "🇸🇪", englishName: "Swedish", script: "latin" },
  tl: { flag: "🇵🇭", englishName: "Filipino", script: "latin" },
  tg: { flag: "🇹🇯", englishName: "Tajik", script: "cyrillic" },
  ta: { flag: "🇱🇰", englishName: "Tamil", script: "tamil" },
  tt: { flag: "🇷🇺", englishName: "Tatar", script: "cyrillic" },
  te: { flag: "🇮🇳", englishName: "Telugu", script: "telugu" },
  th: { flag: "🇹🇭", englishName: "Thai", script: "thai" },
  tr: { flag: "🇹🇷", englishName: "Turkish", script: "latin" },
  tk: { flag: "🇹🇲", englishName: "Turkmen", script: "latin" },
  uk: { flag: "🇺🇦", englishName: "Ukrainian", script: "cyrillic" },
  ur: { flag: "🇵🇰", englishName: "Urdu", script: "arabic" },
  ug: { flag: "🇨🇳", englishName: "Uyghur", script: "arabic" },
  uz: { flag: "🇺🇿", englishName: "Uzbek", script: "latin" },
  vi: { flag: "🇻🇳", englishName: "Vietnamese", script: "latin" },
  cy: { flag: "🇬🇧", englishName: "Welsh", script: "latin" },
  xh: { flag: "🇿🇦", englishName: "Xhosa", script: "latin" },
  yi: { flag: "🇮🇱", englishName: "Yiddish", script: "hebrew" },
  yo: { flag: "🇳🇬", englishName: "Yoruba", script: "latin" },
  zu: { flag: "🇿🇦", englishName: "Zulu", script: "latin" },
  as: { flag: "🇮🇳", englishName: "Assamese", script: "bengali" },
  ay: { flag: "🇧🇴", englishName: "Aymara", script: "latin" },
  bm: { flag: "🇲🇱", englishName: "Bambara", script: "latin" },
  bho: { flag: "🇮🇳", englishName: "Bhojpuri", script: "devanagari" },
  dv: { flag: "🇲🇻", englishName: "Dhivehi", script: "thaana" },
  doi: { flag: "🇮🇳", englishName: "Dogri", script: "devanagari" },
  ee: { flag: "🇬🇭", englishName: "Ewe", script: "latin" },
  gn: { flag: "🇵🇾", englishName: "Guarani", script: "latin" },
  ilo: { flag: "🇵🇭", englishName: "Ilocano", script: "latin" },
  kri: { flag: "🇸🇱", englishName: "Krio", script: "latin" },
  ln: { flag: "🇨🇩", englishName: "Lingala", script: "latin" },
  lg: { flag: "🇺🇬", englishName: "Luganda", script: "latin" },
  mai: { flag: "🇮🇳", englishName: "Maithili", script: "devanagari" },
  mni: { flag: "🇮🇳", englishName: "Meitei", script: "meetei" },
  om: { flag: "🇪🇹", englishName: "Oromo", script: "latin" },
  qu: { flag: "🇵🇪", englishName: "Quechua", script: "latin" },
  sa: { flag: "🇮🇳", englishName: "Sanskrit", script: "devanagari" },
  nso: { flag: "🇿🇦", englishName: "Sepedi", script: "latin" },
  ti: { flag: "🇪🇷", englishName: "Tigrinya", script: "ethiopic" },
  ts: { flag: "🇿🇦", englishName: "Tsonga", script: "latin" },
  ak: { flag: "🇬🇭", englishName: "Twi", script: "latin" },
  ba: { flag: "🇷🇺", englishName: "Bashkir", script: "cyrillic" },
};

const FALLBACK: Presentation = { flag: "🌐", englishName: "", script: "latin" };

export function getLocalePresentation(code: string): Presentation {
  return (
    LOCALE_PRESENTATION[code] ?? {
      ...FALLBACK,
      englishName: code.toUpperCase(),
    }
  );
}

export function getLocaleFlag(code: string): string {
  return getLocalePresentation(code).flag;
}

export function getLocaleScript(code: string): ScriptKey {
  return getLocalePresentation(code).script;
}

export function getLocaleFontStack(code: string): string {
  return SCRIPT_FONTS[getLocaleScript(code)].stack;
}

/** True when this locale needs a webfont the Latin stack cannot supply. */
export function localeNeedsWebfont(code: string): boolean {
  return getLocaleScript(code) !== "latin";
}

/**
 * Point the document at the selected language's script font.
 *
 * `--font-locale` / `--font-locale-display` are consumed by `src/index.css`, so
 * every heading, label and body paragraph switches face at once. Latin locales
 * clear the overrides and fall back to the AppForge typography.
 */
export function applyLocaleFont(code: string) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const script = getLocaleScript(code);
  ensureLocaleFont(code);
  try {
    if (script === "latin") {
      root.style.removeProperty("--font-locale");
      root.style.removeProperty("--font-locale-display");
    } else {
      const stack = SCRIPT_FONTS[script].stack;
      root.style.setProperty("--font-locale", stack);
      root.style.setProperty("--font-locale-display", stack);
    }
    root.setAttribute("data-script", script);
  } catch {
    /* some WebKit builds reject style writes during render */
  }
}

// Load only the selected script. Existing Latin typography needs no extra request.
function ensureLocaleFont(code: string) {
  const script = getLocaleScript(code);
  const family = SCRIPT_FONTS[script].googleFamily;
  if (
    !family ||
    document.head.querySelector('link[data-script="' + script + '"]')
  )
    return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href =
    "https://fonts.googleapis.com/css2?family=" +
    encodeURIComponent(family).replace(/%20/g, "+") +
    "&display=swap";
  link.dataset.script = script;
  link.onerror = () => link.remove();
  document.head.appendChild(link);
}
