import { NextRequest, NextResponse } from 'next/server';

// In-memory rate limiter — best-effort within a single process/instance.
// For Vercel/serverless multi-instance deployments, pair with Cloudflare rate-limiting
// rules or replace the store with Upstash Redis for distributed enforcement.
const store = new Map<string, { count: number; reset: number }>();

const LIMITS: Record<string, { max: number; windowMs: number }> = {
  '/api/auth/register': { max: 10, windowMs: 15 * 60 * 1000 },
  '/api/auth/forgot-password': { max: 5, windowMs: 15 * 60 * 1000 },
  '/api/auth/resend-verification': { max: 5, windowMs: 15 * 60 * 1000 },
  '/api/auth/reset-password': { max: 10, windowMs: 15 * 60 * 1000 },
};

function getIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown'
  );
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const limit = LIMITS[pathname];
  if (!limit) return NextResponse.next();

  const ip = getIp(req);
  const key = `${ip}:${pathname}`;
  const now = Date.now();

  let entry = store.get(key);
  if (!entry || now > entry.reset) {
    store.set(key, { count: 1, reset: now + limit.windowMs });
    return NextResponse.next();
  }

  entry.count += 1;
  if (entry.count > limit.max) {
    const retryAfter = Math.ceil((entry.reset - now) / 1000);
    return NextResponse.json(
      { ok: false, error: 'Too many requests. Please try again later.' },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } }
    );
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/api/auth/register',
    '/api/auth/forgot-password',
    '/api/auth/resend-verification',
    '/api/auth/reset-password',
  ],
};
