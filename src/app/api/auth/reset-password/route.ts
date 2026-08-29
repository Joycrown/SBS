import { serverEnv } from '@/lib/config/env';
import { serviceClient } from '@/lib/supabase/clients';
import { isValidPhone, normalisePhone } from '@/lib/domain/credentials';
import { isLocalUrl } from '@/lib/email/config';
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

  /*
   * The request's own origin wins over a localhost APP_URL.
   *
   * A reset arriving from the deployed site must point back at it. If APP_URL has been copied from
   * another environment the request still knows where it came from, and that is the more reliable
   * answer — a link to localhost is unusable to everyone but whoever set the variable.
   */
  const configured = serverEnv().APP_URL;
  const origin = new URL(request.url).origin;
  const appUrl = (
    configured === undefined || (isLocalUrl(configured) && !isLocalUrl(origin))
      ? origin
      : configured
  ).replace(/\/+$/, '');

  // Generated rather than sent by Supabase, so the recovery link arrives in our own letter instead
  // of an unbranded default. Supabase still owns the token; we only carry it.
  const { data: link, error: linkError } = await client.auth.admin.generateLink({
    type: 'recovery',
    email: profile.email,
    options: { redirectTo: `${appUrl}/reset-password` },
  });

  if (linkError !== null || link === null) return accepted;

  const actionUrl = link.properties.action_link;

  /*
   * Supabase discards a redirect it does not recognise and substitutes the project's Site URL,
   * without reporting it. The link still looks fine here and arrives pointing somewhere the reader
   * cannot open — which is how a reset ended up sending people to localhost from production.
   *
   * Named in the log rather than left to be discovered from a screenshot. The reader still gets
   * the letter: a link to the wrong host is more use to them than silence.
   */
  const honoured = new URL(actionUrl).searchParams.get('redirect_to') ?? '';
  if (!honoured.startsWith(appUrl)) {
    console.error(
      `Password reset redirect was rewritten by Supabase: asked for ${appUrl}/reset-password, got ${honoured}. Add ${appUrl}/** to the project's Redirect URLs.`,
    );
  }

  const outcome = await sendEmail(
    passwordResetEmail({ to: profile.email, actionUrl }),
  );

  // A reset that could not be delivered is worth knowing about, but the caller still learns nothing:
  // the response is identical either way so the endpoint cannot be used to probe for accounts.
  if (outcome.status !== 'sent') {
    console.error(`Password reset email not sent: ${outcome.reason}`);
  }

  return accepted;
}
