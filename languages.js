/**
 * The languages the widget offers, by its own codes: BCP 47 tags that `Intl.DisplayNames` names in
 * any language, and that each service maps to its own codes.
 */
export const LANGUAGES = [
  'af', 'am', 'ar', 'az', 'be', 'bg', 'bn', 'bs', 'ca', 'cs', 'cy', 'da', 'de', 'el', 'en', 'eo',
  'es', 'et', 'eu', 'fa', 'fi', 'fr', 'ga', 'gl', 'gu', 'he', 'hi', 'hr', 'ht', 'hu', 'hy', 'id',
  'is', 'it', 'ja', 'ka', 'kk', 'km', 'ko', 'ky', 'la', 'lo', 'lt', 'lv', 'mk', 'ml', 'mn', 'mr',
  'ms', 'mt', 'my', 'ne', 'nl', 'no', 'pa', 'pl', 'pt', 'ro', 'ru', 'si', 'sk', 'sl', 'so', 'sq',
  'sr', 'sv', 'sw', 'ta', 'te', 'tg', 'th', 'tk', 'tl', 'tr', 'tt', 'uk', 'ur', 'uz', 'vi', 'yi',
  'zh-Hans', 'zh-Hant', 'zu',
];

/** Codes services answer with that the widget names differently. */
const ALIASES = {
  iw: 'he',
  jw: 'jv',
  nb: 'no',
  fil: 'tl',
  zh: 'zh-Hans',
  'zh-cn': 'zh-Hans',
  'zh-sg': 'zh-Hans',
  'zh-hans': 'zh-Hans',
  'zh-tw': 'zh-Hant',
  'zh-hk': 'zh-Hant',
  'zh-hant': 'zh-Hant',
};

/** A service's language code in the widget's terms, such as `zh-CN` → `zh-Hans`, `EN-US` → `en`. */
export function fromServiceCode(code) {
  if (!code || typeof code !== 'string') return null;
  const lower = code.toLowerCase();
  if (ALIASES[lower]) return ALIASES[lower];
  const base = lower.split(/[-_]/)[0];
  return ALIASES[base] ?? base;
}

const namers = new Map();

function namer(uiLanguage) {
  if (!namers.has(uiLanguage)) {
    let names = null;
    try {
      names = new Intl.DisplayNames([uiLanguage, 'en'], { type: 'language', fallback: 'code' });
    } catch (error) {
      console.warn('no language names', error);
    }
    namers.set(uiLanguage, names);
  }
  return namers.get(uiLanguage);
}

/** The language's name in the interface language, starting with a capital: `Французский`. */
export function languageName(code, uiLanguage) {
  let name = code;
  try {
    name = namer(uiLanguage)?.of(code) ?? code;
  } catch {
    // An odd code from a service: show it as it is.
  }
  return name.charAt(0).toLocaleUpperCase(uiLanguage) + name.slice(1);
}

/** Languages sorted by their names in the interface language. */
export function sortedLanguages(uiLanguage) {
  const collator = new Intl.Collator(uiLanguage);
  return LANGUAGES.map((code) => ({ code, name: languageName(code, uiLanguage) })).sort((a, b) =>
    collator.compare(a.name, b.name),
  );
}
