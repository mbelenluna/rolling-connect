import { FORM_LANGUAGES } from './form-languages';

/**
 * Language capabilities for the automated assessment.
 * - locale: Azure Speech locale used for speech-to-text and the AI speaker voice
 * - voice: Azure neural voice for the AI speaker (omit when no voice exists)
 * - sttReliable: false when automatic transcription is known to be weak, so results are always flagged for human review
 */
export type AssessmentLanguage = {
  code: string;
  name: string;
  locale?: string;
  voice?: string;
  sttReliable: boolean;
};

const SUPPORT: Record<string, { locale: string; voice?: string; sttReliable?: boolean }> = {
  en: { locale: 'en-US', voice: 'en-US-JennyNeural' },
  es: { locale: 'es-MX', voice: 'es-MX-DaliaNeural' },
  ar: { locale: 'ar-EG', voice: 'ar-EG-SalmaNeural' },
  am: { locale: 'am-ET', voice: 'am-ET-MekdesNeural' },
  sq: { locale: 'sq-AL', voice: 'sq-AL-AnilaNeural' },
  hy: { locale: 'hy-AM', voice: 'hy-AM-AnahitNeural', sttReliable: false },
  az: { locale: 'az-AZ', voice: 'az-AZ-BanuNeural' },
  bn: { locale: 'bn-IN', voice: 'bn-IN-TanishaaNeural' },
  bs: { locale: 'bs-BA', voice: 'bs-BA-VesnaNeural' },
  bg: { locale: 'bg-BG', voice: 'bg-BG-KalinaNeural' },
  my: { locale: 'my-MM', voice: 'my-MM-NilarNeural' },
  ca: { locale: 'ca-ES', voice: 'ca-ES-JoanaNeural' },
  'zh-cmn': { locale: 'zh-CN', voice: 'zh-CN-XiaoxiaoNeural' },
  yue: { locale: 'zh-HK', voice: 'zh-HK-HiuGaaiNeural' },
  cs: { locale: 'cs-CZ', voice: 'cs-CZ-VlastaNeural' },
  nl: { locale: 'nl-NL', voice: 'nl-NL-ColetteNeural' },
  fa: { locale: 'fa-IR', voice: 'fa-IR-DilaraNeural' },
  prs: { locale: 'fa-IR', voice: 'fa-IR-DilaraNeural', sttReliable: false }, // Dari has no dedicated model; Farsi is the closest
  fi: { locale: 'fi-FI', voice: 'fi-FI-NooraNeural' },
  fr: { locale: 'fr-FR', voice: 'fr-FR-DeniseNeural' },
  de: { locale: 'de-DE', voice: 'de-DE-KatjaNeural' },
  el: { locale: 'el-GR', voice: 'el-GR-AthinaNeural' },
  gu: { locale: 'gu-IN', voice: 'gu-IN-DhwaniNeural' },
  he: { locale: 'he-IL', voice: 'he-IL-HilaNeural' },
  hi: { locale: 'hi-IN', voice: 'hi-IN-SwaraNeural' },
  hu: { locale: 'hu-HU', voice: 'hu-HU-NoemiNeural' },
  id: { locale: 'id-ID', voice: 'id-ID-GadisNeural' },
  it: { locale: 'it-IT', voice: 'it-IT-ElsaNeural' },
  ja: { locale: 'ja-JP', voice: 'ja-JP-NanamiNeural' },
  km: { locale: 'km-KH', voice: 'km-KH-SreymomNeural' },
  ko: { locale: 'ko-KR', voice: 'ko-KR-SunHiNeural' },
  lo: { locale: 'lo-LA', voice: 'lo-LA-KeomanyNeural' },
  lt: { locale: 'lt-LT', voice: 'lt-LT-OnaNeural' },
  ms: { locale: 'ms-MY', voice: 'ms-MY-YasminNeural' },
  mn: { locale: 'mn-MN', voice: 'mn-MN-YesuiNeural', sttReliable: false },
  ne: { locale: 'ne-NP', voice: 'ne-NP-HemkalaNeural' },
  pl: { locale: 'pl-PL', voice: 'pl-PL-ZofiaNeural' },
  pt: { locale: 'pt-BR', voice: 'pt-BR-FranciscaNeural' },
  ps: { locale: 'ps-AF', voice: 'ps-AF-LatifaNeural' },
  pa: { locale: 'pa-IN', voice: 'pa-IN-OjasNeural' },
  ro: { locale: 'ro-RO', voice: 'ro-RO-AlinaNeural' },
  ru: { locale: 'ru-RU', voice: 'ru-RU-SvetlanaNeural' },
  sr: { locale: 'sr-RS', voice: 'sr-RS-SophieNeural' },
  si: { locale: 'si-LK', voice: 'si-LK-ThiliniNeural' },
  so: { locale: 'so-SO', voice: 'so-SO-UbaxNeural' },
  sw: { locale: 'sw-KE', voice: 'sw-KE-ZuriNeural' },
  sv: { locale: 'sv-SE', voice: 'sv-SE-SofieNeural' },
  tl: { locale: 'fil-PH', voice: 'fil-PH-BlessicaNeural' },
  ta: { locale: 'ta-IN', voice: 'ta-IN-PallaviNeural' },
  th: { locale: 'th-TH', voice: 'th-TH-PremwadeeNeural' },
  tr: { locale: 'tr-TR', voice: 'tr-TR-EmelNeural' },
  uk: { locale: 'uk-UA', voice: 'uk-UA-PolinaNeural' },
  ur: { locale: 'ur-PK', voice: 'ur-PK-UzmaNeural' },
  vi: { locale: 'vi-VN', voice: 'vi-VN-HoaiMyNeural' },
  // No Azure speech models: Haitian Creole, Hmong, Hausa, Igbo, Ibibio, Ilocano, Fijian, Tongan, Bahamian Creole
};

export function getAssessmentLanguage(code: string): AssessmentLanguage {
  const name = FORM_LANGUAGES.find((l) => l.code === code)?.name ?? code;
  const s = SUPPORT[code];
  return { code, name, locale: s?.locale, voice: s?.voice, sttReliable: s ? s.sttReliable !== false : false };
}

/** True when the AI speaker can voice the language, so the automated live test can run. */
export function isAutomatedAssessmentSupported(code: string): boolean {
  // Lazy require avoids a circular import (assessment-speech imports this module).
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const speech = require('./assessment-speech') as typeof import('./assessment-speech');
  return speech.canSpeak(code) && speech.canTranscribe(code);
}

/** Non-English languages an interpreter can be assessed in, derived from their profile pairs. */
export function assessableLanguagesFromPairs(pairs: unknown): string[] {
  if (!Array.isArray(pairs)) return [];
  const out = new Set<string>();
  for (const p of pairs) {
    const source = (p as { source?: string })?.source;
    const target = (p as { target?: string })?.target;
    if (!source || !target) continue;
    if (source === 'en' && target !== 'en') out.add(target);
    else if (target === 'en' && source !== 'en') out.add(source);
  }
  out.delete('asl');
  return Array.from(out);
}
