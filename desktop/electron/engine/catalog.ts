// Language pack catalog. Every dictionary is fetched from a pinned public
// commit, so a pack can never change silently under the app.

const WOO_BASE =
  'https://raw.githubusercontent.com/wooorm/dictionaries/8cfea406b505e4d7df52d5a19bce525df98c54ab/dictionaries'
const LO_BASE =
  'https://raw.githubusercontent.com/LibreOffice/dictionaries/79195b017e6d70151337856c59e7d13d311d6630'
const WOO_SOURCE = 'https://github.com/wooorm/dictionaries'
const LO_SOURCE = 'https://github.com/LibreOffice/dictionaries'

export interface PackFiles {
  aff: string
  dic: string
  affName: string
  dicName: string
}

export interface CatalogEntry {
  id: string
  name: string
  nativeName: string
  /** Approximate download size, sum of the aff and dic files. */
  sizeMB: number
  license: string
  sourceUrl: string
  /** Menus and labels for the language. */
  bundled: boolean
  /** Built into the app with no download. English is handled by Harper. */
  builtIn: boolean
  files: PackFiles | null
  note: string
}

function woo(
  id: string,
  name: string,
  nativeName: string,
  sizeMB: number,
  license: string,
  options: { dir?: string; bundled?: boolean; note?: string } = {},
): CatalogEntry {
  const dir = options.dir ?? id
  return {
    id,
    name,
    nativeName,
    sizeMB,
    license,
    sourceUrl: `${WOO_SOURCE}/tree/main/dictionaries/${dir}`,
    bundled: options.bundled ?? false,
    builtIn: false,
    files: {
      aff: `${WOO_BASE}/${dir}/index.aff`,
      dic: `${WOO_BASE}/${dir}/index.dic`,
      affName: 'index.aff',
      dicName: 'index.dic',
    },
    note: options.note ?? 'Hunspell dictionary from the wooorm/dictionaries project.',
  }
}

function libre(
  id: string,
  name: string,
  nativeName: string,
  dir: string,
  stem: string,
  sizeMB: number,
  license: string,
  note = 'Hunspell dictionary from LibreOffice dictionaries.',
): CatalogEntry {
  return {
    id,
    name,
    nativeName,
    sizeMB,
    license,
    sourceUrl: `${LO_SOURCE}/tree/master/${dir}`,
    bundled: false,
    builtIn: false,
    files: {
      aff: `${LO_BASE}/${dir}/${stem}.aff`,
      dic: `${LO_BASE}/${dir}/${stem}.dic`,
      affName: `${stem}.aff`,
      dicName: `${stem}.dic`,
    },
    note,
  }
}

function english(id: string, name: string, nativeName: string, note: string): CatalogEntry {
  return {
    id,
    name,
    nativeName,
    sizeMB: 0,
    license: 'Apache-2.0 (Harper grammar engine and dictionary)',
    sourceUrl: 'https://github.com/Automattic/harper',
    bundled: true,
    builtIn: true,
    files: null,
    note,
  }
}

export const ENGLISH_IDS = ['en', 'en-GB']
export const BUNDLED_PACK_IDS = ['es', 'fr', 'de', 'pt', 'it', 'nl']
export const DEFAULT_ENABLED_LANGUAGES = ['en', 'en-GB', ...BUNDLED_PACK_IDS]

export const LANGUAGE_CATALOG: CatalogEntry[] = [
  english('en', 'English (US)', 'English', 'Built-in grammar and spelling with Harper. Works offline.'),
  english('en-GB', 'English (UK)', 'English (UK)', 'Built-in grammar and spelling with Harper, set to British English.'),
  woo('es', 'Spanish', 'Español', 0.9, 'GPL-3.0 / LGPL-3.0 / MPL-1.1', { bundled: true }),
  woo('fr', 'French', 'Français', 1.4, 'MPL-2.0', { bundled: true }),
  woo('de', 'German', 'Deutsch', 1.1, 'GPL-2.0 / GPL-3.0', { bundled: true }),
  woo('pt', 'Portuguese (Brazil)', 'Português (Brasil)', 5.4, 'LGPL-3.0 / MPL-2.0', { bundled: true }),
  woo('it', 'Italian', 'Italiano', 1.4, 'GPL-3.0', { bundled: true }),
  woo('nl', 'Dutch', 'Nederlands', 2.5, 'BSD-3-Clause / CC-BY-3.0', { bundled: true }),
  woo('pt-PT', 'Portuguese (Portugal)', 'Português (Portugal)', 1.6, 'GPL-2.0 / LGPL-2.1'),
  woo('pl', 'Polish', 'Polski', 5.0, 'LGPL-3.0 / MPL-2.0 / GPL-3.0'),
  woo('ru', 'Russian', 'Русский', 3.5, 'LGPL-3.0'),
  woo('uk', 'Ukrainian', 'Українська', 8.7, 'MPL-2.0 / LGPL-3.0'),
  woo('sv', 'Swedish', 'Svenska', 2.4, 'LGPL-3.0'),
  woo('da', 'Danish', 'Dansk', 3.8, 'GPL-2.0 / LGPL-2.1'),
  woo('nb', 'Norwegian Bokmål', 'Norsk bokmål', 5.4, 'GPL-2.0 / LGPL-2.1'),
  woo('cs', 'Czech', 'Čeština', 3.8, 'LGPL-3.0'),
  woo('ro', 'Romanian', 'Română', 2.3, 'MPL-2.0 / LGPL-3.0'),
  woo('hu', 'Hungarian', 'Magyar', 4.0, 'MPL-2.0'),
  woo('el', 'Greek', 'Ελληνικά', 19.4, 'GPL-2.0 / LGPL-2.1'),
  woo('tr', 'Turkish', 'Türkçe', 9.4, 'MPL-2.0 / LGPL-3.0'),
  woo('vi', 'Vietnamese', 'Tiếng Việt', 0.2, 'GPL-2.0'),
  woo('he', 'Hebrew', 'עברית', 5.8, 'LGPL-3.0'),
  woo('fa', 'Persian', 'فارسی', 2.6, 'LGPL-3.0'),
  woo('ko', 'Korean', '한국어', 14.0, 'MPL-2.0 / LGPL-3.0'),
  woo('bg', 'Bulgarian', 'Български', 1.2, 'LGPL-3.0 / MPL-2.0'),
  woo('ca', 'Catalan', 'Català', 3.5, 'GPL-2.0 / LGPL-2.1'),
  woo('hr', 'Croatian', 'Hrvatski', 1.5, 'LGPL-3.0 / MPL-2.0'),
  woo('sr', 'Serbian', 'Српски', 3.0, 'LGPL-3.0 / MPL-2.0'),
  woo('sk', 'Slovak', 'Slovenčina', 2.5, 'LGPL-3.0 / MPL-2.0'),
  woo('sl', 'Slovenian', 'Slovenščina', 1.8, 'LGPL-3.0 / MPL-2.0'),
  woo('lt', 'Lithuanian', 'Lietuvių', 0.8, 'LGPL-3.0 / MPL-2.0'),
  woo('lv', 'Latvian', 'Latviešu', 1.5, 'LGPL-3.0 / MPL-2.0'),
  woo('et', 'Estonian', 'Eesti', 1.2, 'LGPL-3.0 / MPL-2.0'),
  woo('is', 'Icelandic', 'Íslenska', 1.5, 'LGPL-3.0 / MPL-2.0'),
  woo('gl', 'Galician', 'Galego', 1.8, 'GPL-2.0 / LGPL-2.1'),
  woo('eu', 'Basque', 'Euskara', 1.5, 'LGPL-3.0 / MPL-2.0'),
  woo('cy', 'Welsh', 'Cymraeg', 1.0, 'LGPL-3.0 / MPL-2.0'),
  woo('ga', 'Irish', 'Gaeilge', 0.8, 'LGPL-3.0 / MPL-2.0'),
  libre('ar', 'Arabic', 'العربية', 'ar', 'ar', 7.3, 'LGPL-3.0 / MPL-2.0'),
  libre('hi', 'Hindi', 'हिन्दी', 'hi_IN', 'hi_IN', 5.0, 'LGPL-2.1 / MPL-2.0 / GPL-2.0'),
  libre('id', 'Indonesian', 'Bahasa Indonesia', 'id', 'id_ID', 0.5, 'LGPL-3.0 / MPL-2.0'),
  libre('th', 'Thai', 'ไทย', 'th_TH', 'th_TH', 1.2, 'LGPL-3.0 (see source)'),
  libre('bn', 'Bengali', 'বাংলা', 'bn_BD', 'bn_BD', 2.4, 'LGPL-2.1 / MPL-2.0 / GPL-2.0'),
  libre('ta', 'Tamil', 'தமிழ்', 'ta_IN', 'ta_IN', 2.4, 'LGPL-2.1 / MPL-2.0 / GPL-2.0'),
  libre('te', 'Telugu', 'తెలుగు', 'te_IN', 'te_IN', 3.4, 'See LibreOffice dictionaries source'),
  libre('sw', 'Swahili', 'Kiswahili', 'sw_TZ', 'sw_TZ', 0.6, 'See LibreOffice dictionaries sources'),
  libre('af', 'Afrikaans', 'Afrikaans', 'af_ZA', 'af_ZA', 1.2, 'See LibreOffice dictionaries sources'),
]

export const CATALOG_BY_ID = new Map(LANGUAGE_CATALOG.map((entry) => [entry.id, entry]))

/** Languages without a Hunspell pack. The local AI can still proofread them. */
export const EXTRA_LANGUAGE_NAMES: Record<string, string> = {
  zh: 'Chinese',
  ja: 'Japanese',
  ur: 'Urdu',
  mr: 'Marathi',
  gu: 'Gujarati',
  kn: 'Kannada',
  ml: 'Malayalam',
  pa: 'Punjabi',
  or: 'Odia',
  si: 'Sinhala',
  ne: 'Nepali',
  km: 'Khmer',
  lo: 'Lao',
  my: 'Burmese',
  ka: 'Georgian',
  hy: 'Armenian',
  am: 'Amharic',
  be: 'Belarusian',
  mk: 'Macedonian',
  kk: 'Kazakh',
  uz: 'Uzbek',
  az: 'Azerbaijani',
}

export function languageName(code: string): string {
  return CATALOG_BY_ID.get(code)?.name ?? EXTRA_LANGUAGE_NAMES[code] ?? code.toUpperCase()
}
