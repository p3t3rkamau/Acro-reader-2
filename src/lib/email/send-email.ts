import 'server-only';

type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

export function assertEmailConfigured() {
  requiredEnv('RESEND_API_KEY');
  requiredEnv('RESEND_FROM_EMAIL');
  const appUrl = requiredEnv('APP_URL');
  const parsed = new URL(appUrl);
  if (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:') {
    throw new Error('APP_URL must use HTTPS in production.');
  }
}

export async function sendEmail(input: SendEmailInput) {
  const apiKey = requiredEnv('RESEND_API_KEY');
  const from = requiredEnv('RESEND_FROM_EMAIL');

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to: [input.to], subject: input.subject, html: input.html, text: input.text }),
    cache: 'no-store',
  });

  if (!response.ok) {
    await response.text().catch(() => '');
    // Do not log API keys, raw verification tokens or full request payloads.
    console.error('[AcroReader] Transactional email provider rejected the message:', {
      status: response.status,
      // Provider response bodies are intentionally not logged; keep message data private.
    });
    throw new Error('The verification email could not be sent.');
  }
}

function escapeHtml(value: string) {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  return value.replace(/[&<>"']/g, (char) => entities[char] ?? char);
}

export async function sendVerificationEmail(email: string, name: string | null, token: string) {
  assertEmailConfigured();
  const appUrl = requiredEnv('APP_URL').replace(/\/$/, '');
  const verifyUrl = new URL('/api/auth/verify', appUrl);
  verifyUrl.searchParams.set('token', token);
  const greeting = name ? `Hello ${escapeHtml(name)},` : 'Hello,';
  const link = verifyUrl.toString();

  await sendEmail({
    to: email,
    subject: 'Verify your AcroReader email address',
    html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033"><h2>Verify your email</h2><p>${greeting}</p><p>Confirm your email address to activate your AcroReader sign-in.</p><p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#142d4e;color:#fff;text-decoration:none;border-radius:6px">Verify email address</a></p><p>This link expires in 30 minutes and can only be used once.</p><p>If you did not create an AcroReader account, you can ignore this message.</p></div>`,
    text: `Verify your AcroReader email address: ${link}\n\nThis link expires in 30 minutes and can only be used once.`,
  });
}


export async function sendOrganizationInvitationEmail(
  email: string,
  organizationName: string,
  role: string,
  inviterName: string | null,
  token: string,
) {
  assertEmailConfigured();
  const appUrl = requiredEnv('APP_URL').replace(/\/$/, '');
  const inviteUrl = new URL('/invitations/accept', appUrl);
  inviteUrl.searchParams.set('token', token);
  const safeOrganization = escapeHtml(organizationName);
  const safeRole = escapeHtml(role.toLowerCase());
  const inviter = inviterName ? `<p>${escapeHtml(inviterName)} invited you to join this organisation.</p>` : '';
  const link = inviteUrl.toString();

  await sendEmail({
    to: email,
    subject: `Invitation to join ${organizationName} on AcroReader`,
    html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033"><h2>Organisation invitation</h2>${inviter}<p>You have been invited to join <strong>${safeOrganization}</strong> as ${safeRole}.</p><p><a href="${link}" style="display:inline-block;padding:12px 20px;background:#142d4e;color:#fff;text-decoration:none;border-radius:6px">Review invitation</a></p><p>This invitation expires in 7 days. Sign in with the invited email address to accept it.</p></div>`,
    text: `You have been invited to join ${organizationName} as ${role}. Sign in with this email address and open: ${link}\n\nThis invitation expires in 7 days.`,
  });
}
