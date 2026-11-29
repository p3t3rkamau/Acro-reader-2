import { NextResponse } from 'next/server';
import { z } from 'zod';
import { enforceAuthRateLimit } from '@/lib/auth/rate-limit';
import { registerViewer } from '@/lib/services/registration';

export const runtime = 'nodejs';

const registrationSchema = z.object({
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().email().max(320),
  password: z.string().min(12).max(200),
});

export async function POST(request: Request) {
  if (process.env.PUBLIC_REGISTRATION_ENABLED !== 'true') {
    return NextResponse.json({ error: 'Registration is temporarily unavailable.' }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = registrationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({
      error: 'Enter a valid email address and a password containing at least 12 characters.',
    }, { status: 400 });
  }

  const email = parsed.data.email.toLowerCase();
  try {
    const limit = await enforceAuthRateLimit(request, 'register', email, {
      ipLimit: 5,
      emailLimit: 3,
      windowMs: 60 * 60 * 1000,
    });
    if (!limit.allowed) {
      return NextResponse.json({ error: 'Too many attempts. Please try again later.' }, {
        status: 429,
        headers: { 'Retry-After': '3600' },
      });
    }

    await registerViewer({ ...parsed.data, email });
    return NextResponse.json({
      success: true,
      message: 'If registration was successful, a verification link has been sent to your email address.',
    }, { status: 202 });
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === 'P2002') {
      // Keep the response identical for existing and newly created accounts.
      return NextResponse.json({
        success: true,
        message: 'If registration was successful, a verification link has been sent to your email address.',
      }, { status: 202 });
    }

    console.error('[AcroReader] Public registration failed:', error);
    return NextResponse.json({
      error: 'We could not complete registration right now. Please try again later.',
    }, { status: 503 });
  }
}
