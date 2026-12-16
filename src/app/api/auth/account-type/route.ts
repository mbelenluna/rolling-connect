import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authOptions } from '@/lib/auth';
import { changeAccountType } from '@/lib/account-type';
import { sendAccountOnboarding } from '@/lib/account-registration';

const requestSchema = z.object({ target: z.enum(['client', 'interpreter']) });

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user.id) return NextResponse.json({ error: 'Sign in to change your account type.' }, { status: 401 });
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    return NextResponse.json({ error: 'Send a JSON request.' }, { status: 415 });
  }

  const parsed = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Choose a valid account type.' }, { status: 400 });

  try {
    const { target } = parsed.data;
    const updated = await changeAccountType(session.user.id, target);
    if (!updated) return NextResponse.json({ error: 'This account is no longer eligible to switch. Contact Rolling Connect support for help.' }, { status: 409 });
    await sendAccountOnboarding(updated.email, updated.name, target, updated.verification?.token);
    return NextResponse.json({
      redirectTo: updated.verification ? `/verify-email?email=${encodeURIComponent(updated.email)}` : '/dashboard',
    });
  } catch (error) {
    console.error('Account type correction failed:', error);
    return NextResponse.json({ error: 'Could not change your account type. Please try again.' }, { status: 500 });
  }
}
