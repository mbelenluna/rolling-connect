import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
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

const FALLBACK_LANGUAGES = FORM_LANGUAGES.map((l) => ({
  id: `fallback-${l.code}`,
  code: l.code,
  name: l.name,
  active: true,
  vriOnly: l.vriOnly ?? false,
}));

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  let all = searchParams.get('all') === '1';

  // QA accounts (comma-separated emails in HUMAN_ALL_LANGUAGES_EMAILS) see every language for human
  // requests too, so the full request flow can be tested with a language pair no real interpreter has.
  if (!all) {
    const testEmails = (process.env.HUMAN_ALL_LANGUAGES_EMAILS ?? 'client@example.com')
      .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    const session = await getServerSession(authOptions);
    const email = session?.user?.email?.toLowerCase();
    if (email && testEmails.includes(email)) all = true;
  }

  // AI interpretation supports all languages; human is Spanish-only for now.
  if (all) {
    let languages = await prisma.language.findMany({
      where: { active: true },
      orderBy: { name: 'asc' },
    });
    if (languages.length === 0) languages = FALLBACK_LANGUAGES;
    const filtered = languages.filter(
      (l) => !isDuplicateChinese({ code: l.code, name: l.name }) && l.code !== 'en'
    );
    const normalized = filtered.map((l) => {
      if (l.code === 'zh-cmn') return { ...l, name: 'Chinese Mandarin' };
      if (l.code === 'yue') return { ...l, name: 'Chinese Cantonese' };
      return l;
    });
    const englishEntry = { id: 'fallback-en', code: 'en', name: 'English', active: true };
    return NextResponse.json([englishEntry, ...normalized]);
  }

  // Human interpreters: English + Spanish only for now (no ASL interpreters yet). Expand as more linguists onboard.
  const englishEntry = { id: 'fallback-en', code: 'en', name: 'English', active: true, vriOnly: false };
  const spanishEntry = { id: 'fallback-es', code: 'es', name: 'Spanish', active: true, vriOnly: false };
  return NextResponse.json([englishEntry, spanishEntry]);
}
