import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { generateClientId } from '@/lib/client-id';
import { sendEmailConfirmation, sendInterpreterWelcomeEmail, sendNewClientNotification } from '@/lib/email';
import { appendLinguistRow } from '@/lib/google-sheets';
import { z } from 'zod';

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
  role: z.enum(['client', 'interpreter']),
  organization: z.string().optional(),
  confirmClient: z.boolean().optional(),
  languagePairs: z.array(z.object({ source: z.string(), target: z.string() })).optional(),
  specialties: z.array(z.string()).optional(),
});

export const dynamic = 'force-dynamic';

function jsonError(message: string, status = 500) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function POST(req: Request) {
  try {
    let body: unknown;
    try {
      const text = await req.text();
      if (!text?.trim()) {
        if (process.env.NODE_ENV !== 'production') console.warn('[register] Empty request body');
        return jsonError('Invalid request body', 400);
      }
      body = JSON.parse(text);
    } catch {
      if (process.env.NODE_ENV !== 'production') console.warn('[register] Invalid JSON body');
      return jsonError('Invalid JSON body', 400);
    }

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }
    const { email, password, name, role, organization, languagePairs, specialties, confirmClient } = parsed.data;
    if (role === 'client' && !confirmClient) return jsonError('Confirm that you want to register as a client.', 400);

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return NextResponse.json({ ok: false, error: 'Email already registered' }, { status: 400 });

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { email, passwordHash, name, role },
      select: { id: true, email: true, name: true, role: true },
    });

    if (role === 'client') {
      const orgName = organization?.trim() || `${name}'s Organization`;
      const phoneClientId = await generateClientId();
      const org = await prisma.organization.create({
        data: { name: orgName, billingEmail: email, phoneClientId },
      });
      await prisma.organizationMember.create({
        data: { organizationId: org.id, userId: user.id, role: 'owner' },
      });
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // 14 days
      await prisma.emailConfirmationToken.create({
        data: { userId: user.id, token, expiresAt },
      });
      sendEmailConfirmation(email, name, token).catch((e) => console.error('Confirmation email failed:', e));
      sendNewClientNotification(name, email, orgName).catch((e) => console.error('Admin notification email failed:', e));
    }

    if (role === 'interpreter') {
      await prisma.interpreterProfile.create({
        data: {
          userId: user.id,
          languagePairs: languagePairs ?? [],
          specialties: specialties ?? [],
        },
      });
      await prisma.interpreterAvailability.create({
        data: { userId: user.id, status: 'offline' },
      });
      const emailResult = await sendInterpreterWelcomeEmail(email, name).catch((e) => ({ ok: false, error: e?.message ?? String(e) }));
      if (!emailResult.ok) console.error('[register] Welcome email FAILED for', email, '—', emailResult.error);
      else console.log('[register] Welcome email sent to', email);
      appendLinguistRow({
        registeredAt: new Date().toISOString(),
        name,
        email,
        languagePairs: (languagePairs ?? []).map((p) => `${p.source}→${p.target}`).join(', '),
        specialties: (specialties ?? []).join(', '),
        timezone: '',
        userId: user.id,
      }).catch((e) => console.error('Sheets append failed:', e));
    }

    if (process.env.NODE_ENV !== 'production') console.log('[register] Created user', user.id, user.email);
    return NextResponse.json({ ok: true, id: user.id, email: user.email, name: user.name, role: user.role });
  } catch (e) {
    console.error('[register] Error:', e instanceof Error ? e.message : e);
    const msg = e instanceof Error ? e.message : 'Registration failed';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
