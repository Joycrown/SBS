import { serviceClient } from '@/lib/supabase/clients';
import { isValidPassword, isValidPhone, normalisePhone } from '@/lib/domain/credentials';

/**
 * Claiming an invited account.
 *
 * `GET ?phone=…`  confirms an outstanding invitation and returns the record to check.
 * `POST`          sets the password and creates the auth user.
 *
 * Uses the service role because the claimer has no session yet, by definition. The phone number is
 * the shared secret: it is on the invited person's own record, and a mismatch reveals nothing about
 * who was invited.
 */

const NO_INVITATION = 'We could not find an invitation for that phone number.';

interface Invited {
  profileId: string;
  fullName: string;
  phone: string;
  email: string;
  className: string | null;
  position: string | null;
  invitationId: string;
}

async function findInvited(phone: string): Promise<Invited | null> {
  const client = serviceClient();

  const { data, error } = await client
    .from('profiles')
    .select(
      'id, full_name, phone, email, auth_user_id, is_active, invitations(id, status, expires_at), class_assignments(position, classes(name))',
    )
    .eq('phone', phone)
    .maybeSingle();

  if (error !== null || data === null) return null;

  const profile = data as unknown as {
    id: string;
    full_name: string;
    phone: string;
    email: string;
    auth_user_id: string | null;
    is_active: boolean;
    invitations: Array<{ id: string; status: string; expires_at: string }>;
    class_assignments: Array<{ position: string; classes: { name: string } | null }>;
  };

  if (!profile.is_active) return null;
  // Already claimed: sending them to sign in is the right answer, not a second account.
  if (profile.auth_user_id !== null) return null;

  const open = profile.invitations.find(
    (invitation) => invitation.status === 'pending' && invitation.expires_at > new Date().toISOString(),
  );
  if (open === undefined) return null;

  const assignment = profile.class_assignments[0];

  return {
    profileId: profile.id,
    fullName: profile.full_name,
    phone: profile.phone,
    email: profile.email,
    className: assignment?.classes?.name ?? null,
    position: assignment?.position ?? null,
    invitationId: open.id,
  };
}

export async function GET(request: Request): Promise<Response> {
  const phone = new URL(request.url).searchParams.get('phone') ?? '';
  if (!isValidPhone(phone)) return Response.json({ error: NO_INVITATION }, { status: 404 });

  const invited = await findInvited(normalisePhone(phone));
  if (invited === null) return Response.json({ error: NO_INVITATION }, { status: 404 });

  return Response.json({
    fullName: invited.fullName,
    phone: invited.phone,
    email: invited.email,
    className: invited.className,
    position: invited.position,
  });
}

export async function POST(request: Request): Promise<Response> {
  let body: { phone?: unknown; password?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'That request could not be read. Reload the page and try again.' }, { status: 400 });
  }

  const phone = typeof body.phone === 'string' ? body.phone : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!isValidPhone(phone)) return Response.json({ error: NO_INVITATION }, { status: 404 });
  if (!isValidPassword(password)) {
    return Response.json({ error: 'That password does not meet the rules.' }, { status: 400 });
  }

  const invited = await findInvited(normalisePhone(phone));
  if (invited === null) return Response.json({ error: NO_INVITATION }, { status: 404 });

  const client = serviceClient();

  const created = await client.auth.admin.createUser({
    email: invited.email,
    password,
    email_confirm: true,
    user_metadata: { full_name: invited.fullName },
  });

  if (created.error !== null || created.data.user === null) {
    return Response.json(
      { error: 'We could not create your account. Ask an administrator for help.' },
      { status: 500 },
    );
  }

  const linked = await client
    .from('profiles')
    .update({ auth_user_id: created.data.user.id })
    .eq('id', invited.profileId);

  if (linked.error !== null) {
    // Leaving an auth user with no profile would block a second attempt, so undo it.
    await client.auth.admin.deleteUser(created.data.user.id);
    return Response.json(
      { error: 'We could not finish setting up your account. Please try again.' },
      { status: 500 },
    );
  }

  await client
    .from('invitations')
    .update({ status: 'claimed', claimed_at: new Date().toISOString() })
    .eq('id', invited.invitationId);

  return Response.json({ ok: true, phone: invited.phone });
}
