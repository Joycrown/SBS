import { cookies } from 'next/headers';
import { serverClient } from '@/lib/supabase/clients';
import type { Client } from '@/lib/supabase/typed';
import { getSessionUser } from '@/lib/data/supabase/core';
import { getPrepRoomAccess } from '@/lib/data/supabase/prep';
import { createJoinToken } from '@/lib/livekit/token';

/**
 * Mints a join token for the prep room.
 *
 * Eligibility is checked here, against the signed-in user's own record, rather than trusted from the
 * browser: a token is proof of permission to LiveKit, so issuing one to an ineligible worker would
 * let anyone with the URL into the room.
 */
export async function POST(request: Request): Promise<Response> {
  let body: { prepSessionId?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'That request could not be read. Reload the page and try again.' }, { status: 400 });
  }

  const prepSessionId = typeof body.prepSessionId === 'string' ? body.prepSessionId : '';
  if (prepSessionId === '') {
    return Response.json({ error: 'No prep session was named.' }, { status: 400 });
  }

  const store = await cookies();
  const supabase = serverClient({
    getAll: () => store.getAll(),
    set: (name, value, options) => store.set({ name, value, ...options }),
  }) as Client;

  const user = await getSessionUser(supabase);
  if (user === null) return Response.json({ error: 'Please sign in.' }, { status: 401 });

  const access = await getPrepRoomAccess(supabase, user.profile.id, prepSessionId);
  if (access === null) {
    return Response.json({ error: 'That session could not be found.' }, { status: 404 });
  }
  if (!access.canJoin) {
    return Response.json(
      { error: 'You are not eligible to join this session online.' },
      { status: 403 },
    );
  }

  try {
    const joined = await createJoinToken({
      profileId: user.profile.id,
      fullName: user.profile.fullName,
      sessionDate: access.session.sessionDate,
    });

    return Response.json(joined);
  } catch (error) {
    // A missing credential is a deployment problem, not the worker's, so name it plainly.
    return Response.json(
      { error: error instanceof Error ? error.message : 'The audio room is not configured.' },
      { status: 503 },
    );
  }
}
