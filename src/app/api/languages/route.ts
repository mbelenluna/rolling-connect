import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { FORM_LANGUAGES } from '@/lib/form-languages';

export const dynamic = 'force-dynamic';

/** Chinese: only Mandarin and Cantonese. Exclude generic "Chinese" and duplicates. */
const CHINESE_CODES_TO_KEEP = new Set(['zh-cmn', 'yue']);
const CHINESE_NAMES_TO_EXCLUDE = new Set([
  'Chinese',
  'Simplified Chinese',
  'Traditional Chinese',
  'Chinese Simplified',
  'Chinese Traditional',
]);

function isDuplicateChinese(lang: { code: string; name: string }): boolean {
  if (CHINESE_CODES_TO_KEEP.has(lang.code)) return false;
  if (lang.code === 'zh' || (lang.code.startsWith('zh-') && lang.code !== 'zh-cmn')) return true;
  if (CHINESE_NAMES_TO_EXCLUDE.has(lang.name)) return true;
  if (lang.name === 'Chinese') return true;
  if (lang.name.startsWith('Chinese ') && lang.name !== 'Chinese Mandarin' && lang.name !== 'Chinese Cantonese') return true;
  return false;
}

const FALLBACK_LANGUAGES = FORM_LANGUAGES.map((l, i) => ({
  id: `fallback-${l.code}`,
  code: l.code,
  name: l.name,
  active: true,
}));

// Languages currently offered on the platform. Expand this set as interpreters are onboarded.
const OFFERED_LANGUAGE_CODES = new Set(['en', 'es']);

export async function GET() {
  // Include English first for source language (default: "I speak English")
  const englishEntry = { id: 'fallback-en', code: 'en', name: 'English', active: true };
  const spanishEntry = { id: 'fallback-es', code: 'es', name: 'Spanish', active: true };
  return NextResponse.json([englishEntry, spanishEntry]);
}
