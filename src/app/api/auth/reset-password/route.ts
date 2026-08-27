import { serverEnv } from '@/lib/config/env';
import { serviceClient } from '@/lib/supabase/clients';
import { isValidPhone, normalisePhone } from '@/lib/domain/credentials';
import { sendEmail } from '@/lib/email/send';
import { passwordResetEmail } from '@/lib/email/transactional';

/**
 * Requests a password reset. Workers know their phone number, not the email on their record, so the
 * phone is resolved to the account server-side and Supabase sends the recovery link there.
 *
 * The response is identical whether or not the number belongs to an account, so this cannot be used
 * to discover who has one.
 */
export async function POST(request: Request): Promise<Response> {
  const accepted = Response.json({ ok: true });

  let body: { phone?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'That request could not be read. Reload the page and try again.' }, { status: 400 });
  }

  const phone = typeof body.phone === 'string' ? body.phone : '';
  if (!isValidPhone(phone)) return accepted;

  const client = serviceClient();

  const { data, error } = await client
    .from('profiles')
    .select('email, is_active, auth_user_id')
    .eq('phone', normalisePhone(phone))
    .maybeSingle();

  if (error !== null || data === null) return accepted;

  const profile = data as { email: string; is_active: boolean; auth_user_id: string | null };
  // An account that has never been claimed has no password to reset; they need the claim flow.
  if (!profile.is_active || profile.auth_user_id === null) return accepted;

  const appUrl = serverEnv().APP_URL ?? new URL(request.url).origin;

  // Generated rather than sent by Supabase, so the recovery link arrives in our own letter instead
  // of an unbranded default. Supabase still owns the token; we only carry it.
  const { data: link, error: linkError } = await client.auth.admin.generateLink({
    type: 'recovery',
    email: profile.email,
    options: { redirectTo: `${appUrl}/reset-password` },
  });

  if (linkError !== null || link === null) return accepted;

  const outcome = await sendEmail(
    passwordResetEmail({ to: profile.email, actionUrl: link.properties.action_link }),
  );

  // A reset that could not be delivered is worth knowing about, but the caller still learns nothing:
  // the response is identical either way so the endpoint cannot be used to probe for accounts.
  if (outcome.status !== 'sent') {
    console.error(`Password reset email not sent: ${outcome.reason}`);
  }

  return accepted;
}
