import { getAssessmentLanguage } from './assessment-languages';

/**
 * Speech wrappers for the assessment: text-to-speech for the AI speakers, transcription for responses.
 * Providers, tried in order: Deepgram (English/Spanish voices, ~28 transcription languages), ElevenLabs
 * (set ELEVENLABS_API_KEY: voices and transcription for ~55 languages), and Azure Speech (optional, needs
 * AZURE_SPEECH_KEY and AZURE_SPEECH_REGION).
 */

const DG_KEY = () => process.env.DEEPGRAM_API_KEY?.trim();
export const azureConfigured = () => !!process.env.AZURE_SPEECH_KEY?.trim() && !!process.env.AZURE_SPEECH_REGION?.trim();
export const deepgramConfigured = () => !!DG_KEY();

/** Deepgram Aura-2 voices (the only languages Deepgram can speak). */
const DG_VOICES: Record<string, { provider?: string; client: string; prompt?: string }> = {
  en: { provider: 'aura-2-apollo-en', client: 'aura-2-thalia-en', prompt: 'aura-2-thalia-en' },
  es: { client: 'aura-2-estrella-es' },
};
export const deepgramCanSpeak = (code: string) => deepgramConfigured() && !!DG_VOICES[code];

/** Deepgram language codes for transcription (Nova models). */
const DG_STT: Record<string, string> = {
  en: 'en', es: 'es', fr: 'fr', de: 'de', it: 'it', pt: 'pt', nl: 'nl', ru: 'ru', ja: 'ja', ko: 'ko', hi: 'hi',
  tr: 'tr', pl: 'pl', sv: 'sv', uk: 'uk', id: 'id', vi: 'vi', fi: 'fi', cs: 'cs', ro: 'ro', hu: 'hu', el: 'el',
  bg: 'bg', ca: 'ca', ms: 'ms', lt: 'lt', th: 'th', 'zh-cmn': 'zh-CN',
};
export const deepgramCanTranscribe = (code: string) => deepgramConfigured() && !!DG_STT[code];

async function deepgramSynthesize(text: string, languageCode: string, speaker: 'PROVIDER' | 'CLIENT' | 'PROMPT'): Promise<Buffer> {
  const v = DG_VOICES[languageCode];
  if (!v) throw new Error(`No Deepgram voice for "${languageCode}"`);
  const model = speaker === 'PROVIDER' ? v.provider ?? v.client : speaker === 'PROMPT' ? v.prompt ?? v.client : v.client;
  const res = await fetch(`https://api.deepgram.com/v1/speak?model=${model}&encoding=mp3`, {
    method: 'POST',
    headers: { Authorization: `Token ${DG_KEY()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`Deepgram TTS ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return Buffer.from(await res.arrayBuffer());
}

async function deepgramTranscribe(audio: Buffer, mimeType: string, languageCode: string): Promise<Transcription> {
  const lang = DG_STT[languageCode];
  if (!lang) throw new Error(`No Deepgram transcription for "${languageCode}"`);
  let lastErr = '';
  for (const model of ['nova-3', 'nova-2']) {
    const res = await fetch(`https://api.deepgram.com/v1/listen?model=${model}&language=${lang}&smart_format=true&utterances=true&punctuate=true`, {
      method: 'POST',
      headers: { Authorization: `Token ${DG_KEY()}`, 'Content-Type': mimeType || 'audio/webm' },
      body: new Uint8Array(audio),
    });
    if (!res.ok) {
      lastErr = `Deepgram STT ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`;
      if (res.status === 400 || res.status === 422) continue; // model/language combination not supported
      throw new Error(lastErr);
    }
    const data = (await res.json()) as {
      metadata?: { duration?: number };
      results?: {
        channels?: { alternatives?: { transcript?: string; confidence?: number }[] }[];
        utterances?: { start: number; end: number }[];
      };
    };
    const alt = data.results?.channels?.[0]?.alternatives?.[0];
    const speechSeconds = (data.results?.utterances ?? []).reduce((a, u) => a + Math.max(0, u.end - u.start), 0);
    return {
      text: (alt?.transcript ?? '').trim(),
      confidence: typeof alt?.confidence === 'number' ? alt.confidence : null,
      speechDurationMs: Math.round(speechSeconds * 1000),
      totalDurationMs: Math.round((data.metadata?.duration ?? 0) * 1000),
    };
  }
  throw new Error(lastErr || 'Deepgram transcription failed');
}


// ---------------- ElevenLabs (broad language coverage) ----------------
export const elevenConfigured = () => !!process.env.ELEVENLABS_API_KEY?.trim();
const EL_KEY = () => process.env.ELEVENLABS_API_KEY?.trim();

/** Our language code -> ISO code used by ElevenLabs. */
const EL_ISO: Record<string, string> = { 'zh-cmn': 'zh', tl: 'fil' };
const elIso = (code: string) => EL_ISO[code] ?? code;

/** Languages covered by the cheaper Flash v2.5 model (32 languages). */
const EL_FLASH = new Set([
  'ja', 'zh-cmn', 'de', 'hi', 'fr', 'ko', 'pt', 'it', 'es', 'id', 'nl', 'tr', 'tl', 'pl', 'sv', 'bg', 'ro', 'ar', 'cs',
  'el', 'fi', 'hr', 'ms', 'sk', 'da', 'ta', 'uk', 'ru', 'hu', 'no', 'vi',
]);
/** Additional languages served by Eleven v3 (70+ languages). */
const EL_V3_EXTRA = new Set(['bn', 'ur', 'sw', 'ne', 'pa', 'gu', 'fa', 'he', 'th', 'sr', 'bs', 'ca', 'lt', 'so', 'ps', 'hy', 'az', 'my', 'km', 'lo', 'si', 'mn', 'am', 'sq']);
const elTtsModel = (code: string) => (EL_FLASH.has(code) ? 'eleven_flash_v2_5' : 'eleven_v3');
export const elevenCanSpeak = (code: string) => elevenConfigured() && (EL_FLASH.has(code) || EL_V3_EXTRA.has(code));
/** Scribe transcribes ~99 languages; we offer it for every language we can voice plus Dari/Persian. */
export const elevenCanTranscribe = (code: string) => elevenConfigured() && (EL_FLASH.has(code) || EL_V3_EXTRA.has(code) || code === 'prs');

const EL_VOICES = {
  client: process.env.ELEVENLABS_VOICE_ID?.trim() || '21m00Tcm4TlvDq8ikWAM', // premade "Rachel"
  provider: process.env.ELEVENLABS_PROVIDER_VOICE_ID?.trim() || 'pNInz6obpgDQGcFmaJgB', // premade "Adam"
};

async function elevenSynthesize(text: string, languageCode: string, speaker: 'PROVIDER' | 'CLIENT' | 'PROMPT'): Promise<Buffer> {
  const voice = speaker === 'PROVIDER' ? EL_VOICES.provider : EL_VOICES.client;
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'xi-api-key': EL_KEY()!, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: elTtsModel(languageCode), language_code: elIso(languageCode) }),
  });
  if (!res.ok) throw new Error(`ElevenLabs TTS ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return Buffer.from(await res.arrayBuffer());
}

async function elevenTranscribe(audio: Buffer, mimeType: string, languageCode: string): Promise<Transcription> {
  const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : mimeType.includes('mpeg') ? 'mp3' : 'webm';
  const iso = languageCode === 'prs' ? 'fa' : elIso(languageCode);
  let lastErr = '';
  for (const withLang of [true, false]) {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType || 'audio/webm' }), `clip.${ext}`);
    form.append('model_id', 'scribe_v2');
    form.append('timestamps_granularity', 'word');
    form.append('tag_audio_events', 'false');
    if (withLang) form.append('language_code', iso);
    const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': EL_KEY()! }, body: form });
    if (!res.ok) {
      lastErr = `ElevenLabs STT ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`;
      if (withLang && (res.status === 400 || res.status === 422)) continue; // unsupported language code: retry with auto-detect
      throw new Error(lastErr);
    }
    const data = (await res.json()) as {
      text?: string;
      language_probability?: number;
      words?: { type?: string; start?: number; end?: number }[];
    };
    // Speech time = words merged across short gaps, so silence/pauses are not counted.
    const words = (data.words ?? []).filter((w) => w.type === 'word' && typeof w.start === 'number' && typeof w.end === 'number');
    let speech = 0;
    let curStart = -1;
    let curEnd = -1;
    for (const w of words) {
      if (curStart < 0) { curStart = w.start!; curEnd = w.end!; continue; }
      if (w.start! - curEnd <= 0.7) curEnd = w.end!;
      else { speech += curEnd - curStart; curStart = w.start!; curEnd = w.end!; }
    }
    if (curStart >= 0) speech += curEnd - curStart;
    const total = words.length ? words[words.length - 1].end! : 0;
    return {
      text: (data.text ?? '').trim(),
      confidence: typeof data.language_probability === 'number' ? data.language_probability : null,
      speechDurationMs: Math.round(speech * 1000),
      totalDurationMs: Math.round(total * 1000),
    };
  }
  throw new Error(lastErr || 'ElevenLabs transcription failed');
}

/** True when at least one provider can generate audio for the language. */
export function canSpeak(code: string): boolean {
  return deepgramCanSpeak(code) || elevenCanSpeak(code) || (azureConfigured() && !!getAssessmentLanguage(code).voice);
}
/** True when at least one provider can transcribe the language. */
export function canTranscribe(code: string): boolean {
  return deepgramCanTranscribe(code) || elevenCanTranscribe(code) || (azureConfigured() && !!getAssessmentLanguage(code).locale);
}
export const speechConfigured = () => deepgramConfigured() || elevenConfigured() || azureConfigured();

/** Languages where Deepgram transcription is tried before ElevenLabs. */
const DG_PREFERRED = new Set(['en', 'es', 'fr', 'de', 'it', 'pt', 'nl']);

/** Tries each configured provider in order (Deepgram, ElevenLabs, Azure) until one succeeds. */
async function firstSuccessful<T>(label: string, steps: { name: string; enabled: boolean; run: () => Promise<T> }[]): Promise<T> {
  let lastErr: unknown = new Error(`No ${label} provider is available for this language`);
  for (const step of steps) {
    if (!step.enabled) continue;
    try {
      return await step.run();
    } catch (e) {
      lastErr = e;
      console.warn(`[assessment] ${step.name} ${label} failed`, e instanceof Error ? e.message : e);
    }
  }
  throw lastErr;
}

/** Synthesize speech as MP3. `languageCode` is our language code; `speaker` picks the voice. */
export async function synthesizeSpeech(text: string, languageCode: string, speaker: 'PROVIDER' | 'CLIENT' | 'PROMPT'): Promise<Buffer> {
  return firstSuccessful('speech synthesis', [
    { name: 'Deepgram', enabled: deepgramCanSpeak(languageCode), run: () => deepgramSynthesize(text, languageCode, speaker) },
    { name: 'ElevenLabs', enabled: elevenCanSpeak(languageCode), run: () => elevenSynthesize(text, languageCode, speaker) },
    { name: 'Azure', enabled: azureConfigured(), run: () => azureSynthesize(text, languageCode, speaker) },
  ]);
}

/** Transcribe a recorded clip. `languageCode` is our language code. */
export async function transcribeAudio(audio: Buffer, mimeType: string, languageCode: string): Promise<Transcription> {
  // Deepgram is best-in-class for these; for every other language ElevenLabs Scribe is tried first.
  const deepgramFirst = DG_PREFERRED.has(languageCode);
  const dg = { name: 'Deepgram', enabled: deepgramCanTranscribe(languageCode), run: () => deepgramTranscribe(audio, mimeType, languageCode) };
  const el = { name: 'ElevenLabs', enabled: elevenCanTranscribe(languageCode), run: () => elevenTranscribe(audio, mimeType, languageCode) };
  const az = { name: 'Azure', enabled: azureConfigured(), run: () => azureTranscribe(audio, mimeType, languageCode) };
  return firstSuccessful('transcription', deepgramFirst ? [dg, el, az] : [el, dg, az]);
}

// ---------------- Azure Speech (optional fallback) ----------------

function creds() {
  const key = process.env.AZURE_SPEECH_KEY?.trim();
  const region = process.env.AZURE_SPEECH_REGION?.trim();
  if (!key || !region) throw new Error('AZURE_SPEECH_KEY / AZURE_SPEECH_REGION are not configured');
  return { key, region };
}

function xmlEscape(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

export const PROVIDER_VOICE = 'en-US-GuyNeural';
export const ENGLISH_PROMPT_VOICE = 'en-US-JennyNeural';

async function azureSynthesize(text: string, languageCode: string, speaker: 'PROVIDER' | 'CLIENT' | 'PROMPT'): Promise<Buffer> {
  const { key, region } = creds();
  const lang = getAssessmentLanguage(languageCode);
  let voice = lang.voice;
  let locale = lang.locale ?? 'en-US';
  if (languageCode === 'en') {
    voice = speaker === 'PROMPT' ? ENGLISH_PROMPT_VOICE : speaker === 'PROVIDER' ? PROVIDER_VOICE : 'en-US-AriaNeural';
    locale = 'en-US';
  }
  if (!voice) throw new Error(`No AI voice available for language "${languageCode}"`);

  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${locale}"><voice name="${voice}"><prosody rate="-8%">${xmlEscape(text)}</prosody></voice></speak>`;
  const res = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'rolling-connect-assessment',
    },
    body: ssml,
  });
  if (!res.ok) throw new Error(`Azure TTS ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return Buffer.from(await res.arrayBuffer());
}

export type Transcription = {
  text: string;
  confidence: number | null;
  speechDurationMs: number; // time actually spoken: silence between phrases is excluded
  totalDurationMs: number;
};

async function azureTranscribe(audio: Buffer, mimeType: string, languageCode: string): Promise<Transcription> {
  const { key, region } = creds();
  const locale = languageCode === 'en' ? 'en-US' : getAssessmentLanguage(languageCode).locale;
  if (!locale) throw new Error(`No speech recognition available for language "${languageCode}"`);

  const form = new FormData();
  const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : 'webm';
  form.append('audio', new Blob([new Uint8Array(audio)], { type: mimeType || 'audio/webm' }), `clip.${ext}`);
  form.append('definition', JSON.stringify({ locales: [locale], profanityFilterMode: 'None' }));

  const res = await fetch(`https://${region}.api.cognitive.microsoft.com/speechtotext/transcriptions:transcribe?api-version=2024-11-15`, {
    method: 'POST',
    headers: { 'Ocp-Apim-Subscription-Key': key },
    body: form,
  });
  if (!res.ok) throw new Error(`Azure STT ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
  const data = (await res.json()) as {
    durationMilliseconds?: number;
    combinedPhrases?: { text?: string }[];
    phrases?: { durationMilliseconds?: number; confidence?: number; text?: string }[];
  };
  const phrases = data.phrases ?? [];
  const text = (data.combinedPhrases?.map((p) => p.text ?? '').join(' ') || phrases.map((p) => p.text ?? '').join(' ')).trim();
  const speechDurationMs = phrases.reduce((s, p) => s + (p.durationMilliseconds ?? 0), 0);
  const confs = phrases.map((p) => p.confidence).filter((c): c is number => typeof c === 'number');
  const confidence = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : null;
  return { text, confidence, speechDurationMs, totalDurationMs: data.durationMilliseconds ?? 0 };
}
